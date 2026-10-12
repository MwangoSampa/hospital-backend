import { randomUUID } from 'crypto';
import { and, desc, eq, inArray, like, lte, or, sql } from 'drizzle-orm';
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
  UpdatePrescriptionStatusInput,
  DispensePrescriptionInput,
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
    category: input.category,
    batchNumber: input.batchNumber,
    expiryDate: input.expiryDate ? new Date(`${input.expiryDate}T00:00:00`) : undefined,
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
  if (input.expiryDate !== undefined) {
    updateValues.expiryDate = new Date(`${input.expiryDate}T00:00:00`);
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
      dispensedQuantity: prescriptionItems.dispensedQuantity,
      dosageInstructions: prescriptionItems.dosageInstructions,
      medicationName: medications.name,
      stockQuantity: medications.stockQuantity,
    })
    .from(prescriptionItems)
    .innerJoin(medications, eq(prescriptionItems.medicationId, medications.id))
    .where(eq(prescriptionItems.prescriptionId, id));

  return {
    ...prescription,
    patient: patientRow,
    doctor: doctorRow,
    items: items.map(withMedication),
  };
}

function withMedication<T extends { medicationName: string; stockQuantity: number; quantity: number; dispensedQuantity: number }>(item: T) {
  return {
    ...item,
    remainingQuantity: item.quantity - item.dispensedQuantity,
    medication: { name: item.medicationName, stockQuantity: item.stockQuantity },
  };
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

  const ids = rows.map((r) => r.id);
  const patientIds = [...new Set(rows.map((r) => r.patientId))];
  const [itemRows, patientRows] = await Promise.all([
    ids.length
      ? db
          .select({
            id: prescriptionItems.id,
            prescriptionId: prescriptionItems.prescriptionId,
            medicationId: prescriptionItems.medicationId,
            quantity: prescriptionItems.quantity,
            dispensedQuantity: prescriptionItems.dispensedQuantity,
            dosageInstructions: prescriptionItems.dosageInstructions,
            medicationName: medications.name,
            stockQuantity: medications.stockQuantity,
          })
          .from(prescriptionItems)
          .innerJoin(medications, eq(prescriptionItems.medicationId, medications.id))
          .where(inArray(prescriptionItems.prescriptionId, ids))
      : Promise.resolve([]),
    patientIds.length
      ? db
          .select({ id: patientProfiles.id, firstName: users.firstName, lastName: users.lastName })
          .from(patientProfiles)
          .innerJoin(users, eq(patientProfiles.userId, users.id))
          .where(inArray(patientProfiles.id, patientIds))
      : Promise.resolve([]),
  ]);

  const data = rows.map((rx) => {
    const patient = patientRows.find((p) => p.id === rx.patientId);
    return {
      ...rx,
      patient: patient ? { firstName: patient.firstName, lastName: patient.lastName } : undefined,
      items: itemRows.filter((i) => i.prescriptionId === rx.id).map(withMedication),
    };
  });

  return { data, meta: buildMeta(pagination, count) };
}

export async function getPrescription(id: string, actor: AuthenticatedUser) {
  const details = await getPrescriptionWithDetails(id);
  assertCanAccessPrescription(
    { patientUserId: details.patient.userId, doctorUserId: details.doctor.userId },
    actor,
  );
  return details;
}

const DISPENSABLE_STATUSES = ['PENDING', 'PROCESSING', 'PARTIALLY_DISPENSED', 'UNAVAILABLE'];

