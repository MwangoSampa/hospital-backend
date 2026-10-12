import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as usersService from './users.service';

export const listUsers = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search, role } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    role?: 'PATIENT' | 'DOCTOR' | 'ADMIN' | 'RECEPTIONIST' | 'PHARMACIST' | 'LAB_TECHNICIAN' | 'NURSE';
  };
  const result = await usersService.listUsers(req.user!, { page, limit }, { search, role });
  res.status(200).json(result);
});

export const getUser = asyncHandler(async (req: Request, res: Response) => {
  const user = await usersService.getUserById(idParam(req), req.user!);
  res.status(200).json({ data: user });
});

export const updateUser = asyncHandler(async (req: Request, res: Response) => {
  const user = await usersService.updateUser(idParam(req), req.user!, req.body);
  res.status(200).json({ data: user });
});