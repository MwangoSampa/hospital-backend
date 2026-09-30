import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createTriageSchema, updateQueueStatusSchema } from './triage.schema';
import * as triageController from './triage.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: createTriageSchema }),
  triageController.createTriage,
);

router.get(
  '/queue',
  authorize('ADMIN', 'RECEPTIONIST', 'DOCTOR'),
  triageController.getQueue,
);

router.patch(
  '/queue/:id/status',
  authorize('ADMIN', 'RECEPTIONIST', 'DOCTOR'),
  validate({ body: updateQueueStatusSchema }),
  triageController.updateQueueStatus,
);

export default router;
