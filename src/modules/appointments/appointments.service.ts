import { defaultAvailability } from '../doctors/doctors.service';
import { randomUUID } from 'crypto';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { db } from '../../db/client';
import { appointments, doctorAvailability, doctorProfiles, patientProfiles, users } from '../../db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { notifyAppointmentBooked, notifyAppointmentCancelled, notifyAppointmentRescheduled } from './appointmentNotifications';
import { emailPatientAboutAppointment } from './appointmentEmails';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  BookAppointmentInput,
  ListAppointmentsQuery,
  CancelAppointmentInput,
  RescheduleAppointmentInput,
} from './appointments.schema';

// Statuses that count as "occupying" a time slot - a cancelled or no-show
// appointment shouldn't block someone else from booking that same slot.
export const BLOCKING_STATUSES = ['SCHEDULED', 'CONFIRMED', 'COMPLETED'] as const;

const STAFF_WITH_FULL_ACCESS = ['ADMIN', 'RECEPTIONIST'] as const;

function assertCanAccess(
  appointment: { doctorUserId: string },
  actor: AuthenticatedUser,
): void {
  if (STAFF_WITH_FULL_ACCESS.includes(actor.role as (typeof STAFF_WITH_FULL_ACCESS)[number])) return;
  if (actor.role === 'DOCTOR' && actor.id === appointment.doctorUserId) return;
  throw new ForbiddenError('You do not have access to this appointment');
}

async function getPatientProfile(id: string) {
  const [row] = await db
    .select({ id: patientProfiles.id, userId: patientProfiles.userId })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, id))
    .limit(1);
  if (!row) throw new NotFoundError('Patient not found');
  return row;
}

async function getDoctorProfile(id: string) {
  const [row] = await db
    .select({ id: doctorProfiles.id, userId: doctorProfiles.userId })
    .from(doctorProfiles)
    .where(eq(doctorProfiles.id, id))
    .limit(1);
  if (!row) throw new NotFoundError('Doctor not found');
  return row;
}

async function assertWithinAvailability(doctorId: string, scheduledAt: Date): Promise<void> {
  const dayOfWeek = scheduledAt.getDay();
  const hh = String(scheduledAt.getHours()).padStart(2, '0');
  const mm = String(scheduledAt.getMinutes()).padStart(2, '0');
  const requestedTime = `${hh}:${mm}`;

  const allSlots = await db
    .select()
    .from(doctorAvailability)
    .where(eq(doctorAvailability.doctorId, doctorId));
  // No hours saved yet -> use the default hours (see doctors.service).
  const source: { dayOfWeek: number; startTime: string; endTime: string }[] =
    allSlots.length > 0 ? allSlots : defaultAvailability(doctorId);
  const slots = source.filter(
    (slot) => slot.dayOfWeek === dayOfWeek,
  );

  const fits = slots.some((slot) => requestedTime >= slot.startTime && requestedTime < slot.endTime);
  if (!fits) {
    throw new BadRequestError("The requested time is outside this doctor's available hours", 'OUTSIDE_AVAILABILITY');
  }
}

async function assertSlotIsBookable(
  doctorId: string,
  scheduledAt: Date,
  durationMinutes: number,
  excludeAppointmentId?: string,
): Promise<void> {
  const windowEnd = new Date(scheduledAt.getTime() + durationMinutes * 60_000);

  const candidates = await db
    .select({
      id: appointments.id,
      scheduledAt: appointments.scheduledAt,
      durationMinutes: appointments.durationMinutes,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.doctorId, doctorId),
        inArray(appointments.status, BLOCKING_STATUSES),
        lt(appointments.scheduledAt, windowEnd),
      ),
    );

  const conflicts = candidates.filter((row) => {
    if (excludeAppointmentId && row.id === excludeAppointmentId) return false;
    const existingEnd = new Date(row.scheduledAt.getTime() + row.durationMinutes * 60_000);
    return existingEnd > scheduledAt;
  });

  if (conflicts.length > 0) {
    throw new BadRequestError('This time slot is no longer available', 'SLOT_UNAVAILABLE');
  }
}

const patientUser = alias(users, 'patient_user');
const doctorUser = alias(users, 'doctor_user');

