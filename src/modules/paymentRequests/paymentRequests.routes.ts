import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { confirmPaymentSchema, createPaymentRequestSchema, resolvePaymentRequestSchema } from './paymentRequests.schema';
import * as paymentRequestsController from './paymentRequests.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: createPaymentRequestSchema }),
  paymentRequestsController.createPaymentRequest,
);

// A patient's app polls this repeatedly to check for an incoming
// mobile money request. Must be declared BEFORE the '/:id' route below,
// otherwise Express would try to treat "pending" as an :id value.
router.get('/pending', authorize('PATIENT'), paymentRequestsController.listPendingForMe);

router.get('/:id', paymentRequestsController.getPaymentRequest);

// The patient approves (PIN) or cancels from the payment screen in the app.
router.post(
  '/:id/confirm',
  authorize('PATIENT'),
  validate({ body: confirmPaymentSchema }),
  paymentRequestsController.confirmPayment,
);

// Admin-only: settle a stuck PENDING request from the reconciliation screen.
router.post(
  '/:id/resolve',
  authorize('ADMIN'),
  validate({ body: resolvePaymentRequestSchema }),
  paymentRequestsController.resolveManually,
);

export default router;
