import { z } from 'zod';
import { invoiceStatusValues, paymentMethodValues } from '../../db/schema/enums';

export const createInvoiceSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        description: z.string().min(1).max(300),
        quantity: z.number().int().positive(),
        unitPrice: z.number().positive(),
      }),
    )
    .min(1, 'An invoice must have at least one item'),
  notes: z.string().max(500).optional(),
  dueDate: z.string().datetime().optional(),
});

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(invoiceStatusValues).optional(),
  patientId: z.string().uuid().optional(),
});

export const recordPaymentSchema = z
  .object({
    amount: z.number().positive(),
    method: z.enum(paymentMethodValues),
    reference: z.string().trim().max(150).optional(),
  })
  .refine((v) => v.method !== 'MOBILE_MONEY' || (v.reference && v.reference.length > 0), {
    message: 'Enter the mobile money transaction ID from the confirmation SMS',
    path: ['reference'],
  });

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;