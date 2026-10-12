import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { listPatientsQuerySchema, updatePatientSchema } from './patients.schema';
import * as patientsController from './patients.controller';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  authorize('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'PHARMACIST', 'LAB_TECHNICIAN'),
  validate({ query: listPatientsQuerySchema }),
  patientsController.listPatients,
);
router.get('/me', patientsController.getMyProfile);
router.get('/:id', patientsController.getPatient);
router.get('/:id/health-card', patientsController.downloadHealthCard);
router.patch('/:id', validate({ body: updatePatientSchema }), patientsController.updatePatient);

export default router;