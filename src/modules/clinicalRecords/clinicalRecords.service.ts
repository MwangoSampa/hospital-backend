import { eq, and } from 'drizzle-orm';
import { db } from '../../db/client';
import { clinicalRecords } from '../../db/schema';
import { AppError } from '../../utils/AppError';

export async function createClinicalRecord(doctorId: string, data: any) {
  const [insertId] = await db.insert(clinicalRecords).values({
    ...data,
    doctorId,
    followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
  });
  return { id: insertId.insertId.toString() };
}

export async function getPatientRecords(patientId: string) {
  return await db.select().from(clinicalRecords).where(eq(clinicalRecords.patientId, patientId));
}

export async function getRecordById(id: string) {
  const records = await db.select().from(clinicalRecords).where(eq(clinicalRecords.id, id)).limit(1);
  if (records.length === 0) throw new AppError('Clinical record not found', 404);
  return records[0];
}
