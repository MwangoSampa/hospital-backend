import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as auditLogsService from './auditLogs.service';
import type { ListAuditLogsQuery } from './auditLogs.schema';

export const listAuditLogs = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, ...filters } = req.query as unknown as ListAuditLogsQuery;
  const result = await auditLogsService.listAuditLogs(req.user!, { page, limit }, filters);
  res.status(200).json(result);
});
