import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as analyticsService from './analytics.service';

export const getDashboardStats = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await analyticsService.getDashboardStats();
  res.status(200).json({ data: stats });
});
