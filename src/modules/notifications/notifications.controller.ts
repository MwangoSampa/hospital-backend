import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as notificationsService from './notifications.service';

export const listNotifications = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, unreadOnly } = req.query as unknown as {
    page: number;
    limit: number;
    unreadOnly: boolean;
  };
  const result = await notificationsService.listNotifications(req.user!, { page, limit }, { unreadOnly });
  res.status(200).json(result);
});

export const markAsRead = asyncHandler(async (req: Request, res: Response) => {
  const notification = await notificationsService.markAsRead(idParam(req), req.user!);
  res.status(200).json({ data: notification });
});