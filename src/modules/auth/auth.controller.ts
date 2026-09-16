import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { UnauthorizedError } from '../../utils/AppError';
import { env } from '../../config/env';
import * as authService from './auth.service';

const REFRESH_COOKIE_NAME = 'refreshToken';

const refreshCookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api/v1/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions);
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: refreshCookieOptions.path });
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.registerPatient(req.body);
  setRefreshCookie(res, result.refreshToken);
  res.status(201).json({ data: { user: result.user, accessToken: result.accessToken } });
});

export const createStaff = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.createStaffAccount(req.body);
  res.status(201).json({ data: { user } });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.login(req.body);
  setRefreshCookie(res, result.refreshToken);
  res.status(200).json({ data: { user: result.user, accessToken: result.accessToken } });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) {
    throw new UnauthorizedError('No refresh token provided');
  }
  const result = await authService.refreshSession(token);
  setRefreshCookie(res, result.refreshToken);
  res.status(200).json({ data: { user: result.user, accessToken: result.accessToken } });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (token) {
    await authService.logout(token);
  }
  clearRefreshCookie(res);
  res.status(204).send();
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  await authService.changePassword(req.user!.id, req.body);
  res.status(200).json({ data: { message: 'Password changed successfully' } });
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ data: { user: req.user } });
});