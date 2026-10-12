import { randomUUID } from 'crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  clinicalRecords,
  doctorProfiles,
  labOrderItems,
  labOrders,
  labTests,
  medications,
  patientProfiles,
  prescriptionItems,
  prescriptions,
  triageRecords,
  users,
} from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { recordAuditLog } from '../auditLogs/auditLogs.service';
import { dispatchNotification } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreateClinicalRecordInput } from './clinicalRecords.schema';

async function getPatientProfileOrThrow(patientId: string) {
  const [row] = await db
    .select({ id: patientProfiles.id, userId: patientProfiles.userId })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, patientId))
    .limit(1);
  if (!row) throw new NotFoundError('Patient not found');
  return row;
}

async function getOwnPatientProfileId(actor: AuthenticatedUser): Promise<string> {
  const [row] = await db
    .select({ id: patientProfiles.id })
    .from(patientProfiles)
    .where(eq(patientProfiles.userId, actor.id))
    .limit(1);
  if (!row) throw new NotFoundError('Patient profile not found');
  return row.id;
}

function formatDoctor(firstName: string | null, lastName: string | null) {
  return firstName ? `Dr. ${firstName} ${lastName ?? ''}`.trim() : undefined;
}

export async function createClinicalRecord(actor: AuthenticatedUser, input: CreateClinicalRecordInput) {
  const [doctor] = await db
    .select({ id: doctorProfiles.id })
    .from(doctorProfiles)
    .where(eq(doctorProfiles.userId, actor.id))
    .limit(1);
  if (!doctor) throw new ForbiddenError('Only doctors with a doctor profile can write consultation notes');

  const patient = await getPatientProfileOrThrow(input.patientId);

  const followUpDate = input.followUpAt ?? input.followUpDate;
  if (followUpDate && new Date(`${followUpDate}T23:59:59`) < new Date()) {
    throw new BadRequestError('The follow-up date cannot be in the past', 'INVALID_FOLLOW_UP');
  }

  const id = randomUUID();
  await db.insert(clinicalRecords).values({
    id,
    patientId: input.patientId,
    doctorId: doctor.id,
    appointmentId: input.appointmentId,
    symptoms: input.symptoms,
    diagnosis: input.diagnosis,
    treatmentPlan: input.treatmentPlan,
    consultationNotes: input.consultationNotes,
    allergies: input.allergies,
    relevantMedicalHistory: input.relevantMedicalHistory,
    internalNote: input.internalNote,
    followUpDate: followUpDate ?? null,
  });

  await recordAuditLog({ actor, action: 'CREATE', entityType: 'CLINICAL_RECORD', entityId: id, metadata: { patientId: input.patientId } });

  if (followUpDate) {
    await dispatchNotification({
      userId: patient.userId,
      type: 'FOLLOW_UP_REMINDER',
      title: 'Follow-up visit requested',
      message: `Your doctor would like to see you again on ${followUpDate}. Please book an appointment in the app.`,
    });
  }

  return getClinicalRecord(actor, id);
}

export async function getClinicalRecord(actor: AuthenticatedUser, id: string) {
  const [row] = await db.select().from(clinicalRecords).where(eq(clinicalRecords.id, id)).limit(1);
  if (!row) throw new NotFoundError('Clinical record not found');

  if (actor.role === 'PATIENT') {
    const ownId = await getOwnPatientProfileId(actor);
    if (row.patientId !== ownId) throw new ForbiddenError('You can only view your own medical records');
    const { internalNote: _hidden, ...patientSafe } = row;
    return patientSafe;
  }
  // Nurses read the chart to care for the patient; only doctors write it.
  if (actor.role !== 'DOCTOR' && actor.role !== 'NURSE' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('You do not have access to clinical records');
  }

  await recordAuditLog({ actor, action: 'READ', entityType: 'CLINICAL_RECORD', entityId: id });
  return row;
}

export interface TimelineEntry {
  id: string;
  type: 'CONSULTATION' | 'TRIAGE' | 'PRESCRIPTION' | 'LAB_RESULT';
  title: string;
  summary?: string;
  symptoms?: string;
  diagnosis?: string;
  treatmentPlan?: string;
  result?: string;
  medication?: string;
  allergies?: string[];
  followUpAt?: string | null;
  internalNote?: string;
  patientVisible: boolean;
  createdAt: Date;
}

/**
 * Everything clinically relevant about one patient, newest first:
 * consultations, triage vitals, prescriptions and lab results.
 * Patients get a filtered view (no staff-only notes, lab results only once
 * the lab has released them).
 */
