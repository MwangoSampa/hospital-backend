import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as queueService from './queue.service';

export const listQueue = asyncHandler(async (req: Request, res: Response) => {
  const { includeFinished } = req.query as unknown as { includeFinished: boolean };
  const entries = await queueService.listQueue({ includeFinished });
  res.status(200).json({ data: entries });
});

export const addToQueue = asyncHandler(async (req: Request, res: Response) => {
  const entry = await queueService.addToQueue(req.user!, req.body);
  res.status(201).json({ data: entry });
});

export const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  const entry = await queueService.updateQueueStatus(req.user!, idParam(req), req.body.status);
  res.status(200).json({ data: entry });
});

export const getMyQueueStatus = asyncHandler(async (req: Request, res: Response) => {
  const status = await queueService.getMyQueueStatus(req.user!);
  res.status(200).json({ data: status });
});
