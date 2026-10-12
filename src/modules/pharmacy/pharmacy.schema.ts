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
  category: z.string().max(100).optional(),
  batchNumber: z.string().max(100).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expiryDate must be YYYY-MM-DD').optional(),
});

export const updateMedicationSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  genericName: z.string().max(200).optional(),
  dosageForm: z.string().max(100).optional(),
  strength: z.string().max(100).optional(),
  unitPrice: z.number().positive().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
  category: z.string().max(100).optional(),
  batchNumber: z.string().max(100).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expiryDate must be YYYY-MM-DD').optional(),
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

// Pharmacist workflow steps that are not a dispense: start preparing the
// order, or flag that a medicine is out of stock.
export const updatePrescriptionStatusSchema = z.object({
  status: z.enum(['PROCESSING', 'UNAVAILABLE']),
  reason: z.string().max(300).optional(),
});

// Omit `items` to hand over everything still owed. Pass items to dispense
// only part of it (e.g. pharmacy only has 10 of 20 tablets today).
export const dispensePrescriptionSchema = z.preprocess(
  (body) => body ?? {},
  z.object({
    items: z
      .array(z.object({ medicationId: z.string().uuid(), quantity: z.number().int().positive() }))
      .min(1)
      .optional(),
  }),
);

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
export type UpdatePrescriptionStatusInput = z.infer<typeof updatePrescriptionStatusSchema>;
export type DispensePrescriptionInput = z.infer<typeof dispensePrescriptionSchema>;
