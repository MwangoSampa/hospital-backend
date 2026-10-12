import { randomUUID } from 'crypto';
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { labTests, labOrders, labOrderItems, patientProfiles, doctorProfiles, users } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { dispatchNotification } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  CreateLabTestInput,
  UpdateLabTestInput,
  ListLabTestsQuery,
  CreateLabOrderInput,
  RecordResultInput,
  ListLabOrdersQuery,
  UpdateLabStatusInput,
} from './laboratory.schema';

const STAFF_WHO_MANAGE_LAB_TESTS = ['ADMIN', 'LAB_TECHNICIAN'] as const;

function assertCanManageLabTests(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_MANAGE_LAB_TESTS.includes(actor.role as (typeof STAFF_WHO_MANAGE_LAB_TESTS)[number])) {
    throw new ForbiddenError('Only lab technicians or admins can manage the lab test catalog');
  }
}

// --- Lab test catalog ---

export async function createLabTest(actor: AuthenticatedUser, input: CreateLabTestInput) {
  assertCanManageLabTests(actor);

  const id = randomUUID();
  await db.insert(labTests).values({
    id,
    name: input.name,
    description: input.description,
    price: input.price.toFixed(2),
    turnaroundHours: input.turnaroundHours,
  });

  return getLabTestById(id);
}

export async function listLabTests(pagination: PaginationQuery, filters: Pick<ListLabTestsQuery, 'search'>) {
  const conditions = [eq(labTests.isActive, true)];
  if (filters.search) {
    conditions.push(like(labTests.name, `%${filters.search}%`));
  }
  const whereClause = and(...conditions);

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(labTests)
      .where(whereClause)
      .orderBy(labTests.name)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(labTests).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function getLabTestById(id: string) {
  const [labTest] = await db.select().from(labTests).where(eq(labTests.id, id)).limit(1);
  if (!labTest) {
    throw new NotFoundError('Lab test not found');
  }
  return labTest;
}

export async function updateLabTest(actor: AuthenticatedUser, id: string, input: UpdateLabTestInput) {
  assertCanManageLabTests(actor);
  await getLabTestById(id);

  const updateValues: Record<string, unknown> = { ...input };
  if (input.price !== undefined) {
    updateValues.price = input.price.toFixed(2);
  }

  await db.update(labTests).set(updateValues).where(eq(labTests.id, id));
  return getLabTestById(id);
}

// --- Lab orders ---

function assertCanAccessLabOrder(
  order: { patientUserId: string; doctorUserId: string },
  actor: AuthenticatedUser,
): void {
  if (actor.role === 'ADMIN' || actor.role === 'LAB_TECHNICIAN') return;
  if (actor.role === 'PATIENT' && actor.id === order.patientUserId) return;
  if (actor.role === 'DOCTOR' && actor.id === order.doctorUserId) return;
  throw new ForbiddenError('You do not have access to this lab order');
}

async function getLabOrderRow(id: string) {
  const [row] = await db.select().from(labOrders).where(eq(labOrders.id, id)).limit(1);
  if (!row) {
    throw new NotFoundError('Lab order not found');
  }
  return row;
}

async function getLabOrderWithDetails(id: string) {
  const order = await getLabOrderRow(id);

  const [patientRow] = await db
    .select({ userId: patientProfiles.userId, firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, order.patientId))
    .limit(1);
  if (!patientRow) {
    throw new NotFoundError('Patient not found for this lab order');
  }

  const [doctorRow] = await db
    .select({ userId: doctorProfiles.userId, firstName: users.firstName, lastName: users.lastName })
    .from(doctorProfiles)
    .innerJoin(users, eq(doctorProfiles.userId, users.id))
    .where(eq(doctorProfiles.id, order.doctorId))
    .limit(1);
  if (!doctorRow) {
    throw new NotFoundError('Doctor not found for this lab order');
  }

  const items = await db
    .select({
      id: labOrderItems.id,
      labTestId: labOrderItems.labTestId,
      resultValue: labOrderItems.resultValue,
      resultNotes: labOrderItems.resultNotes,
      labTestName: labTests.name,
    })
    .from(labOrderItems)
    .innerJoin(labTests, eq(labOrderItems.labTestId, labTests.id))
    .where(eq(labOrderItems.labOrderId, id));

  return {
    ...order,
    createdAt: order.orderedAt,
    patient: patientRow,
    doctor: doctorRow,
    items,
    // Convenience shape for the mobile app: one line per test.
    tests: items.map((i) => ({ id: i.labTestId, name: i.labTestName, result: i.resultValue, notes: i.resultNotes })),
  };
}

export async function createLabOrder(actor: AuthenticatedUser, input: CreateLabOrderInput) {
  if (actor.role !== 'DOCTOR') {
    throw new ForbiddenError('Only a doctor can place a lab order');
  }

  const [doctorProfile] = await db
    .select({ id: doctorProfiles.id })
    .from(doctorProfiles)
    .where(eq(doctorProfiles.userId, actor.id))
    .limit(1);
  if (!doctorProfile) {
    throw new NotFoundError('Doctor profile not found');
  }

  const orderId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(labOrders).values({
      id: orderId,
      patientId: input.patientId,
      doctorId: doctorProfile.id,
      appointmentId: input.appointmentId,
      notes: input.notes,
      status: 'REQUESTED',
    });

    await tx.insert(labOrderItems).values(
      input.testIds.map((testId) => ({
        id: randomUUID(),
        labOrderId: orderId,
        labTestId: testId,
      })),
    );
  });

  return getLabOrderWithDetails(orderId);
}

