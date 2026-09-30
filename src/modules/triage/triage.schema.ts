import { z } from 'zod';
import { triagePriorityValues, queueStatusValues } from '../../db/schema';

export const createTriageSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  temperature: z.number().min(30).max(45).optional(),
  bloodPressure: z.string().max(20).optional(),
  heartRate: z.number().int().min(0).max(300).optional(),
  symptoms: z.string().optional(),
  reasonForVisit: z.string().optional(),
  relevantExistingConditions: z.string().optional(),
  priority: z.enum(triagePriorityValues).optional(),
});

export const updateQueueStatusSchema = z.object({
  status: z.enum(queueStatusValues),
});
