import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  registerPatientSchema,
  createStaffSchema,
  loginSchema,
  changePasswordSchema,
} from './auth.schema';
import * as authController from './auth.controller';

const router = Router();

router.post('/register', validate({ body: registerPatientSchema }), authController.register);
router.post('/login', validate({ body: loginSchema }), authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

router.post(
  '/staff',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createStaffSchema }),
  authController.createStaff,
);

router.get('/me', authenticate, authController.me);

router.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);

export default router;