import { z } from 'zod';
import { queueStatusValues } from '../../db/schema/enums';

export const addToQueueSchema = z.object({
  patientId: z.string().uuid(),
  triageId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
});

export const updateQueueStatusSchema = z.object({
  status: z.enum(queueStatusValues),
});

export const listQueueQuerySchema = z.object({
  // Default: only people still in the building (waiting/called/being seen).
  includeFinished: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export type AddToQueueInput = z.infer<typeof addToQueueSchema>;
export type QueueStatus = (typeof queueStatusValues)[number];
