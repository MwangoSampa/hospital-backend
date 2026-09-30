import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { triageRecords, patientQueue } from '../../db/schema';


export async function createTriageRecord(data: any) {
  return await db.transaction(async (tx) => {
    const [triageId] = await tx.insert(triageRecords).values(data);
    
    await tx.insert(patientQueue).values({
      patientId: data.patientId,
      triageId: triageId.insertId.toString(),
      status: 'WAITING',
    });

    return { id: triageId.insertId.toString() };
  });
}

export async function getQueue() {
  return await db.select().from(patientQueue).where(eq(patientQueue.status, 'WAITING'));
}

export async function updateQueueStatus(queueId: string, status: any) {
  await db.update(patientQueue).set({ status }).where(eq(patientQueue.id, queueId));
  return { id: queueId, status };
}
