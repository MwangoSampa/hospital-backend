import { z } from 'zod';
import { prescriptionStatusValues } from '../../db/schema/enums';

export const createMedicationSchema = z.object({
  name: z.string().min(1).max(200),
  genericName: z.string().max(200).optional(),
  dosageForm: z.string().max(100).optional(),
  strength: z.string().max(100).optional(),
  unitPrice: z.number().positive(),
  stockQuantity: z.number().int().nonnegative().default(0),
  reorderLevel: z.number().int().nonnegative().default(10),
});

export const updateMedicationSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  genericName: z.string().max(200).optional(),
  dosageForm: z.string().max(100).optional(),
  strength: z.string().max(100).optional(),
  unitPrice: z.number().positive().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

export const adjustStockSchema = z.object({
  delta: z.number().int().refine((v) => v !== 0, 'delta must not be zero'),
  reason: z.string().max(300).optional(),
});

export const listMedicationsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  lowStockOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createPrescriptionSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  notes: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        medicationId: z.string().uuid(),
        quantity: z.number().int().positive(),
        dosageInstructions: z.string().max(300).optional(),
      }),
    )
    .min(1, 'A prescription must include at least one medication'),
});

export const listPrescriptionsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(prescriptionStatusValues).optional(),
  patientId: z.string().uuid().optional(),
});

export type CreateMedicationInput = z.infer<typeof createMedicationSchema>;
export type UpdateMedicationInput = z.infer<typeof updateMedicationSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type ListMedicationsQuery = z.infer<typeof listMedicationsQuerySchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type ListPrescriptionsQuery = z.infer<typeof listPrescriptionsQuerySchema>;