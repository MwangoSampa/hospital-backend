import { randomUUID } from 'crypto';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  patientQueue,
  patientProfiles,
  triageRecords,
  doctorProfiles,
  appointments,
  users,
} from '../../db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { dispatchNotification } from '../notifications/notifications.service';
import { recordAuditLog } from '../auditLogs/auditLogs.service';
import type { AuthenticatedUser, UserRole } from '../auth/auth.types';
import { priorityRank } from '../triage/triagePriority';
import type { AddToQueueInput, QueueStatus } from './queue.schema';

const ACTIVE_STATUSES: QueueStatus[] = ['WAITING', 'CALLED', 'IN_CONSULTATION'];

/**
 * Who may move a queue entry from one status to the next. Anything not
 * listed is an invalid jump (e.g. WAITING straight to COMPLETED).
 */
const TRANSITIONS: Record<QueueStatus, Partial<Record<QueueStatus, UserRole[]>>> = {
  WAITING: {
    CALLED: ['DOCTOR', 'NURSE', 'RECEPTIONIST', 'ADMIN'],
    CANCELLED: ['NURSE', 'RECEPTIONIST', 'ADMIN'],
  },
  CALLED: {
    // Only a doctor actually starts a consultation.
    IN_CONSULTATION: ['DOCTOR', 'ADMIN'],
    WAITING: ['DOCTOR', 'NURSE', 'RECEPTIONIST', 'ADMIN'], // patient didn't show up yet - put back in line
    CANCELLED: ['NURSE', 'RECEPTIONIST', 'ADMIN'],
  },
  IN_CONSULTATION: {
    COMPLETED: ['DOCTOR', 'ADMIN'],
  },
  COMPLETED: {},
  CANCELLED: {},
};

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function getDoctorProfileId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: doctorProfiles.id })
    .from(doctorProfiles)
    .where(eq(doctorProfiles.userId, userId))
    .limit(1);
  return row?.id ?? null;
}

const queueSelection = {
  id: patientQueue.id,
  queueNumber: patientQueue.queueNumber,
  patientId: patientQueue.patientId,
  patientUserId: patientProfiles.userId,
  triageId: patientQueue.triageId,
  appointmentId: patientQueue.appointmentId,
  doctorId: patientQueue.doctorId,
  priority: patientQueue.priority,
  status: patientQueue.status,
  joinedAt: patientQueue.joinedAt,
  calledAt: patientQueue.calledAt,
  consultationStartedAt: patientQueue.consultationStartedAt,
  completedAt: patientQueue.completedAt,
  firstName: users.firstName,
  lastName: users.lastName,
  temperature: triageRecords.temperature,
  bloodPressure: triageRecords.bloodPressure,
  heartRate: triageRecords.heartRate,
  symptoms: triageRecords.symptoms,
  reasonForVisit: triageRecords.reasonForVisit,
  priorityReasons: triageRecords.priorityReasons,
  appointmentScheduledAt: appointments.scheduledAt,
  appointmentReason: appointments.reason,
};

function toQueueEntry(row: QueueRow) {
  const end = row.calledAt ?? row.completedAt ?? new Date();
  const waitingTimeMinutes = Math.max(0, Math.round((end.getTime() - row.joinedAt.getTime()) / 60000));
  return {
    id: row.id,
    queueNumber: row.queueNumber,
    patientId: row.patientId,
    triageId: row.triageId,
    appointmentId: row.appointmentId,
    doctorId: row.doctorId,
    priority: row.priority,
    status: row.status,
    createdAt: row.joinedAt,
    calledAt: row.calledAt,
    completedAt: row.completedAt,
    waitingTimeMinutes,
    patient: { firstName: row.firstName, lastName: row.lastName },
    triage: {
      temperatureC: row.temperature !== null ? Number(row.temperature) : null,
      bloodPressure: row.bloodPressure,
      heartRateBpm: row.heartRate,
      symptoms: row.symptoms,
      reasonForVisit: row.reasonForVisit,
      reasons: row.priorityReasons ? row.priorityReasons.split('; ') : [],
    },
    appointment: row.appointmentScheduledAt
      ? { scheduledAt: row.appointmentScheduledAt, reason: row.appointmentReason }
      : null,
  };
}

function baseQuery() {
  return db
    .select(queueSelection)
    .from(patientQueue)
    .innerJoin(patientProfiles, eq(patientQueue.patientId, patientProfiles.id))
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .leftJoin(triageRecords, eq(patientQueue.triageId, triageRecords.id))
    .leftJoin(appointments, eq(patientQueue.appointmentId, appointments.id));
}

type QueueRow = Awaited<ReturnType<typeof baseQuery>>[number];

async function getQueueEntryRow(id: string): Promise<QueueRow> {
  const [row] = await baseQuery().where(eq(patientQueue.id, id)).limit(1);
  if (!row) throw new NotFoundError('Queue entry not found');
  return row;
}

/**
 * The live queue, sorted the way a hospital actually calls patients:
 * people already being seen first, then by triage priority (URGENT first),
 * then first-come-first-served within the same priority.
 */
