import { randomBytes, randomUUID } from 'crypto';
import { and, eq, like, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { patientProfiles, users } from '../../db/schema';
import { ConflictError, NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { recordAuditLog } from '../auditLogs/auditLogs.service';
import { decryptField, decryptOptionalField, encryptField, encryptOptionalField } from '../../lib/encryption';
import { generateHealthCardPdf } from '../../lib/healthCard';
import { hashPassword } from '../auth/password.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreatePatientInput, ListPatientsQuery, UpdatePatientInput } from './patients.schema';

const STAFF_WHO_VIEW_PATIENTS = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN'] as const;
const STAFF_WHO_REGISTER_PATIENTS = ['ADMIN', 'RECEPTIONIST'] as const;

// Patients are hospital records, not app users, so a patient with no email
// gets a placeholder address (the accounts table needs a unique one). It is
// never shown: publicEmail() turns it back into null.
const NO_EMAIL_DOMAIN = '@no-email.invalid';

function publicEmail(email: string): string | null {
  return email.endsWith(NO_EMAIL_DOMAIN) ? null : email;
}

function assertStaffCanViewPatients(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_VIEW_PATIENTS.includes(actor.role as (typeof STAFF_WHO_VIEW_PATIENTS)[number])) {
    throw new ForbiddenError('You do not have permission to view patient records');
  }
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
    email: publicEmail(row.email),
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

  const data = rows.map((row) => ({ ...row, email: publicEmail(row.email), dateOfBirth: decryptField(row.dateOfBirth) }));

  return { data, meta: buildMeta(pagination, count) };
}

export async function getPatientById(id: string, actor: AuthenticatedUser, ipAddress?: string) {
  const patient = await getProfileRow(id);
  assertStaffCanViewPatients(actor);

  await recordAuditLog({
    actor,
    action: 'READ',
    entityType: 'PATIENT',
    entityId: id,
    ipAddress,
  });

  return patient;
}

/**
 * Renders the patient's QR health card as a PDF for reception to print or
 * send to the patient. Any staff member who can view patient records may.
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
  assertStaffCanViewPatients(actor);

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
  assertStaffCanViewPatients(actor);
  await getProfileRow(id); // 404 if the patient doesn't exist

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
/**
 * Reception (or an admin) registers a new patient. The patient is a record
 * in the hospital system, not an app user: the account behind the record
 * gets a random password nobody knows, and patient accounts cannot log in.
 */
export async function createPatient(actor: AuthenticatedUser, input: CreatePatientInput, ipAddress?: string) {
  if (!STAFF_WHO_REGISTER_PATIENTS.includes(actor.role as (typeof STAFF_WHO_REGISTER_PATIENTS)[number])) {
    throw new ForbiddenError('Only reception or admin staff can register patients');
  }

  const userId = randomUUID();
  const email = input.email?.trim().toLowerCase() || `patient-${userId}${NO_EMAIL_DOMAIN}`;
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    throw new ConflictError('A patient or staff member with this email already exists');
  }

  const profileId = randomUUID();
  const unusablePasswordHash = await hashPassword(randomBytes(32).toString('hex'));

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email,
      passwordHash: unusablePasswordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      role: 'PATIENT',
    });
    await tx.insert(patientProfiles).values({
      id: profileId,
      userId,
      dateOfBirth: encryptField(input.dateOfBirth),
      gender: input.gender,
      address: encryptOptionalField(input.address),
    });
  });

  await recordAuditLog({ actor, action: 'CREATE', entityType: 'PATIENT', entityId: profileId, ipAddress });

  return getProfileRow(profileId);
}
