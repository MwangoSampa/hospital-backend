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

export const respondToPaymentRequest = asyncHandler(async (req: Request, res: Response) => {
  const paymentRequest = await paymentRequestsService.respondToPaymentRequest(idParam(req), req.user!, req.body);
  res.status(200).json({ data: paymentRequest });
});