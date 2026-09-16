import { z } from 'zod';
import { labOrderStatusValues } from '../../db/schema/enums';

export const createLabTestSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).optional(),
  price: z.number().positive(),
  turnaroundHours: z.number().int().positive().default(24),
});

export const updateLabTestSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(500).optional(),
  price: z.number().positive().optional(),
  turnaroundHours: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
});

export const listLabTestsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
});

export const createLabOrderSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  notes: z.string().max(500).optional(),
  testIds: z.array(z.string().uuid()).min(1, 'A lab order must include at least one test'),
});

export const recordResultSchema = z.object({
  labTestId: z.string().uuid(),
  result: z.string().min(1).max(500),
  notes: z.string().max(500).optional(),
});

export const listLabOrdersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(labOrderStatusValues).optional(),
  patientId: z.string().uuid().optional(),
});

export type CreateLabTestInput = z.infer<typeof createLabTestSchema>;
export type UpdateLabTestInput = z.infer<typeof updateLabTestSchema>;
export type ListLabTestsQuery = z.infer<typeof listLabTestsQuerySchema>;
export type CreateLabOrderInput = z.infer<typeof createLabOrderSchema>;
export type RecordResultInput = z.infer<typeof recordResultSchema>;
export type ListLabOrdersQuery = z.infer<typeof listLabOrdersQuerySchema>;