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

// PDF receipt for a single payment - access control (patient who owns the
// invoice, or reception/admin) is enforced inside the service, same as
// GET /:id above.
router.get('/:id/payments/:paymentId/receipt', billingController.downloadReceipt);

export default router;