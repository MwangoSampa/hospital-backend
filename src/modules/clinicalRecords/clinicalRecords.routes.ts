import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createClinicalRecordSchema } from './clinicalRecords.schema';
import * as clinicalRecordsController from './clinicalRecords.controller';

/** Mounted at /medical-records */
const router = Router();
router.use(authenticate);
router.post(
  '/',
  authorize('DOCTOR'),
  validate({ body: createClinicalRecordSchema }),
  clinicalRecordsController.createClinicalRecord,
);
router.get('/:id', authorize('ADMIN', 'DOCTOR'), clinicalRecordsController.getClinicalRecord);

/**
 * Mounted at /patients BEFORE the main patients router, so the timeline
 * path is handled here and everything else falls through.
 */
export const timelineRouter = Router();
timelineRouter.get('/:id/timeline', authenticate, authorize('ADMIN', 'DOCTOR'), clinicalRecordsController.getPatientTimeline);

export default router;
