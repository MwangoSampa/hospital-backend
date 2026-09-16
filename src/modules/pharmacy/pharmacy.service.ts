import { randomUUID } from 'crypto';
import { and, desc, eq, like, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { medications, prescriptionItems, prescriptions, patientProfiles, doctorProfiles, users } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { dispatchNotification } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  CreateMedicationInput,
  UpdateMedicationInput,
  AdjustStockInput,
  ListMedicationsQuery,
  CreatePrescriptionInput,
  ListPrescriptionsQuery,
} from './pharmacy.schema';

const STAFF_WHO_MANAGE_MEDICATIONS = ['ADMIN', 'PHARMACIST'] as const;

function assertCanManageMedications(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_MANAGE_MEDICATIONS.includes(actor.role as (typeof STAFF_WHO_MANAGE_MEDICATIONS)[number])) {
    throw new ForbiddenError('Only pharmacists or admins can manage the medication catalog');
  }
}

// --- Medications ---

export async function createMedication(actor: AuthenticatedUser, input: CreateMedicationInput) {
  assertCanManageMedications(actor);

  const id = randomUUID();
  await db.insert(medications).values({
    id,
    name: input.name,
    genericName: input.genericName,
    dosageForm: input.dosageForm,
    strength: input.strength,
    unitPrice: input.unitPrice.toFixed(2),
    stockQuantity: input.stockQuantity,
    reorderLevel: input.reorderLevel,
  });

  return getMedicationById(id);
}

export async function listMedications(
  pagination: PaginationQuery,
  filters: Pick<ListMedicationsQuery, 'search' | 'lowStockOnly'>,
) {
  const conditions = [eq(medications.isActive, true)];
  if (filters.search) {
    const term = `%${filters.search}%`;
   conditions.push(or(like(medications.name, term), like(medications.genericName, term))!);
  }
  if (filters.lowStockOnly) {
    conditions.push(lte(medications.stockQuantity, medications.reorderLevel));
  }
  const whereClause = and(...conditions);

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(medications)
      .where(whereClause)
      .orderBy(medications.name)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(medications).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function getMedicationById(id: string) {
  const [medication] = await db.select().from(medications).where(eq(medications.id, id)).limit(1);
  if (!medication) {
    throw new NotFoundError('Medication not found');
  }
  return medication;
}

export async function updateMedication(actor: AuthenticatedUser, id: string, input: UpdateMedicationInput) {
  assertCanManageMedications(actor);
  await getMedicationById(id);

  const updateValues: Record<string, unknown> = { ...input };
  if (input.unitPrice !== undefined) {
    updateValues.unitPrice = input.unitPrice.toFixed(2);
  }

  await db.update(medications).set(updateValues).where(eq(medications.id, id));
  return getMedicationById(id);
}

export async function adjustStock(actor: AuthenticatedUser, id: string, input: AdjustStockInput) {
  assertCanManageMedications(actor);
  const medication = await getMedicationById(id);

  const newQuantity = medication.stockQuantity + input.delta;
  if (newQuantity < 0) {
    throw new BadRequestError('This adjustment would make stock negative', 'INVALID_ADJUSTMENT');
  }

  await db.update(medications).set({ stockQuantity: newQuantity }).where(eq(medications.id, id));
  return getMedicationById(id);
}

// --- Prescriptions ---

function assertCanAccessPrescription(
  prescription: { patientUserId: string; doctorUserId: string },
  actor: AuthenticatedUser,
): void {
  if (actor.role === 'ADMIN' || actor.role === 'PHARMACIST') return;
  if (actor.role === 'PATIENT' && actor.id === prescription.patientUserId) return;
  if (actor.role === 'DOCTOR' && actor.id === prescription.doctorUserId) return;
  throw new ForbiddenError('You do not have access to this prescription');
}

async function getPrescriptionRow(id: string) {
  const [row] = await db
    .select({
      id: prescriptions.id,
      patientId: prescriptions.patientId,
      doctorId: prescriptions.doctorId,
      status: prescriptions.status,
      notes: prescriptions.notes,
      dispensedAt: prescriptions.dispensedAt,
      createdAt: prescriptions.createdAt,
    })
    .from(prescriptions)
    .where(eq(prescriptions.id, id))
    .limit(1);
  if (!row) {
    throw new NotFoundError('Prescription not found');
  }
  return row;
}

async function getPrescriptionWithDetails(id: string) {
  const prescription = await getPrescriptionRow(id);

  const [patientRow] = await db
    .select({ userId: patientProfiles.userId, firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, prescription.patientId))
    .limit(1);
  if (!patientRow) {
    throw new NotFoundError('Patient not found for this prescription');
  }

  const [doctorRow] = await db
    .select({ userId: doctorProfiles.userId, firstName: users.firstName, lastName: users.lastName })
    .from(doctorProfiles)
    .innerJoin(users, eq(doctorProfiles.userId, users.id))
    .where(eq(doctorProfiles.id, prescription.doctorId))
    .limit(1);
  if (!doctorRow) {
    throw new NotFoundError('Doctor not found for this prescription');
  }

  const items = await db
    .select({
      id: prescriptionItems.id,
      medicationId: prescriptionItems.medicationId,
      quantity: prescriptionItems.quantity,
      dosageInstructions: prescriptionItems.dosageInstructions,
      medicationName: medications.name,
    })
    .from(prescriptionItems)
    .innerJoin(medications, eq(prescriptionItems.medicationId, medications.id))
    .where(eq(prescriptionItems.prescriptionId, id));

  return { ...prescription, patient: patientRow, doctor: doctorRow, items };
}

export async function createPrescription(actor: AuthenticatedUser, input: CreatePrescriptionInput) {
  if (actor.role !== 'DOCTOR') {
    throw new ForbiddenError('Only a doctor can write a prescription');
  }

  const [doctorProfile] = await db
    .select({ id: doctorProfiles.id })
    .from(doctorProfiles)
    .where(eq(doctorProfiles.userId, actor.id))
    .limit(1);
  if (!doctorProfile) {
    throw new NotFoundError('Doctor profile not found');
  }

  const prescriptionId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(prescriptions).values({
      id: prescriptionId,
      patientId: input.patientId,
      doctorId: doctorProfile.id,
      appointmentId: input.appointmentId,
      notes: input.notes,
      status: 'PENDING',
    });

    await tx.insert(prescriptionItems).values(
      input.items.map((item) => ({
        id: randomUUID(),
        prescriptionId,
        medicationId: item.medicationId,
        quantity: item.quantity,
        dosageInstructions: item.dosageInstructions,
      })),
    );
  });

  return getPrescriptionWithDetails(prescriptionId);
}