export async function dispensePrescription(id: string, actor: AuthenticatedUser, input: DispensePrescriptionInput = {}) {
  if (actor.role !== 'PHARMACIST' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only a pharmacist or admin can dispense a prescription');
  }

  const details = await getPrescriptionWithDetails(id);
  if (!DISPENSABLE_STATUSES.includes(details.status)) {
    throw new BadRequestError(
      `Cannot dispense a prescription that is already ${details.status.replace('_', ' ').toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  // What to hand over now: either exactly what was requested, or everything still owed.
  const plan = input.items
    ? input.items.map((requested) => {
        const item = details.items.find((i) => i.medicationId === requested.medicationId);
        if (!item) throw new BadRequestError('One of the medicines is not on this prescription', 'NOT_ON_PRESCRIPTION');
        if (requested.quantity > item.remainingQuantity) {
          throw new BadRequestError(
            `Only ${item.remainingQuantity} of ${item.medicationName} is still owed on this prescription`,
            'OVER_DISPENSE',
          );
        }
        return { item, quantity: requested.quantity };
      })
    : details.items.filter((i) => i.remainingQuantity > 0).map((item) => ({ item, quantity: item.remainingQuantity }));

  if (plan.length === 0) {
    throw new BadRequestError('Nothing left to dispense on this prescription', 'NOTHING_TO_DISPENSE');
  }

  const lowStock: { name: string; stock: number }[] = [];

  await db.transaction(async (tx) => {
    for (const { item, quantity } of plan) {
      const [medication] = await tx.select().from(medications).where(eq(medications.id, item.medicationId)).limit(1);
      if (!medication) throw new NotFoundError(`Medication ${item.medicationName} no longer exists`);
      if (medication.expiryDate && medication.expiryDate < new Date()) {
        throw new BadRequestError(
          `${item.medicationName} (batch ${medication.batchNumber ?? 'unknown'}) expired on ${medication.expiryDate
            .toISOString()
            .slice(0, 10)} - it must not be dispensed. Restock with a new batch first.`,
          'MEDICATION_EXPIRED',
        );
      }
      if (medication.stockQuantity < quantity) {
        throw new BadRequestError(
          `Not enough ${item.medicationName} in stock (have ${medication.stockQuantity}, need ${quantity}). Dispense a smaller amount or mark it unavailable.`,
          'INSUFFICIENT_STOCK',
        );
      }
      const newStock = medication.stockQuantity - quantity;
      await tx.update(medications).set({ stockQuantity: newStock }).where(eq(medications.id, item.medicationId));
      await tx
        .update(prescriptionItems)
        .set({ dispensedQuantity: item.dispensedQuantity + quantity })
        .where(eq(prescriptionItems.id, item.id));
      if (newStock <= medication.reorderLevel) lowStock.push({ name: medication.name, stock: newStock });
    }

    const [{ owed }] = await tx
      .select({ owed: sql<number>`coalesce(sum(${prescriptionItems.quantity} - ${prescriptionItems.dispensedQuantity}), 0)` })
      .from(prescriptionItems)
      .where(eq(prescriptionItems.prescriptionId, id));

    await tx
      .update(prescriptions)
      .set({
        status: Number(owed) > 0 ? 'PARTIALLY_DISPENSED' : 'DISPENSED',
        dispensedByUserId: actor.id,
        dispensedAt: new Date(),
      })
      .where(eq(prescriptions.id, id));
  });

  const updated = await getPrescriptionWithDetails(id);

  await dispatchNotification({
    userId: updated.patient.userId,
    type: 'PRESCRIPTION_READY',
    title: updated.status === 'DISPENSED' ? 'Prescription ready' : 'Prescription partly ready',
    message:
      updated.status === 'DISPENSED'
        ? 'Your medication has been dispensed and is ready for pickup at the pharmacy.'
        : 'Part of your medication is ready for pickup. The pharmacy will let you know when the rest is available.',
  });

  if (lowStock.length > 0) await alertPharmacyLowStock(lowStock);

  return updated;
}

/** Tell every pharmacist (in-app) when a medicine drops to its reorder level. */
async function alertPharmacyLowStock(items: { name: string; stock: number }[]) {
  const pharmacists = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.role, ['PHARMACIST', 'ADMIN']), eq(users.isActive, true)));
  const message = items.map((i) => `${i.name}: ${i.stock} left`).join(', ');
  for (const p of pharmacists) {
    await dispatchNotification({ userId: p.id, type: 'LOW_STOCK', title: 'Low stock - reorder needed', message });
  }
}

export async function updatePrescriptionStatus(id: string, actor: AuthenticatedUser, input: UpdatePrescriptionStatusInput) {
  if (actor.role !== 'PHARMACIST' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only a pharmacist or admin can update a prescription');
  }
  const details = await getPrescriptionWithDetails(id);
  if (details.status === input.status) return details;

  const allowedFrom: Record<UpdatePrescriptionStatusInput['status'], string[]> = {
    PROCESSING: ['PENDING', 'UNAVAILABLE'],
    UNAVAILABLE: ['PENDING', 'PROCESSING', 'PARTIALLY_DISPENSED'],
  };
  if (!allowedFrom[input.status].includes(details.status)) {
    throw new BadRequestError(
      `A prescription that is ${details.status.replace('_', ' ').toLowerCase()} cannot be marked ${input.status.toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  await db.update(prescriptions).set({ status: input.status }).where(eq(prescriptions.id, id));

  if (input.status === 'UNAVAILABLE') {
    await dispatchNotification({
      userId: details.patient.userId,
      type: 'PRESCRIPTION_READY',
      title: 'Medication not available yet',
      message: `The pharmacy can't fill your prescription right now${input.reason ? `: ${input.reason}` : ''}. We will notify you when it is ready, or your doctor may suggest an alternative.`,
    });
  }

  return getPrescriptionWithDetails(id);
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

  if (!['PENDING', 'PROCESSING', 'UNAVAILABLE'].includes(details.status)) {
    throw new BadRequestError(
      `Cannot cancel a prescription that is already ${details.status.replace('_', ' ').toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  await db.update(prescriptions).set({ status: 'CANCELLED' }).where(eq(prescriptions.id, id));
  return getPrescriptionWithDetails(id);
}