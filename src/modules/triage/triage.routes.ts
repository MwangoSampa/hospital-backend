import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createTriageSchema } from './triage.schema';
import * as triageController from './triage.controller';

const router = Router();

router.use(authenticate);

// The nurse (or reception/doctor/admin) records vital signs on arrival; the system
// assigns a queue priority. Adding to the queue is a separate step (/queue).
router.post(
  '/assessments',
  authorize('ADMIN', 'NURSE', 'RECEPTIONIST', 'DOCTOR'),
  validate({ body: createTriageSchema }),
  triageController.createAssessment,
);
router.get('/assessments/:id', authorize('ADMIN', 'NURSE', 'RECEPTIONIST', 'DOCTOR'), triageController.getAssessment);

export default router;
