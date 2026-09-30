import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as aiService from './ai.service';

export const doctorAssist = asyncHandler(async (req: Request, res: Response) => {
  const result = await aiService.getDoctorAssistance(req.body);
  res.status(200).json({ data: result });
});

export const interpretLaboratoryResults = asyncHandler(async (req: Request, res: Response) => {
  const result = await aiService.interpretLaboratoryResults(req.body);
  res.status(200).json({ data: result });
});