export async function getAppointmentRow(id: string) {
  const [row] = await db
    .select({
      id: appointments.id,
      patientId: appointments.patientId,
      doctorId: appointments.doctorId,
      scheduledAt: appointments.scheduledAt,
      durationMinutes: appointments.durationMinutes,
      status: appointments.status,
      reason: appointments.reason,
      cancelledAt: appointments.cancelledAt,
      cancelledByRole: appointments.cancelledByRole,
      createdAt: appointments.createdAt,
      patientUserId: patientProfiles.userId,
      patientFirstName: patientUser.firstName,
      patientLastName: patientUser.lastName,
      patientEmail: patientUser.email,
      doctorUserId: doctorProfiles.userId,
      doctorFirstName: doctorUser.firstName,
      doctorLastName: doctorUser.lastName,
      doctorEmail: doctorUser.email,
      doctorSpecialty: doctorProfiles.specialty,
    })
    .from(appointments)
    .innerJoin(patientProfiles, eq(appointments.patientId, patientProfiles.id))
    .innerJoin(patientUser, eq(patientProfiles.userId, patientUser.id))
    .innerJoin(doctorProfiles, eq(appointments.doctorId, doctorProfiles.id))
    .innerJoin(doctorUser, eq(doctorProfiles.userId, doctorUser.id))
    .where(eq(appointments.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Appointment not found');
  }
  return row;
}

export async function bookAppointment(actor: AuthenticatedUser, input: BookAppointmentInput) {
  if (!STAFF_WITH_FULL_ACCESS.includes(actor.role as (typeof STAFF_WITH_FULL_ACCESS)[number])) {
    throw new ForbiddenError('Only reception or admin staff can book appointments');
  }

  const patient = await getPatientProfile(input.patientId);
  const doctor = await getDoctorProfile(input.doctorId);

  const scheduledAt = new Date(input.scheduledAt);
  if (scheduledAt.getTime() <= Date.now()) {
    throw new BadRequestError('Appointments must be booked for a future time', 'PAST_DATE');
  }

  await assertWithinAvailability(doctor.id, scheduledAt);
  await assertSlotIsBookable(doctor.id, scheduledAt, input.durationMinutes);

  if (input.patientEmail) {
    await savePatientEmail(patient.userId, input.patientEmail);
  }

  const appointmentId = randomUUID();
  await db.insert(appointments).values({
    id: appointmentId,
    patientId: patient.id,
    doctorId: doctor.id,
    scheduledAt,
    durationMinutes: input.durationMinutes,
    status: 'SCHEDULED',
    reason: input.reason,
  });

  const appointment = await getAppointmentRow(appointmentId);
  await notifyAppointmentBooked(appointment);
  void emailPatientAboutAppointment('BOOKED', appointment);
  return appointment;
}

// Saves the email reception typed on the booking screen to the patient's
// record, so later emails (confirmed, moved, cancelled) go there too.
async function savePatientEmail(patientUserId: string, email: string): Promise<void> {
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (owner && owner.id !== patientUserId) {
    throw new ConflictError('This email already belongs to another patient or staff member', 'EMAIL_TAKEN');
  }
  if (!owner) {
    await db.update(users).set({ email }).where(eq(users.id, patientUserId));
  }
}

export async function getAppointment(id: string, actor: AuthenticatedUser) {
  const appointment = await getAppointmentRow(id);
  assertCanAccess(appointment, actor);
  return appointment;
}

export async function listAppointments(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListAppointmentsQuery, 'status' | 'doctorId' | 'patientId' | 'from' | 'to'>,
) {
  const conditions = [];

  if (actor.role === 'DOCTOR') {
    const [doctorRow] = await db
      .select({ id: doctorProfiles.id })
      .from(doctorProfiles)
      .where(eq(doctorProfiles.userId, actor.id))
      .limit(1);
    if (!doctorRow) throw new NotFoundError('Doctor profile not found');
    conditions.push(eq(appointments.doctorId, doctorRow.id));
  } else {
    if (filters.doctorId) conditions.push(eq(appointments.doctorId, filters.doctorId));
    if (filters.patientId) conditions.push(eq(appointments.patientId, filters.patientId));
  }

  if (filters.status) conditions.push(eq(appointments.status, filters.status));
  if (filters.from) conditions.push(gte(appointments.scheduledAt, new Date(filters.from)));
  if (filters.to) conditions.push(lt(appointments.scheduledAt, new Date(filters.to)));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(appointments)
      .where(whereClause)
      .orderBy(appointments.scheduledAt)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(appointments).where(whereClause),
  ]);

  return { data: await withNames(rows), meta: buildMeta(pagination, count) };
}

