import { z } from 'zod';

export const dateRangeQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const registrationsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  groupBy: z.enum(['day', 'month']).default('day'),
});

export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;
export type RegistrationsQuery = z.infer<typeof registrationsQuerySchema>;