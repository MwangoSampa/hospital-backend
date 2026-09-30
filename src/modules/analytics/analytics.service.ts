import { db } from '../../db/client';
import { count, eq, sql } from 'drizzle-orm';
import { patientProfiles, appointments, patientQueue, labOrders, prescriptions, medications } from '../../db/schema';

export async function getDashboardStats() {
  const [totalPatientsResult] = await db.select({ count: count() }).from(patientProfiles);
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const [appointmentsTodayResult] = await db.select({ count: count() })
    .from(appointments)
    .where(sql`${appointments.scheduledAt} >= ${today}`);
    
  const [completedAppointmentsResult] = await db.select({ count: count() })
    .from(appointments)
    .where(eq(appointments.status, 'COMPLETED'));
    
  const [waitingPatientsResult] = await db.select({ count: count() })
    .from(patientQueue)
    .where(eq(patientQueue.status, 'WAITING'));
    
  const [inConsultationResult] = await db.select({ count: count() })
    .from(patientQueue)
    .where(eq(patientQueue.status, 'IN_CONSULTATION'));
    
  const [pendingLabRequestsResult] = await db.select({ count: count() })
    .from(labOrders)
    .where(eq(labOrders.status, 'REQUESTED'));
    
  const [completedLabTestsResult] = await db.select({ count: count() })
    .from(labOrders)
    .where(eq(labOrders.status, 'COMPLETED'));
    
  const [pendingPrescriptionsResult] = await db.select({ count: count() })
    .from(prescriptions)
    .where(eq(prescriptions.status, 'PENDING'));
    
  const [lowStockResult] = await db.select({ count: count() })
    .from(medications)
    .where(sql`${medications.stockQuantity} <= ${medications.reorderLevel}`);

  return {
    totalPatients: totalPatientsResult.count,
    appointmentsToday: appointmentsTodayResult.count,
    completedAppointments: completedAppointmentsResult.count,
    waitingPatients: waitingPatientsResult.count,
    inConsultation: inConsultationResult.count,
    pendingLabRequests: pendingLabRequestsResult.count,
    completedLabTests: completedLabTestsResult.count,
    pendingPrescriptions: pendingPrescriptionsResult.count,
    lowStockMedicines: lowStockResult.count,
  };
}