export async function getPatientTimeline(actor: AuthenticatedUser, requestedPatientId?: string, ipAddress?: string) {
  let patientId: string;
  const patientView = actor.role === 'PATIENT';

  if (patientView) {
    patientId = await getOwnPatientProfileId(actor);
    if (requestedPatientId && requestedPatientId !== patientId) {
      throw new ForbiddenError('You can only view your own medical records');
    }
  } else if (actor.role === 'DOCTOR' || actor.role === 'NURSE' || actor.role === 'ADMIN') {
    if (!requestedPatientId) throw new BadRequestError('patientId is required');
    patientId = (await getPatientProfileOrThrow(requestedPatientId)).id;
  } else {
    throw new ForbiddenError('You do not have access to medical records');
  }

  const entries: TimelineEntry[] = [];

  const consults = await db
    .select({ record: clinicalRecords, doctorFirst: users.firstName, doctorLast: users.lastName })
    .from(clinicalRecords)
    .innerJoin(doctorProfiles, eq(clinicalRecords.doctorId, doctorProfiles.id))
    .innerJoin(users, eq(doctorProfiles.userId, users.id))
    .where(eq(clinicalRecords.patientId, patientId))
    .orderBy(desc(clinicalRecords.createdAt));
  for (const { record, doctorFirst, doctorLast } of consults) {
    entries.push({
      id: record.id,
      type: 'CONSULTATION',
      title: `Consultation${formatDoctor(doctorFirst, doctorLast) ? ` with ${formatDoctor(doctorFirst, doctorLast)}` : ''}`,
      summary: record.consultationNotes ?? undefined,
      symptoms: record.symptoms ?? undefined,
      diagnosis: record.diagnosis ?? undefined,
      treatmentPlan: record.treatmentPlan ?? undefined,
      allergies: record.allergies ? record.allergies.split(',').map((a) => a.trim()).filter(Boolean) : undefined,
      followUpAt: record.followUpDate,
      internalNote: patientView ? undefined : (record.internalNote ?? undefined),
      patientVisible: true,
      createdAt: record.createdAt,
    });
  }

  const triages = await db
    .select()
    .from(triageRecords)
    .where(eq(triageRecords.patientId, patientId))
    .orderBy(desc(triageRecords.createdAt));
  for (const t of triages) {
    const vitals = [
      t.temperature ? `Temp ${Number(t.temperature)}°C` : null,
      t.bloodPressure ? `BP ${t.bloodPressure}` : null,
      t.heartRate ? `HR ${t.heartRate} bpm` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    entries.push({
      id: t.id,
      type: 'TRIAGE',
      title: `Arrival vitals (${t.priority.toLowerCase()} priority)`,
      summary: [vitals, t.reasonForVisit ? `Reason: ${t.reasonForVisit}` : null].filter(Boolean).join('\n'),
      symptoms: t.symptoms ?? undefined,
      patientVisible: true,
      createdAt: t.createdAt,
    });
  }

  const rxRows = await db
    .select()
    .from(prescriptions)
    .where(eq(prescriptions.patientId, patientId))
    .orderBy(desc(prescriptions.createdAt));
  if (rxRows.length > 0) {
    const items = await db
      .select({
        prescriptionId: prescriptionItems.prescriptionId,
        name: medications.name,
        quantity: prescriptionItems.quantity,
        dosageInstructions: prescriptionItems.dosageInstructions,
      })
      .from(prescriptionItems)
      .innerJoin(medications, eq(prescriptionItems.medicationId, medications.id))
      .where(inArray(prescriptionItems.prescriptionId, rxRows.map((r) => r.id)));
    for (const rx of rxRows) {
      const lines = items
        .filter((i) => i.prescriptionId === rx.id)
        .map((i) => `${i.name} x${i.quantity}${i.dosageInstructions ? ` - ${i.dosageInstructions}` : ''}`);
      entries.push({
        id: rx.id,
        type: 'PRESCRIPTION',
        title: `Prescription (${rx.status.replace('_', ' ').toLowerCase()})`,
        medication: lines.join('\n'),
        summary: rx.notes ?? undefined,
        patientVisible: rx.status !== 'CANCELLED',
        createdAt: rx.createdAt,
      });
    }
  }

  const labRows = await db
    .select()
    .from(labOrders)
    .where(eq(labOrders.patientId, patientId))
    .orderBy(desc(labOrders.orderedAt));
  if (labRows.length > 0) {
    const items = await db
      .select({
        labOrderId: labOrderItems.labOrderId,
        name: labTests.name,
        resultValue: labOrderItems.resultValue,
        resultNotes: labOrderItems.resultNotes,
      })
      .from(labOrderItems)
      .innerJoin(labTests, eq(labOrderItems.labTestId, labTests.id))
      .where(inArray(labOrderItems.labOrderId, labRows.map((r) => r.id)));
    for (const order of labRows) {
      const released = order.status === 'COMPLETED';
      const tests = items.filter((i) => i.labOrderId === order.id);
      entries.push({
        id: order.id,
        type: 'LAB_RESULT',
        title: `Lab: ${tests.map((t) => t.name).join(', ') || 'tests'}`,
        summary: `Status: ${order.status.replace('_', ' ').toLowerCase()}`,
        result:
          released || !patientView
            ? tests
                .map((t) => `${t.name}: ${t.resultValue ?? 'pending'}${t.resultNotes ? ` (${t.resultNotes})` : ''}`)
                .join('\n')
            : 'Results will appear here once the laboratory releases them.',
        patientVisible: order.status !== 'CANCELLED',
        createdAt: order.orderedAt,
      });
    }
  }

  if (!patientView) {
    await recordAuditLog({ actor, action: 'READ', entityType: 'PATIENT_TIMELINE', entityId: patientId, ipAddress });
  }

  return entries
    .filter((e) => !patientView || e.patientVisible)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
