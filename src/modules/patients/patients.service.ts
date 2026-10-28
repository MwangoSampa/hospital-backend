import { and, eq, like, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { patientProfiles, users } from '../../db/schema';
import { NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { recordAuditLog } from '../auditLogs/auditLogs.service';
import { decryptField, decryptOptionalField, encryptField, encryptOptionalField } from '../../lib/encryption';
import { generateHealthCardPdf } from '../../lib/healthCard';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ListPatientsQuery, UpdatePatientInput } from './patients.schema';

const STAFF_WHO_VIEW_PATIENTS = ['ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN'] as const;

function assertStaffCanViewPatients(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_VIEW_PATIENTS.includes(actor.role as (typeof STAFF_WHO_VIEW_PATIENTS)[number])) {
    throw new ForbiddenError('You do not have permission to view patient records');
  }
}

function assertCanAccessPatient(patientOwnUserId: string, actor: AuthenticatedUser): void {
  if (actor.role === 'PATIENT' && actor.id === patientOwnUserId) return;
  if (STAFF_WHO_VIEW_PATIENTS.includes(actor.role as (typeof STAFF_WHO_VIEW_PATIENTS)[number])) return;
  throw new ForbiddenError('You do not have access to this patient record');
}

async function getProfileRow(id: string) {
  const [row] = await db
    .select({
      id: patientProfiles.id,
      userId: patientProfiles.userId,
      dateOfBirth: patientProfiles.dateOfBirth,
      gender: patientProfiles.gender,
      address: patientProfiles.address,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      phone: users.phone,
    })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Patient not found');
  }
  return {
    ...row,
    dateOfBirth: decryptField(row.dateOfBirth),
    address: decryptOptionalField(row.address),
  };
}

export async function listPatients(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListPatientsQuery, 'search'>,
) {
  assertStaffCanViewPatients(actor);

  const conditions = [];
  if (filters.search) {
    const term = `%${filters.search.trim()}%`;
    // Name, email or phone - plus an exact patient ID, which is what the
    // QR code on a patient's health card contains.
    conditions.push(
      or(
        like(users.firstName, term),
        like(users.lastName, term),
        // Full name typed in one go, e.g. "Mary Banda"
        like(sql`CONCAT(${users.firstName}, ' ', ${users.lastName})`, term),
        like(users.email, term),
        like(users.phone, term),
        eq(patientProfiles.id, filters.search),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        id: patientProfiles.id,
        userId: patientProfiles.userId,
        dateOfBirth: patientProfiles.dateOfBirth,
        gender: patientProfiles.gender,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        phone: users.phone,
      })
      .from(patientProfiles)
      .innerJoin(users, eq(patientProfiles.userId, users.id))
      .where(whereClause)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(patientProfiles)
      .innerJoin(users, eq(patientProfiles.userId, users.id))
      .where(whereClause),
  ]);

  const data = rows.map((row) => ({ ...row, dateOfBirth: decryptField(row.dateOfBirth) }));

  return { data, meta: buildMeta(pagination, count) };
}

export async function getPatientById(id: string, actor: AuthenticatedUser, ipAddress?: string) {
  const patient = await getProfileRow(id);
  assertCanAccessPatient(patient.userId, actor);

  await recordAuditLog({
    actor,
    action: 'READ',
    entityType: 'PATIENT',
    entityId: id,
    ipAddress,
  });

  return patient;
}

export async function getMyPatientProfile(actor: AuthenticatedUser) {
  const [row] = await db
    .select({ id: patientProfiles.id })
    .from(patientProfiles)
    .where(eq(patientProfiles.userId, actor.id))
    .limit(1);
  if (!row) {
    throw new NotFoundError('Patient profile not found');
  }
  return getProfileRow(row.id);
}

/**
 * Renders the patient's QR health card as a PDF. Access mirrors
 * getPatientById - the patient themselves, or staff who can view
 * patient records.
 */
export async function generateHealthCard(
  id: string,
  actor: AuthenticatedUser,
): Promise<{ pdf: Buffer; fileName: string }> {
  const [row] = await db
    .select({
      id: patientProfiles.id,
      userId: patientProfiles.userId,
      dateOfBirth: patientProfiles.dateOfBirth,
      gender: patientProfiles.gender,
      bloodGroup: patientProfiles.bloodGroup,
      emergencyContactName: patientProfiles.emergencyContactName,
      emergencyContactPhone: patientProfiles.emergencyContactPhone,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Patient not found');
  }
  assertCanAccessPatient(row.userId, actor);

  const pdf = await generateHealthCardPdf({
    patientId: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    dateOfBirth: decryptField(row.dateOfBirth),
    gender: row.gender,
    bloodGroup: row.bloodGroup,
    emergencyContactName: row.emergencyContactName,
    emergencyContactPhone: row.emergencyContactPhone,
  });

  return { pdf, fileName: `health-card-${row.id}.pdf` };
}

export async function updatePatient(
  id: string,
  actor: AuthenticatedUser,
  input: UpdatePatientInput,
  ipAddress?: string,
) {
  const existing = await getProfileRow(id);
  assertCanAccessPatient(existing.userId, actor);

  const updateValues: typeof input = { ...input };
  if (updateValues.dateOfBirth) {
    updateValues.dateOfBirth = encryptField(updateValues.dateOfBirth);
  }
  if (updateValues.address) {
    updateValues.address = encryptOptionalField(updateValues.address) ?? undefined;
  }

  await db.update(patientProfiles).set(updateValues).where(eq(patientProfiles.id, id));

  await recordAuditLog({
    actor,
    action: 'UPDATE',
    entityType: 'PATIENT',
    entityId: id,
    ipAddress,
    metadata: { changedFields: Object.keys(input) },
  });

  return getProfileRow(id);
}