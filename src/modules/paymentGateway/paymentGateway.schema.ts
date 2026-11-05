import { z } from 'zod';

export const NETWORKS = ['AIRTEL_MONEY', 'MTN_MONEY'] as const;
export const INSURERS = ['NHIMA', 'ZSIC Life', 'Madison', 'Professional Life'] as const;

// Reception asks the payment gateway to collect money for an invoice.
export const createChargeSchema = z
  .object({
    invoiceId: z.string().uuid(),
    amount: z.number().positive(),
    method: z.enum(['MOBILE_MONEY', 'CARD', 'INSURANCE']),
    network: z.enum(NETWORKS).optional(),
    phone: z.string().trim().optional(),
    accountNumber: z.string().trim().optional(),
    insurer: z.string().trim().optional(),
    memberId: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    const digits = (v.phone ?? '').replace(/\D/g, '');
    if ((v.method === 'MOBILE_MONEY' || v.method === 'CARD') && digits.length < 9) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: "Enter the patient's phone number (e.g. 0971234567)" });
    }
    if (v.method === 'MOBILE_MONEY' && !v.network) {
      ctx.addIssue({ code: 'custom', path: ['network'], message: 'Choose Airtel Money or MTN Money' });
    }
    if (v.method === 'CARD' && (v.accountNumber ?? '').replace(/\D/g, '').length < 6) {
      ctx.addIssue({ code: 'custom', path: ['accountNumber'], message: "Enter the patient's bank account or card number" });
    }
    if (v.method === 'INSURANCE' && (!v.insurer || !v.memberId || v.memberId.length < 4)) {
      ctx.addIssue({ code: 'custom', path: ['memberId'], message: 'Choose the insurer and enter the member ID' });
    }
  });

// The patient answers the prompt on their phone.
export const respondSchema = z.object({
  phone: z.string().trim().min(9),
  approve: z.boolean(),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits').optional(),
});

export type CreateChargeInput = z.infer<typeof createChargeSchema>;
export type RespondInput = z.infer<typeof respondSchema>;
