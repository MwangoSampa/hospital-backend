import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  bookAppointmentSchema,
  listAppointmentsQuerySchema,
  cancelAppointmentSchema,
  rescheduleAppointmentSchema,
} from './appointments.schema';
import * as appointmentsController from './appointments.controller';

const router = Router();

router.use(authenticate);

router.post('/', validate({ body: bookAppointmentSchema }), appointmentsController.bookAppointment);
router.get('/', validate({ query: listAppointmentsQuerySchema }), appointmentsController.listAppointments);
router.get('/:id', appointmentsController.getAppointment);
router.patch(
  '/:id/cancel',
  validate({ body: cancelAppointmentSchema }),
  appointmentsController.cancelAppointment,
);
router.patch(
  '/:id/reschedule',
  validate({ body: rescheduleAppointmentSchema }),
  appointmentsController.rescheduleAppointment,
);
router.patch('/:id/confirm', appointmentsController.confirmAppointment);
router.patch('/:id/complete', appointmentsController.completeAppointment);

export default router;