import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createMedicationSchema,
  updateMedicationSchema,
  adjustStockSchema,
  listMedicationsQuerySchema,
  createPrescriptionSchema,
  listPrescriptionsQuerySchema,
  updatePrescriptionStatusSchema,
  dispensePrescriptionSchema,
} from './pharmacy.schema';
import * as pharmacyController from './pharmacy.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/medications',
  authorize('ADMIN', 'PHARMACIST'),
  validate({ body: createMedicationSchema }),
  pharmacyController.createMedication,
);
router.get('/medications', validate({ query: listMedicationsQuerySchema }), pharmacyController.listMedications);
router.get('/medications/:id', pharmacyController.getMedication);
router.patch(
  '/medications/:id',
  authorize('ADMIN', 'PHARMACIST'),
  validate({ body: updateMedicationSchema }),
  pharmacyController.updateMedication,
);
router.patch(
  '/medications/:id/stock',
  authorize('ADMIN', 'PHARMACIST'),
  validate({ body: adjustStockSchema }),
  pharmacyController.adjustStock,
);

router.post(
  '/prescriptions',
  authorize('DOCTOR'),
  validate({ body: createPrescriptionSchema }),
  pharmacyController.createPrescription,
);
router.get('/prescriptions', validate({ query: listPrescriptionsQuerySchema }), pharmacyController.listPrescriptions);
router.get('/prescriptions/:id', pharmacyController.getPrescription);
router.patch(
  '/prescriptions/:id/dispense',
  authorize('ADMIN', 'PHARMACIST'),
  validate({ body: dispensePrescriptionSchema }),
  pharmacyController.dispensePrescription,
);
router.patch(
  '/prescriptions/:id/status',
  authorize('ADMIN', 'PHARMACIST'),
  validate({ body: updatePrescriptionStatusSchema }),
  pharmacyController.updatePrescriptionStatus,
);
router.patch('/prescriptions/:id/cancel', pharmacyController.cancelPrescription);

export default router;