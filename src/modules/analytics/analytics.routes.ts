import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import * as analyticsController from './analytics.controller';

const router = Router();

router.use(authenticate);

router.get(
  '/dashboard',
  authorize('ADMIN'),
  analyticsController.getDashboardStats,
);

export default router;
