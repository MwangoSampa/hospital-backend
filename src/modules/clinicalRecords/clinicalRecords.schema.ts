import { z } from 'zod';

export const createClinicalRecordSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  consultationNotes: z.string().optional(),
  symptoms: z.string().optional(),
  diagnosis: z.string().optional(),
  treatmentPlan: z.string().optional(),
  allergies: z.string().optional(),
  relevantMedicalHistory: z.string().optional(),
  followUpDate: z.string().optional(),
});
