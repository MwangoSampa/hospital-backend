import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { confirmPaymentSchema, createPaymentRequestSchema, simulateCallbackSchema } from './paymentRequests.schema';
import * as paymentRequestsController from './paymentRequests.controller';

const router = Router();

// Public - Africa's Talking POSTs here directly with no Authorization
// header, so this must be declared BEFORE router.use(authenticate)
// below (Express only applies a .use() middleware to routes registered
// after it on the same router). Configure this URL as your Payment
// Product's "Payment Notification URL" on the Africa's Talking
// dashboard, e.g. https://your-domain.example/api/v1/payment-requests/callback
router.post('/callback', paymentRequestsController.paymentCallback);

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

// Simulator mode: the patient approves/declines from the PIN screen in the app.
router.post(
  '/:id/confirm',
  authorize('PATIENT'),
  validate({ body: confirmPaymentSchema }),
  paymentRequestsController.confirmPayment,
);

// Admin-only manual override for testing/demoing without a public
// callback URL configured yet - see paymentRequests.schema.ts.
router.post(
  '/:id/simulate-callback',
  authorize('ADMIN'),
  validate({ body: simulateCallbackSchema }),
  paymentRequestsController.simulateCallback,
);

export default router;
