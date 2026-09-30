import { Request, Response, NextFunction } from 'express';
import * as triageService from './triage.service';

export const createTriage = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await triageService.createTriageRecord(req.body);
    res.status(201).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};

export const getQueue = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await triageService.getQueue();
    res.status(200).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};

export const updateQueueStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await triageService.updateQueueStatus(req.params.id as string, req.body.status);
    res.status(200).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};
