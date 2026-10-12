import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { triageRecords, patientProfiles } from '../../db/schema';
import { NotFoundError } from '../../utils/AppError';
import { recordAuditLog } from '../auditLogs/auditLogs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { assessTriagePriority } from './triagePriority';
import type { CreateTriageInput } from './triage.schema';

export async function createTriageAssessment(actor: AuthenticatedUser, input: CreateTriageInput) {
  const [patient] = await db
    .select({ id: patientProfiles.id })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, input.patientId))
    .limit(1);
  if (!patient) throw new NotFoundError('Patient not found');

  const { priority, reasons } = assessTriagePriority(input);
  const id = randomUUID();

  await db.insert(triageRecords).values({
    id,
    patientId: input.patientId,
    appointmentId: input.appointmentId,
    temperature: input.temperatureC.toFixed(1),
    systolicBloodPressure: input.systolicBloodPressure,
    diastolicBloodPressure: input.diastolicBloodPressure,
    bloodPressure: `${input.systolicBloodPressure}/${input.diastolicBloodPressure}`,
    heartRate: input.heartRateBpm,
    symptoms: input.symptoms,
    reasonForVisit: input.reasonForVisit,
    relevantExistingConditions: input.existingConditions,
    priority,
    priorityReasons: reasons.join('; ') || null,
    recordedByUserId: actor.id,
  });

  await recordAuditLog({ actor, action: 'CREATE', entityType: 'TRIAGE', entityId: id });

  return getTriageAssessment(id);
}

export async function getTriageAssessment(id: string) {
  const [row] = await db.select().from(triageRecords).where(eq(triageRecords.id, id)).limit(1);
  if (!row) throw new NotFoundError('Triage assessment not found');
  return {
    ...row,
    temperatureC: row.temperature !== null ? Number(row.temperature) : null,
    heartRateBpm: row.heartRate,
    reasons: row.priorityReasons ? row.priorityReasons.split('; ') : [],
  };
}
