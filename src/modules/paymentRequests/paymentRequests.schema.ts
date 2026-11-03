import { z } from 'zod';
import { mobileMoneyProviderValues } from '../../db/schema/enums';

export const createPaymentRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  phone: z.string().min(7, 'Enter a valid phone number'),
  provider: z.enum(mobileMoneyProviderValues),
  amount: z.number().positive(),
});

// Admin-only: settle a stuck PENDING request from the reconciliation screen.
export const resolvePaymentRequestSchema = z.object({
  status: z.enum(['SUCCESS', 'FAILED']),
  reason: z.string().optional(),
});

// The patient approves (with their PIN) or cancels in their app.
export const confirmPaymentSchema = z.object({
  approve: z.boolean(),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits').optional(),
});

export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;
export type ResolvePaymentRequestInput = z.infer<typeof resolvePaymentRequestSchema>;