import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as doctorsService from './doctors.service';

export const listDoctors = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search, specialty } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    specialty?: string;
  };
  const result = await doctorsService.listDoctors({ page, limit }, { search, specialty });
  res.status(200).json(result);
});

export const getDoctor = asyncHandler(async (req: Request, res: Response) => {
  const doctor = await doctorsService.getDoctorById(idParam(req));
  res.status(200).json({ data: doctor });
});

export const updateDoctor = asyncHandler(async (req: Request, res: Response) => {
  const doctor = await doctorsService.updateDoctor(idParam(req), req.user!, req.body);
  res.status(200).json({ data: doctor });
});

export const getAvailability = asyncHandler(async (req: Request, res: Response) => {
  const availability = await doctorsService.getAvailability(idParam(req));
  res.status(200).json({ data: availability });
});

export const setAvailability = asyncHandler(async (req: Request, res: Response) => {
  const availability = await doctorsService.setAvailability(idParam(req), req.user!, req.body);
  res.status(200).json({ data: availability });
});