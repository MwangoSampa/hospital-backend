import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  createLabTestSchema,
  updateLabTestSchema,
  listLabTestsQuerySchema,
  createLabOrderSchema,
  recordResultSchema,
  updateLabStatusSchema,
  listLabOrdersQuerySchema,
} from './laboratory.schema';
import * as laboratoryController from './laboratory.controller';

const router = Router();

router.use(authenticate);

router.post(
  '/tests',
  authorize('ADMIN', 'LAB_TECHNICIAN'),
  validate({ body: createLabTestSchema }),
  laboratoryController.createLabTest,
);
router.get('/tests', validate({ query: listLabTestsQuerySchema }), laboratoryController.listLabTests);
router.get('/tests/:id', laboratoryController.getLabTest);
router.patch(
  '/tests/:id',
  authorize('ADMIN', 'LAB_TECHNICIAN'),
  validate({ body: updateLabTestSchema }),
  laboratoryController.updateLabTest,
);

router.post(
  '/orders',
  authorize('DOCTOR'),
  validate({ body: createLabOrderSchema }),
  laboratoryController.createLabOrder,
);
router.get('/orders', validate({ query: listLabOrdersQuerySchema }), laboratoryController.listLabOrders);
router.get('/orders/:id', laboratoryController.getLabOrder);
router.patch(
  '/orders/:id/result',
  authorize('ADMIN', 'LAB_TECHNICIAN'),
  validate({ body: recordResultSchema }),
  laboratoryController.recordResult,
);
router.patch(
  '/orders/:id/status',
  authorize('ADMIN', 'LAB_TECHNICIAN'),
  validate({ body: updateLabStatusSchema }),
  laboratoryController.updateLabOrderStatus,
);
router.patch('/orders/:id/cancel', laboratoryController.cancelLabOrder);

export default router;