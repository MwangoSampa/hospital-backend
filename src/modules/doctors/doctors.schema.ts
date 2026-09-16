import { z } from 'zod';

export const listDoctorsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  specialty: z.string().optional(),
});

export const updateDoctorSchema = z.object({
  specialty: z.string().min(1).optional(),
  bio: z.string().max(1000).optional(),
  consultationFee: z.number().positive().optional(),
});

export const setAvailabilitySchema = z.object({
  slots: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'startTime must be in HH:MM format'),
        endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'endTime must be in HH:MM format'),
        slotDurationMinutes: z.number().int().positive().default(30),
      }),
    )
    .min(1, 'At least one availability slot is required'),
});

export type ListDoctorsQuery = z.infer<typeof listDoctorsQuerySchema>;
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;
export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;