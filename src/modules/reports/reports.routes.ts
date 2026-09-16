import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { dateRangeQuerySchema, registrationsQuerySchema } from './reports.schema';
import * as reportsController from './reports.controller';

const router = Router();

// Reporting is admin-only for now - it's aggregate data across every
// patient/doctor, which is a level of visibility the other staff roles
// don't need day-to-day.
router.use(authenticate, authorize('ADMIN'));

router.get(
  '/appointments-summary',
  validate({ query: dateRangeQuerySchema }),
  reportsController.appointmentsSummary,
);
router.get(
  '/revenue-summary',
  validate({ query: dateRangeQuerySchema }),
  reportsController.revenueSummary,
);
router.get('/pharmacy-stock', reportsController.pharmacyStockSummary);
router.get(
  '/lab-turnaround',
  validate({ query: dateRangeQuerySchema }),
  reportsController.labTurnaroundSummary,
);
router.get(
  '/patient-registrations',
  validate({ query: registrationsQuerySchema }),
  reportsController.patientRegistrationsSummary,
);

export default router;