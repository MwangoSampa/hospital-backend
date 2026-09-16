import { z } from 'zod';
import { mobileMoneyProviderValues } from '../../db/schema/enums';

export const createPaymentRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  phone: z.string().min(7, 'Enter a valid phone number'),
  provider: z.enum(mobileMoneyProviderValues),
  amount: z.number().positive(),
});

export const respondPaymentRequestSchema = z.object({
  approve: z.boolean(),
  pin: z.string().min(4, 'PIN must be at least 4 digits').optional(),
});

export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;
export type RespondPaymentRequestInput = z.infer<typeof respondPaymentRequestSchema>;