// Adds the patient's and doctor's names to each appointment so screens
// can show "Mwango Sampa with Dr. Mwila" without a second request.
async function withNames<T extends { patientId: string; doctorId: string }>(rows: T[]) {
  if (rows.length === 0) return [];
  const [patientRows, doctorRows] = await Promise.all([
    db
      .select({ id: patientProfiles.id, firstName: patientUser.firstName, lastName: patientUser.lastName })
      .from(patientProfiles)
      .innerJoin(patientUser, eq(patientProfiles.userId, patientUser.id))
      .where(inArray(patientProfiles.id, [...new Set(rows.map((r) => r.patientId))])),
    db
      .select({ id: doctorProfiles.id, firstName: doctorUser.firstName, lastName: doctorUser.lastName })
      .from(doctorProfiles)
      .innerJoin(doctorUser, eq(doctorProfiles.userId, doctorUser.id))
      .where(inArray(doctorProfiles.id, [...new Set(rows.map((r) => r.doctorId))])),
  ]);
  return rows.map((row) => {
    const patient = patientRows.find((p) => p.id === row.patientId);
    const doctor = doctorRows.find((d) => d.id === row.doctorId);
    return {
      ...row,
      patientName: patient ? `${patient.firstName} ${patient.lastName}` : null,
      doctorName: doctor ? `${doctor.firstName} ${doctor.lastName}` : null,
    };
  });
}

export async function cancelAppointment(id: string, actor: AuthenticatedUser, input: CancelAppointmentInput) {
  const appointment = await getAppointmentRow(id);
  assertCanAccess(appointment, actor);

  if (appointment.status === 'CANCELLED' || appointment.status === 'COMPLETED') {
    throw new BadRequestError(
      `Cannot cancel an appointment that is already ${appointment.status.toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  await db
    .update(appointments)
    .set({ status: 'CANCELLED', cancelledAt: new Date(), cancelledByRole: actor.role })
    .where(eq(appointments.id, id));

  const updated = await getAppointmentRow(id);
  await notifyAppointmentCancelled(updated, actor.role, input.reason);
  void emailPatientAboutAppointment('CANCELLED', updated, { reason: input.reason });
  return updated;
}

// Moves an appointment to a new time with the same doctor. When the doctor
// moves it, the new time counts as confirmed; when reception or an admin
// moves it, the doctor has to confirm the new time again.
export async function rescheduleAppointment(id: string, actor: AuthenticatedUser, input: RescheduleAppointmentInput) {
  const appointment = await getAppointmentRow(id);
  assertCanAccess(appointment, actor);

  if (appointment.status !== 'SCHEDULED' && appointment.status !== 'CONFIRMED') {
    throw new BadRequestError('Only a scheduled or confirmed appointment can be moved', 'INVALID_STATUS');
  }

  const scheduledAt = new Date(input.scheduledAt);
  if (scheduledAt.getTime() <= Date.now()) {
    throw new BadRequestError('Appointments must be moved to a future time', 'PAST_DATE');
  }
  if (scheduledAt.getTime() === appointment.scheduledAt.getTime()) {
    throw new BadRequestError('Choose a different time from the current one', 'SAME_TIME');
  }

  await assertWithinAvailability(appointment.doctorId, scheduledAt);
  await assertSlotIsBookable(appointment.doctorId, scheduledAt, appointment.durationMinutes, id);

  const status = actor.role === 'DOCTOR' ? 'CONFIRMED' : 'SCHEDULED';
  await db.update(appointments).set({ scheduledAt, status }).where(eq(appointments.id, id));

  const updated = await getAppointmentRow(id);
  await notifyAppointmentRescheduled(updated, actor.role, appointment.scheduledAt);
  void emailPatientAboutAppointment('RESCHEDULED', updated, {
    previousScheduledAt: appointment.scheduledAt,
    reason: input.reason,
  });
  return updated;
}

export async function confirmAppointment(id: string, actor: AuthenticatedUser) {
  const appointment = await getAppointmentRow(id);
  assertCanAccess(appointment, actor);

  if (appointment.status !== 'SCHEDULED') {
    throw new BadRequestError('Only a scheduled appointment can be confirmed', 'INVALID_STATUS');
  }

  await db.update(appointments).set({ status: 'CONFIRMED' }).where(eq(appointments.id, id));
  const updated = await getAppointmentRow(id);
  void emailPatientAboutAppointment('CONFIRMED', updated);
  return updated;
}

export async function completeAppointment(id: string, actor: AuthenticatedUser) {
  if (actor.role !== 'DOCTOR' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only the treating doctor or an admin can mark an appointment complete');
  }

  const appointment = await getAppointmentRow(id);
  assertCanAccess(appointment, actor);

  if (appointment.status !== 'SCHEDULED' && appointment.status !== 'CONFIRMED') {
    throw new BadRequestError('Only a scheduled or confirmed appointment can be marked complete', 'INVALID_STATUS');
  }

  await db.update(appointments).set({ status: 'COMPLETED' }).where(eq(appointments.id, id));
  return getAppointmentRow(id);
}