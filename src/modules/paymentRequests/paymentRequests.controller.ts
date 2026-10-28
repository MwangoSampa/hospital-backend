import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as paymentRequestsService from './paymentRequests.service';

export const createPaymentRequest = asyncHandler(async (req: Request, res: Response) => {
  const paymentRequest = await paymentRequestsService.createPaymentRequest(req.user!, req.body);
  res.status(201).json({ data: paymentRequest });
});

export const getPaymentRequest = asyncHandler(async (req: Request, res: Response) => {
  const paymentRequest = await paymentRequestsService.getPaymentRequest(idParam(req), req.user!);
  res.status(200).json({ data: paymentRequest });
});

export const listPendingForMe = asyncHandler(async (req: Request, res: Response) => {
  const pending = await paymentRequestsService.listPendingForPatient(req.user!);
  res.status(200).json({ data: pending });
});

export const confirmPayment = asyncHandler(async (req: Request, res: Response) => {
  const paymentRequest = await paymentRequestsService.confirmSimulatedPayment(idParam(req), req.user!, req.body);
  res.status(200).json({ data: paymentRequest });
});

export const simulateCallback = asyncHandler(async (req: Request, res: Response) => {
  const paymentRequest = await paymentRequestsService.simulateCallback(idParam(req), req.user!, req.body);
  res.status(200).json({ data: paymentRequest });
});

// Public webhook - Africa's Talking calls this directly (no logged-in
// user, no Authorization header). Always responds 200 regardless of
// what's inside, so AT never retries a callback it can't ever resolve
// differently; any real problem is logged instead (see the service).
export const paymentCallback = asyncHandler(async (req: Request, res: Response) => {
  await paymentRequestsService.handlePaymentCallback(req.body);
  res.status(200).json({ received: true });
});
