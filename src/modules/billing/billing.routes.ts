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
router.get('/', validate({ query: listInvoicesQuerySchema }), billingController.listInvoices);
router.get('/:id', billingController.getInvoice);
router.post(
  '/:id/payments',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: recordPaymentSchema }),
  billingController.recordPayment,
);
router.patch('/:id/cancel', authorize('ADMIN', 'RECEPTIONIST'), billingController.cancelInvoice);

export default router;