import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { createClinicalRecordSchema } from './clinicalRecords.schema';
import * as clinicalRecordsController from './clinicalRecords.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  authorize('DOCTOR'),
  validate({ body: createClinicalRecordSchema }),
  clinicalRecordsController.createClinicalRecord,
);

router.get(
  '/patient/:patientId',
  authorize('ADMIN', 'DOCTOR', 'PATIENT'),
  clinicalRecordsController.getPatientRecords,
);

router.get(
  '/:id',
  authorize('ADMIN', 'DOCTOR', 'PATIENT'),
  clinicalRecordsController.getRecordById,
);

export default router;
