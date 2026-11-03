import { z } from 'zod';
import { genderValues } from '../../db/schema/enums';

export const listPatientsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
});

export const createPatientSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  phone: z.string().trim().min(7, 'Enter a valid phone number'),
  email: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in YYYY-MM-DD format'),
  gender: z.enum(genderValues),
  address: z.string().optional(),
});

export const updatePatientSchema = z.object({
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateOfBirth must be in YYYY-MM-DD format')
    .optional(),
  gender: z.enum(genderValues).optional(),
  address: z.string().optional(),
});

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;