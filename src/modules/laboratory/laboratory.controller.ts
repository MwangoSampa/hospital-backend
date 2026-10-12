import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as laboratoryService from './laboratory.service';

// --- Lab test catalog ---

export const createLabTest = asyncHandler(async (req: Request, res: Response) => {
  const labTest = await laboratoryService.createLabTest(req.user!, req.body);
  res.status(201).json({ data: labTest });
});

export const listLabTests = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
  };
  const result = await laboratoryService.listLabTests({ page, limit }, { search });
  res.status(200).json(result);
});

export const getLabTest = asyncHandler(async (req: Request, res: Response) => {
  const labTest = await laboratoryService.getLabTestById(idParam(req));
  res.status(200).json({ data: labTest });
});

export const updateLabTest = asyncHandler(async (req: Request, res: Response) => {
  const labTest = await laboratoryService.updateLabTest(req.user!, idParam(req), req.body);
  res.status(200).json({ data: labTest });
});

// --- Lab orders ---

export const createLabOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await laboratoryService.createLabOrder(req.user!, req.body);
  res.status(201).json({ data: order });
});

export const listLabOrders = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, status, patientId } = req.query as unknown as {
    page: number;
    limit: number;
    status?: 'REQUESTED' | 'SAMPLE_COLLECTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
    patientId?: string;
  };
  const result = await laboratoryService.listLabOrders(req.user!, { page, limit }, { status, patientId });
  res.status(200).json(result);
});

export const getLabOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await laboratoryService.getLabOrder(idParam(req), req.user!);
  res.status(200).json({ data: order });
});

export const recordResult = asyncHandler(async (req: Request, res: Response) => {
  const order = await laboratoryService.recordResult(idParam(req), req.user!, req.body);
  res.status(200).json({ data: order });
});

export const updateLabOrderStatus = asyncHandler(async (req: Request, res: Response) => {
  const order = await laboratoryService.updateLabOrderStatus(idParam(req), req.user!, req.body);
  res.status(200).json({ data: order });
});

export const cancelLabOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await laboratoryService.cancelLabOrder(idParam(req), req.user!);
  res.status(200).json({ data: order });
});