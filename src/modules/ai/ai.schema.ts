import { z } from 'zod';

const clinicalContextSchema = z.object({
  age: z.number().int().min(0).max(130).optional(),
  sex: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNSPECIFIED']).optional(),
  symptoms: z.array(z.string().min(1).max(200)).max(20).optional(),
  history: z.string().max(2_000).optional(),
  medications: z.array(z.string().min(1).max(200)).max(30).optional(),
  allergies: z.array(z.string().min(1).max(200)).max(30).optional(),
  vitals: z.record(z.string().max(50), z.string().max(100)).optional(),
});

export const doctorAssistSchema = z.object({
  question: z.string().min(5).max(4_000),
  clinicalContext: clinicalContextSchema.optional(),
});

export const laboratoryInterpretSchema = z.object({
  question: z.string().min(5).max(2_000).optional(),
  clinicalContext: clinicalContextSchema.optional(),
  results: z
    .array(
      z.object({
        testName: z.string().min(1).max(200),
        value: z.string().min(1).max(500),
        unit: z.string().max(50).optional(),
        referenceRange: z.string().max(200).optional(),
        flag: z.enum(['LOW', 'HIGH', 'NORMAL', 'ABNORMAL', 'UNKNOWN']).optional(),
        notes: z.string().max(500).optional(),
      }),
    )
    .min(1)
    .max(30),
});

export type DoctorAssistInput = z.infer<typeof doctorAssistSchema>;
export type LaboratoryInterpretInput = z.infer<typeof laboratoryInterpretSchema>;
