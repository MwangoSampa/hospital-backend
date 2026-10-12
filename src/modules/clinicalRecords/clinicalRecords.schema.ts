import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

export const createClinicalRecordSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  symptoms: z.string().trim().max(4000).optional(),
  diagnosis: z.string().trim().min(1, 'A diagnosis is required').max(4000),
  treatmentPlan: z.string().trim().max(4000).optional(),
  consultationNotes: z.string().trim().max(8000).optional(),
  allergies: z.string().trim().max(2000).optional(),
  relevantMedicalHistory: z.string().trim().max(4000).optional(),
  // Accepts both names: the mobile app sends followUpAt.
  followUpAt: isoDate.optional(),
  followUpDate: isoDate.optional(),
  // Staff-only note, never shown to the patient.
  internalNote: z.string().trim().max(4000).optional(),
});

export type CreateClinicalRecordInput = z.infer<typeof createClinicalRecordSchema>;
