import { z } from 'zod';

export const createTriageSchema = z
  .object({
    patientId: z.string().uuid(),
    appointmentId: z.string().uuid().optional(),
    temperatureC: z.number().min(25).max(45),
    systolicBloodPressure: z.number().int().min(40).max(300),
    diastolicBloodPressure: z.number().int().min(20).max(200),
    heartRateBpm: z.number().int().min(20).max(250),
    symptoms: z.string().trim().min(1, 'Symptoms are required').max(2000),
    reasonForVisit: z.string().trim().min(1, 'Reason for visit is required').max(2000),
    existingConditions: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.systolicBloodPressure > v.diastolicBloodPressure, {
    message: 'Systolic pressure must be higher than diastolic pressure (e.g. 120/80)',
    path: ['systolicBloodPressure'],
  });

export type CreateTriageInput = z.infer<typeof createTriageSchema>;
