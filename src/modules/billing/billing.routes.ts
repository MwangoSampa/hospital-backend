import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createInvoiceSchema, listInvoicesQuerySchema, recordPaymentSchema } from './billing.schema';
import * as billingController from './billing.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: createInvoiceSchema }),
  billingController.createInvoice,
);
router.get('/', authorize('ADMIN', 'RECEPTIONIST'), validate({ query: listInvoicesQuerySchema }), billingController.listInvoices);
router.get('/:id', authorize('ADMIN', 'RECEPTIONIST'), billingController.getInvoice);
router.post(
  '/:id/payments',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: recordPaymentSchema }),
  billingController.recordPayment,
);
router.patch('/:id/cancel', authorize('ADMIN', 'RECEPTIONIST'), billingController.cancelInvoice);

// PDF receipt for a single payment, to print or send to the patient.
router.get('/:id/payments/:paymentId/receipt', authorize('ADMIN', 'RECEPTIONIST'), billingController.downloadReceipt);

export default router;