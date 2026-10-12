import { and, count, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { patientProfiles, appointments, patientQueue, labOrders, prescriptions, medications } from '../../db/schema';

/** One-call snapshot of how the hospital is doing today (ADMIN dashboard). */
export async function getDashboardStats() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const one = async (query: Promise<{ count: number }[]>) => Number((await query)[0]?.count ?? 0);

  const [
    totalPatients,
    appointmentsToday,
    completedAppointments,
    waitingPatients,
    urgentWaiting,
    inConsultation,
    seenToday,
    pendingLabRequests,
    completedLabTests,
    pendingPrescriptions,
    lowStockMedicines,
  ] = await Promise.all([
    one(db.select({ count: count() }).from(patientProfiles)),
    one(
      db
        .select({ count: count() })
        .from(appointments)
        .where(and(gte(appointments.scheduledAt, today), lt(appointments.scheduledAt, tomorrow))),
    ),
    one(db.select({ count: count() }).from(appointments).where(eq(appointments.status, 'COMPLETED'))),
    one(db.select({ count: count() }).from(patientQueue).where(eq(patientQueue.status, 'WAITING'))),
    one(
      db
        .select({ count: count() })
        .from(patientQueue)
        .where(and(eq(patientQueue.status, 'WAITING'), eq(patientQueue.priority, 'URGENT'))),
    ),
    one(db.select({ count: count() }).from(patientQueue).where(eq(patientQueue.status, 'IN_CONSULTATION'))),
    one(
      db
        .select({ count: count() })
        .from(patientQueue)
        .where(and(eq(patientQueue.status, 'COMPLETED'), gte(patientQueue.completedAt, today))),
    ),
    one(
      db
        .select({ count: count() })
        .from(labOrders)
        .where(inArray(labOrders.status, ['REQUESTED', 'SAMPLE_COLLECTED', 'IN_PROGRESS'])),
    ),
    one(db.select({ count: count() }).from(labOrders).where(eq(labOrders.status, 'COMPLETED'))),
    one(
      db
        .select({ count: count() })
        .from(prescriptions)
        .where(inArray(prescriptions.status, ['PENDING', 'PROCESSING', 'PARTIALLY_DISPENSED', 'UNAVAILABLE'])),
    ),
    one(
      db
        .select({ count: count() })
        .from(medications)
        .where(and(eq(medications.isActive, true), sql`${medications.stockQuantity} <= ${medications.reorderLevel}`)),
    ),
  ]);

  return {
    totalPatients,
    appointmentsToday,
    completedAppointments,
    waitingPatients,
    urgentWaiting,
    inConsultation,
    seenToday,
    pendingLabRequests,
    completedLabTests,
    pendingPrescriptions,
    lowStockMedicines,
  };
}
