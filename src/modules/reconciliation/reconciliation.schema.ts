import { z } from 'zod';
import { paymentMethodValues, paymentRequestStatusValues } from '../../db/schema/enums';

export const reconciliationRangeQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const reconciliationPaymentsQuerySchema = reconciliationRangeQuerySchema.extend({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  method: z.enum(paymentMethodValues).optional(),
});

export const reconciliationPaymentRequestsQuerySchema = reconciliationRangeQuerySchema.extend({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(paymentRequestStatusValues).optional(),
});

export type ReconciliationRangeQuery = z.infer<typeof reconciliationRangeQuerySchema>;
export type ReconciliationPaymentsQuery = z.infer<typeof reconciliationPaymentsQuerySchema>;
export type ReconciliationPaymentRequestsQuery = z.infer<typeof reconciliationPaymentRequestsQuerySchema>;
