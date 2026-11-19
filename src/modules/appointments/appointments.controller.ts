import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as appointmentsService from './appointments.service';

export const bookAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.bookAppointment(req.user!, req.body);
  res.status(201).json({ data: appointment });
});

export const listAppointments = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, status, doctorId, patientId, from, to } = req.query as unknown as {
    page: number;
    limit: number;
    status?: 'SCHEDULED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
    doctorId?: string;
    patientId?: string;
    from?: string;
    to?: string;
  };
  const result = await appointmentsService.listAppointments(
    req.user!,
    { page, limit },
    { status, doctorId, patientId, from, to },
  );
  res.status(200).json(result);
});

export const getAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.getAppointment(idParam(req), req.user!);
  res.status(200).json({ data: appointment });
});

export const cancelAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.cancelAppointment(idParam(req), req.user!, req.body);
  res.status(200).json({ data: appointment });
});

export const rescheduleAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.rescheduleAppointment(idParam(req), req.user!, req.body);
  res.status(200).json({ data: appointment });
});

export const confirmAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.confirmAppointment(idParam(req), req.user!);
  res.status(200).json({ data: appointment });
});

export const completeAppointment = asyncHandler(async (req: Request, res: Response) => {
  const appointment = await appointmentsService.completeAppointment(idParam(req), req.user!);
  res.status(200).json({ data: appointment });
});