import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as triageService from './triage.service';

export const createAssessment = asyncHandler(async (req: Request, res: Response) => {
  const assessment = await triageService.createTriageAssessment(req.user!, req.body);
  res.status(201).json({ data: assessment });
});

export const getAssessment = asyncHandler(async (req: Request, res: Response) => {
  const assessment = await triageService.getTriageAssessment(idParam(req));
  res.status(200).json({ data: assessment });
});