export async function listQueue(options: { includeFinished: boolean }) {
  const where = options.includeFinished
    ? gte(patientQueue.joinedAt, startOfToday())
    : inArray(patientQueue.status, ACTIVE_STATUSES);

  const rows = await baseQuery().where(where).orderBy(asc(patientQueue.joinedAt));

  const statusOrder: Record<QueueStatus, number> = {
    IN_CONSULTATION: 0,
    CALLED: 1,
    WAITING: 2,
    COMPLETED: 3,
    CANCELLED: 4,
  };

  return rows
    .map(toQueueEntry)
    .sort(
      (a, b) =>
        statusOrder[a.status] - statusOrder[b.status] ||
        priorityRank(b.priority) - priorityRank(a.priority) ||
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
}

export async function addToQueue(actor: AuthenticatedUser, input: AddToQueueInput) {
  const [triage] = await db.select().from(triageRecords).where(eq(triageRecords.id, input.triageId)).limit(1);
  if (!triage) throw new NotFoundError('Triage assessment not found');
  if (triage.patientId !== input.patientId) {
    throw new BadRequestError('This triage assessment belongs to a different patient', 'TRIAGE_PATIENT_MISMATCH');
  }

  const [alreadyQueued] = await db
    .select({ id: patientQueue.id, queueNumber: patientQueue.queueNumber })
    .from(patientQueue)
    .where(and(eq(patientQueue.patientId, input.patientId), inArray(patientQueue.status, ACTIVE_STATUSES)))
    .limit(1);
  if (alreadyQueued) {
    throw new ConflictError(
      `This patient is already in the queue (ticket #${alreadyQueued.queueNumber})`,
      'ALREADY_IN_QUEUE',
    );
  }

  const id = randomUUID();
  await db.transaction(async (tx) => {
    // Ticket numbers restart at 1 every day, like a real hospital queue.
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${patientQueue.queueNumber}), 0) + 1` })
      .from(patientQueue)
      .where(gte(patientQueue.joinedAt, startOfToday()));

    await tx.insert(patientQueue).values({
      id,
      patientId: input.patientId,
      triageId: input.triageId,
      appointmentId: input.appointmentId ?? triage.appointmentId ?? undefined,
      queueNumber: Number(next),
      priority: triage.priority,
      status: 'WAITING',
    });
  });

  const row = await getQueueEntryRow(id);
  const entry = toQueueEntry(row);

  await recordAuditLog({ actor, action: 'CREATE', entityType: 'QUEUE_ENTRY', entityId: id });
  await dispatchNotification({
    userId: row.patientUserId,
    type: 'WORKFLOW_UPDATE',
    title: 'You are in the queue',
    message: `Your queue number is ${entry.queueNumber}. Please wait to be called - urgent cases are seen first.`,
  });

  return entry;
}

export async function updateQueueStatus(actor: AuthenticatedUser, id: string, status: QueueStatus) {
  const row = await getQueueEntryRow(id);

  if (row.status === status) return toQueueEntry(row);

  const allowedRoles = TRANSITIONS[row.status][status];
  if (!allowedRoles) {
    throw new BadRequestError(
      `A patient who is ${row.status.replace('_', ' ').toLowerCase()} cannot be moved to ${status.replace('_', ' ').toLowerCase()}`,
      'INVALID_QUEUE_TRANSITION',
    );
  }
  if (!allowedRoles.includes(actor.role)) {
    throw new ForbiddenError(`Your role (${actor.role}) cannot move a patient to ${status}`);
  }

  const now = new Date();
  const update: Partial<typeof patientQueue.$inferInsert> = { status };
  if (status === 'CALLED') update.calledAt = now;
  if (status === 'WAITING') update.calledAt = null;
  if (status === 'IN_CONSULTATION') update.consultationStartedAt = now;
  if (status === 'COMPLETED' || status === 'CANCELLED') update.completedAt = now;
  if (actor.role === 'DOCTOR' && (status === 'CALLED' || status === 'IN_CONSULTATION')) {
    update.doctorId = (await getDoctorProfileId(actor.id)) ?? undefined;
  }

  await db.update(patientQueue).set(update).where(eq(patientQueue.id, id));
  await recordAuditLog({ actor, action: 'UPDATE', entityType: 'QUEUE_ENTRY', entityId: id, metadata: { from: row.status, to: status } });

  if (status === 'CALLED') {
    await dispatchNotification({
      userId: row.patientUserId,
      type: 'WORKFLOW_UPDATE',
      title: 'It is your turn',
      message: `Queue number ${row.queueNumber}: please proceed to the consultation room now.`,
    });
  }

  return toQueueEntry(await getQueueEntryRow(id));
}

/** A patient checking their own place in line. */
export async function getMyQueueStatus(actor: AuthenticatedUser) {
  const [profile] = await db
    .select({ id: patientProfiles.id })
    .from(patientProfiles)
    .where(eq(patientProfiles.userId, actor.id))
    .limit(1);
  if (!profile) throw new NotFoundError('Patient profile not found');

  const queue = await listQueue({ includeFinished: false });
  const index = queue.findIndex((entry) => entry.patientId === profile.id);
  if (index === -1) return null;
  const mine = queue[index];
  const peopleAhead = queue.slice(0, index).filter((e) => e.status === 'WAITING').length;
  return {
    queueNumber: mine.queueNumber,
    status: mine.status,
    priority: mine.priority,
    peopleAhead: mine.status === 'WAITING' ? peopleAhead : 0,
    waitingTimeMinutes: mine.waitingTimeMinutes,
  };
}
