import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as reportsService from './reports.service';

export const appointmentsSummary = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as unknown as { from?: string; to?: string };
  const result = await reportsService.appointmentsSummary({ from, to });
  res.status(200).json({ data: result });
});

export const revenueSummary = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as unknown as { from?: string; to?: string };
  const result = await reportsService.revenueSummary({ from, to });
  res.status(200).json({ data: result });
});

export const pharmacyStockSummary = asyncHandler(async (_req: Request, res: Response) => {
  const result = await reportsService.pharmacyStockSummary();
  res.status(200).json({ data: result });
});

export const labTurnaroundSummary = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as unknown as { from?: string; to?: string };
  const result = await reportsService.labTurnaroundSummary({ from, to });
  res.status(200).json({ data: result });
});

export const patientRegistrationsSummary = asyncHandler(async (req: Request, res: Response) => {
  const { from, to, groupBy } = req.query as unknown as { from?: string; to?: string; groupBy: 'day' | 'month' };
  const result = await reportsService.patientRegistrationsSummary({ from, to, groupBy });
  res.status(200).json({ data: result });
});