export async function listLabOrders(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListLabOrdersQuery, 'status' | 'patientId'>,
) {
  const conditions = [];

  if (actor.role === 'PATIENT') {
    const [profile] = await db
      .select({ id: patientProfiles.id })
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, actor.id))
      .limit(1);
    if (!profile) throw new NotFoundError('Patient profile not found');
    conditions.push(eq(labOrders.patientId, profile.id));
  } else if (actor.role === 'DOCTOR') {
    const [profile] = await db
      .select({ id: doctorProfiles.id })
      .from(doctorProfiles)
      .where(eq(doctorProfiles.userId, actor.id))
      .limit(1);
    if (!profile) throw new NotFoundError('Doctor profile not found');
    conditions.push(eq(labOrders.doctorId, profile.id));
  } else if (filters.patientId) {
    conditions.push(eq(labOrders.patientId, filters.patientId));
  }

  if (filters.status) conditions.push(eq(labOrders.status, filters.status));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(labOrders)
      .where(whereClause)
      .orderBy(desc(labOrders.orderedAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(labOrders).where(whereClause),
  ]);

  // Attach patient names and the tests on each order so the list is
  // readable without opening every order.
  const orderIds = rows.map((r) => r.id);
  const patientIds = [...new Set(rows.map((r) => r.patientId))];
  const [itemRows, patientRows] = await Promise.all([
    orderIds.length
      ? db
          .select({
            labOrderId: labOrderItems.labOrderId,
            labTestId: labOrderItems.labTestId,
            name: labTests.name,
            resultValue: labOrderItems.resultValue,
            resultNotes: labOrderItems.resultNotes,
          })
          .from(labOrderItems)
          .innerJoin(labTests, eq(labOrderItems.labTestId, labTests.id))
          .where(inArray(labOrderItems.labOrderId, orderIds))
      : Promise.resolve([]),
    patientIds.length
      ? db
          .select({ id: patientProfiles.id, firstName: users.firstName, lastName: users.lastName })
          .from(patientProfiles)
          .innerJoin(users, eq(patientProfiles.userId, users.id))
          .where(inArray(patientProfiles.id, patientIds))
      : Promise.resolve([]),
  ]);

  const data = rows.map((order) => {
    const released = order.status === 'COMPLETED' || actor.role !== 'PATIENT';
    const patient = patientRows.find((p) => p.id === order.patientId);
    return {
      ...order,
      createdAt: order.orderedAt,
      patient: patient ? { firstName: patient.firstName, lastName: patient.lastName } : undefined,
      tests: itemRows
        .filter((i) => i.labOrderId === order.id)
        .map((i) => ({
          id: i.labTestId,
          name: i.name,
          // Patients only see results once the lab has released the full order.
          result: released ? i.resultValue : null,
          notes: released ? i.resultNotes : null,
        })),
    };
  });

  return { data, meta: buildMeta(pagination, count) };
}

export async function getLabOrder(id: string, actor: AuthenticatedUser) {
  const details = await getLabOrderWithDetails(id);
  assertCanAccessLabOrder({ patientUserId: details.patient.userId, doctorUserId: details.doctor.userId }, actor);
  if (actor.role === 'PATIENT' && details.status !== 'COMPLETED') {
    // Partial results are not released to the patient until the lab signs off the whole order.
    return {
      ...details,
      items: details.items.map((i) => ({ ...i, resultValue: null, resultNotes: null })),
      tests: details.tests.map((t) => ({ ...t, result: null, notes: null })),
    };
  }
  return details;
}

