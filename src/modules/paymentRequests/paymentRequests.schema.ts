import { z } from 'zod';
import { mobileMoneyProviderValues } from '../../db/schema/enums';

export const createPaymentRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  phone: z.string().min(7, 'Enter a valid phone number'),
  provider: z.enum(mobileMoneyProviderValues),
  amount: z.number().positive(),
});

// Admin-only manual override for testing/demoing without a public
// callback URL configured yet (Africa's Talking needs an internet-
// reachable HTTPS endpoint to call back to - during local development
// that usually means not having one). Lets you force a request to
// SUCCESS/FAILED the same way the real webhook would.
export const simulateCallbackSchema = z.object({
  status: z.enum(['SUCCESS', 'FAILED']),
  reason: z.string().optional(),
});

// Simulator mode: the patient approves or declines in their app.
export const confirmPaymentSchema = z.object({
  approve: z.boolean(),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits').optional(),
});

export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;
export type SimulateCallbackInput = z.infer<typeof simulateCallbackSchema>;