import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createPatientSchema, listPatientsQuerySchema, updatePatientSchema } from './patients.schema';
import * as patientsController from './patients.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: createPatientSchema }),
  patientsController.createPatient,
);
router.get(
  '/',
  authorize('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN'),
  validate({ query: listPatientsQuerySchema }),
  patientsController.listPatients,
);
router.get('/:id', patientsController.getPatient);
router.get('/:id/health-card', patientsController.downloadHealthCard);
router.patch('/:id', validate({ body: updatePatientSchema }), patientsController.updatePatient);

export default router;