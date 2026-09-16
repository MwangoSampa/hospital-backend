import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { listDoctorsQuerySchema, updateDoctorSchema, setAvailabilitySchema } from './doctors.schema';
import * as doctorsController from './doctors.controller';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: listDoctorsQuerySchema }), doctorsController.listDoctors);
router.get('/:id', doctorsController.getDoctor);
router.patch('/:id', validate({ body: updateDoctorSchema }), doctorsController.updateDoctor);
router.get('/:id/availability', doctorsController.getAvailability);
router.put(
  '/:id/availability',
  validate({ body: setAvailabilitySchema }),
  doctorsController.setAvailability,
);

export default router;