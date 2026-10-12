import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  reconciliationPaymentRequestsQuerySchema,
  reconciliationPaymentsQuerySchema,
  reconciliationRangeQuerySchema,
} from './reconciliation.schema';
import * as reconciliationController from './reconciliation.controller';

const router = Router();

// Admin-only, same reasoning as reports.routes.ts - this is a
// transaction-level view across every patient's payments, not something
// reception/pharmacy/lab staff need for day-to-day work.
router.use(authenticate, authorize('ADMIN'));

router.get('/summary', validate({ query: reconciliationRangeQuerySchema }), reconciliationController.getSummary);
router.get(
  '/payments',
  validate({ query: reconciliationPaymentsQuerySchema }),
  reconciliationController.listPayments,
);
router.get(
  '/payment-requests',
  validate({ query: reconciliationPaymentRequestsQuerySchema }),
  reconciliationController.listPaymentRequests,
);

export default router;
