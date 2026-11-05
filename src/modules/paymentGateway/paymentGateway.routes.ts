import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { createChargeSchema, respondSchema } from './paymentGateway.schema';
import * as gateway from './paymentGateway.service';

// Smart Pay (simulated gateway). Staff routes need a login; the
// /phone routes are what the patient's phone uses, identified only by
// its phone number, like a real mobile money handset.
const router = Router();

router.post(
  '/charges',
  authenticate,
  authorize('ADMIN', 'RECEPTIONIST'),
  validate({ body: createChargeSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json({ data: await gateway.createCharge(req.user!, req.body) });
  }),
);

router.get(
  '/charges/:id',
  authenticate,
  authorize('ADMIN', 'RECEPTIONIST'),
  asyncHandler(async (req, res) => {
    res.status(200).json({ data: gateway.getCharge(String(req.params.id)) });
  }),
);

router.get(
  '/phone/:phone/prompts',
  asyncHandler(async (req, res) => {
    res.status(200).json({ data: gateway.listPromptsForPhone(String(req.params.phone)) });
  }),
);

router.post(
  '/phone/prompts/:id/respond',
  validate({ body: respondSchema }),
  asyncHandler(async (req, res) => {
    res.status(200).json({ data: await gateway.respondToPrompt(String(req.params.id), req.body) });
  }),
);

export default router;
