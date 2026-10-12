import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addToQueueSchema, listQueueQuerySchema, updateQueueStatusSchema } from './queue.schema';
import * as queueController from './queue.controller';

const router = Router();

router.use(authenticate);

router.get('/me', authorize('PATIENT'), queueController.getMyQueueStatus);
router.get(
  '/',
  authorize('ADMIN', 'NURSE', 'RECEPTIONIST', 'DOCTOR'),
  validate({ query: listQueueQuerySchema }),
  queueController.listQueue,
);
router.post(
  '/',
  authorize('ADMIN', 'NURSE', 'RECEPTIONIST', 'DOCTOR'),
  validate({ body: addToQueueSchema }),
  queueController.addToQueue,
);
// Role-by-role rules for each step live in queue.service.ts (TRANSITIONS).
router.patch(
  '/:id/status',
  authorize('ADMIN', 'NURSE', 'RECEPTIONIST', 'DOCTOR'),
  validate({ body: updateQueueStatusSchema }),
  queueController.updateStatus,
);

export default router;
