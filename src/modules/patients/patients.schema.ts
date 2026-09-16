import { z } from 'zod';
import { genderValues } from '../../db/schema/enums';

export const listPatientsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
});

export const updatePatientSchema = z.object({
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateOfBirth must be in YYYY-MM-DD format')
    .optional(),
  gender: z.enum(genderValues).optional(),
  address: z.string().optional(),
});

export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;