export async function recordResult(id: string, actor: AuthenticatedUser, input: RecordResultInput) {
  if (actor.role !== 'LAB_TECHNICIAN' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only a lab technician or admin can record results');
  }

  const details = await getLabOrderWithDetails(id);
  if (details.status === 'CANCELLED' || details.status === 'COMPLETED') {
    throw new BadRequestError(
      `Cannot record results on a lab order that is already ${details.status.toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  if (details.status === 'REQUESTED') {
    throw new BadRequestError(
      'Collect the sample first - mark the order as "sample collected" before recording results',
      'SAMPLE_NOT_COLLECTED',
    );
  }

  const item = details.items.find((i) => i.labTestId === input.labTestId);
  if (!item) {
    throw new NotFoundError('This test is not part of the lab order');
  }

  await db
    .update(labOrderItems)
    .set({ resultValue: input.result, resultNotes: input.notes })
    .where(eq(labOrderItems.id, item.id));

  const updated = await getLabOrderWithDetails(id);
  const allResultsIn = updated.items.every((i) => i.resultValue !== null);

  if (allResultsIn) {
    await db
      .update(labOrders)
      .set({ status: 'COMPLETED', completedAt: new Date(), recordedByUserId: actor.id })
      .where(eq(labOrders.id, id));

    await dispatchNotification({
      userId: updated.patient.userId,
      type: 'LAB_RESULT',
      title: 'Lab results ready',
      message: 'Your lab results are ready. Your doctor will review them with you.',
    });
    await dispatchNotification({
      userId: updated.doctor.userId,
      type: 'LAB_RESULT',
      title: 'Lab results ready for review',
      message: `Results are in for ${updated.patient.firstName} ${updated.patient.lastName}: ${updated.items
        .map((i) => i.labTestName)
        .join(', ')}.`,
    });
  } else {
    await db.update(labOrders).set({ status: 'IN_PROGRESS' }).where(eq(labOrders.id, id));
  }

  return getLabOrderWithDetails(id);
}

export async function updateLabOrderStatus(id: string, actor: AuthenticatedUser, input: UpdateLabStatusInput) {
  if (actor.role !== 'LAB_TECHNICIAN' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only a lab technician or admin can update a lab order');
  }
  const details = await getLabOrderWithDetails(id);
  if (details.status === input.status) return details;

  const allowedFrom: Record<UpdateLabStatusInput['status'], string[]> = {
    SAMPLE_COLLECTED: ['REQUESTED'],
    IN_PROGRESS: ['SAMPLE_COLLECTED'],
    COMPLETED: ['SAMPLE_COLLECTED', 'IN_PROGRESS'],
  };
  if (!allowedFrom[input.status].includes(details.status)) {
    throw new BadRequestError(
      `A lab order that is ${details.status.replace('_', ' ').toLowerCase()} cannot be moved to ${input.status
        .replace('_', ' ')
        .toLowerCase()}`,
      'INVALID_STATUS',
    );
  }

  if (input.status === 'COMPLETED') {
    const missing = details.items.filter((i) => i.resultValue === null).map((i) => i.labTestName);
    if (missing.length > 0) {
      throw new BadRequestError(`Record results for every test first. Still missing: ${missing.join(', ')}`, 'RESULTS_MISSING');
    }
    await db
      .update(labOrders)
      .set({ status: 'COMPLETED', completedAt: new Date(), recordedByUserId: actor.id })
      .where(eq(labOrders.id, id));
  } else if (input.status === 'SAMPLE_COLLECTED') {
    await db.update(labOrders).set({ status: 'SAMPLE_COLLECTED', sampleCollectedAt: new Date() }).where(eq(labOrders.id, id));
  } else {
    await db.update(labOrders).set({ status: input.status }).where(eq(labOrders.id, id));
  }

  return getLabOrderWithDetails(id);
}

export async function cancelLabOrder(id: string, actor: AuthenticatedUser) {
  const details = await getLabOrderWithDetails(id);
  assertCanAccessLabOrder({ patientUserId: details.patient.userId, doctorUserId: details.doctor.userId }, actor);

  if (actor.role === 'PATIENT') {
    throw new ForbiddenError('Patients cannot cancel a lab order directly - contact your doctor');
  }

  if (details.status === 'COMPLETED' || details.status === 'CANCELLED') {
    throw new BadRequestError(`Cannot cancel a lab order that is already ${details.status.toLowerCase()}`, 'INVALID_STATUS');
  }

  await db.update(labOrders).set({ status: 'CANCELLED' }).where(eq(labOrders.id, id));
  return getLabOrderWithDetails(id);
}