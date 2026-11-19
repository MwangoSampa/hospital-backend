import { z } from 'zod';
import { appointmentStatusValues } from '../../db/schema/enums';

export const bookAppointmentSchema = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid(),
  scheduledAt: z.string().datetime({ message: 'scheduledAt must be an ISO 8601 datetime' }),
  durationMinutes: z.number().int().positive().max(240).default(30),
  reason: z.string().max(500).optional(),
  // Where to email the booking confirmation. Saved on the patient's record
  // if it is new or different. Leave empty to keep the patient's current email.
  patientEmail: z.string().trim().toLowerCase().email('Enter a valid email address').optional().or(z.literal('')),
});

export const listAppointmentsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(appointmentStatusValues).optional(),
  doctorId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const cancelAppointmentSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  scheduledAt: z.string().datetime({ message: 'scheduledAt must be an ISO 8601 datetime' }),
  reason: z.string().trim().max(500).optional(),
});

export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
