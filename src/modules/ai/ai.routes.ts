import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as aiController from './ai.controller';
import { doctorAssistSchema, laboratoryInterpretSchema } from './ai.schema';

const router = Router();

router.use(authenticate);

router.post(
  '/doctor/assist',
  authorize('ADMIN', 'DOCTOR'),
  validate({ body: doctorAssistSchema }),
  aiController.doctorAssist,
);
router.post(
  '/laboratory/interpret',
  authorize('ADMIN', 'DOCTOR', 'LAB_TECHNICIAN'),
  validate({ body: laboratoryInterpretSchema }),
  aiController.interpretLaboratoryResults,
);

export default router;
