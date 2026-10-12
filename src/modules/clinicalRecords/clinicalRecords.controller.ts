import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as clinicalRecordsService from './clinicalRecords.service';

export const createClinicalRecord = asyncHandler(async (req: Request, res: Response) => {
  const record = await clinicalRecordsService.createClinicalRecord(req.user!, req.body);
  res.status(201).json({ data: record });
});

export const getClinicalRecord = asyncHandler(async (req: Request, res: Response) => {
  const record = await clinicalRecordsService.getClinicalRecord(req.user!, idParam(req));
  res.status(200).json({ data: record });
});

export const getMyTimeline = asyncHandler(async (req: Request, res: Response) => {
  const entries = await clinicalRecordsService.getPatientTimeline(req.user!);
  res.status(200).json({ data: entries });
});

export const getPatientTimeline = asyncHandler(async (req: Request, res: Response) => {
  const entries = await clinicalRecordsService.getPatientTimeline(req.user!, idParam(req), req.ip);
  res.status(200).json({ data: entries });
});
