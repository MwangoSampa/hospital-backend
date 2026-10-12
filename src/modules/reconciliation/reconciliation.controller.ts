import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as reconciliationService from './reconciliation.service';

export const getSummary = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as { from?: string; to?: string };
  const summary = await reconciliationService.getReconciliationSummary({ from, to });
  res.status(200).json({ data: summary });
});

export const listPayments = asyncHandler(async (req: Request, res: Response) => {
  const { from, to, page, limit, method } = req.query as unknown as {
    from?: string;
    to?: string;
    page: number;
    limit: number;
    method?: 'CASH' | 'CARD' | 'MOBILE_MONEY' | 'INSURANCE';
  };
  const result = await reconciliationService.listPayments({ from, to, page, limit, method });
  res.status(200).json(result);
});

export const listPaymentRequests = asyncHandler(async (req: Request, res: Response) => {
  const { from, to, page, limit, status } = req.query as unknown as {
    from?: string;
    to?: string;
    page: number;
    limit: number;
    status?: 'PENDING' | 'SUCCESS' | 'FAILED';
  };
  const result = await reconciliationService.listPaymentRequests({ from, to, page, limit, status });
  res.status(200).json(result);
});