export async function listPrescriptions(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListPrescriptionsQuery, 'status' | 'patientId'>,
) {
  const conditions = [];

  if (actor.role === 'PATIENT') {
    const [profile] = await db
      .select({ id: patientProfiles.id })
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, actor.id))
      .limit(1);
    if (!profile) throw new NotFoundError('Patient profile not found');
    conditions.push(eq(prescriptions.patientId, profile.id));
  } else if (actor.role === 'DOCTOR') {
    const [profile] = await db
      .select({ id: doctorProfiles.id })
      .from(doctorProfiles)
      .where(eq(doctorProfiles.userId, actor.id))
      .limit(1);
    if (!profile) throw new NotFoundError('Doctor profile not found');
    conditions.push(eq(prescriptions.doctorId, profile.id));
  } else if (filters.patientId) {
    conditions.push(eq(prescriptions.patientId, filters.patientId));
  }

  if (filters.status) conditions.push(eq(prescriptions.status, filters.status));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(prescriptions)
      .where(whereClause)
      .orderBy(desc(prescriptions.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(prescriptions).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function getPrescription(id: string, actor: AuthenticatedUser) {
  const details = await getPrescriptionWithDetails(id);
  assertCanAccessPrescription(
    { patientUserId: details.patient.userId, doctorUserId: details.doctor.userId },
    actor,
  );
  return details;
}

export async function dispensePrescription(id: string, actor: AuthenticatedUser) {
  if (actor.role !== 'PHARMACIST' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only a pharmacist or admin can dispense a prescription');
  }

  const details = await getPrescriptionWithDetails(id);
  if (details.status !== 'PENDING') {
    throw new BadRequestError(
      `Cannot dispense a prescription that is already ${details.status.toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  await db.transaction(async (tx) => {
    for (const item of details.items) {
      const [medication] = await tx.select().from(medications).where(eq(medications.id, item.medicationId)).limit(1);
      if (!medication) {
        throw new NotFoundError(`Medication ${item.medicationName} no longer exists`);
      }
      if (medication.stockQuantity < item.quantity) {
        throw new BadRequestError(
          `Not enough stock of ${item.medicationName} to dispense this prescription`,
          'INSUFFICIENT_STOCK',
        );
      }
      await tx
        .update(medications)
        .set({ stockQuantity: medication.stockQuantity - item.quantity })
        .where(eq(medications.id, item.medicationId));
    }

    await tx
      .update(prescriptions)
      .set({ status: 'DISPENSED', dispensedByUserId: actor.id, dispensedAt: new Date() })
      .where(eq(prescriptions.id, id));
  });

  const updated = await getPrescriptionWithDetails(id);

  await dispatchNotification({
    userId: updated.patient.userId,
    type: 'GENERAL',
    title: 'Prescription ready',
    message: 'Your prescribed medication has been dispensed and is ready for pickup.',
  });

  return updated;
}

export async function cancelPrescription(id: string, actor: AuthenticatedUser) {
  const details = await getPrescriptionWithDetails(id);
  assertCanAccessPrescription(
    { patientUserId: details.patient.userId, doctorUserId: details.doctor.userId },
    actor,
  );

  if (actor.role === 'PATIENT') {
    throw new ForbiddenError('Patients cannot cancel a prescription directly - contact your doctor or pharmacy');
  }

  if (details.status !== 'PENDING') {
    throw new BadRequestError(
      `Cannot cancel a prescription that is already ${details.status.toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  await db.update(prescriptions).set({ status: 'CANCELLED' }).where(eq(prescriptions.id, id));
  return getPrescriptionWithDetails(id);
}