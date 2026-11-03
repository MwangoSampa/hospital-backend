import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as patientsService from './patients.service';

export const listPatients = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
  };
  const result = await patientsService.listPatients(req.user!, { page, limit }, { search });
  res.status(200).json(result);
});

export const getPatient = asyncHandler(async (req: Request, res: Response) => {
  const patient = await patientsService.getPatientById(idParam(req), req.user!, req.ip);
  res.status(200).json({ data: patient });
});

export const createPatient = asyncHandler(async (req: Request, res: Response) => {
  const patient = await patientsService.createPatient(req.user!, req.body, req.ip);
  res.status(201).json({ data: patient });
});

export const updatePatient = asyncHandler(async (req: Request, res: Response) => {
  const patient = await patientsService.updatePatient(idParam(req), req.user!, req.body, req.ip);
  res.status(200).json({ data: patient });
});

export const downloadHealthCard = asyncHandler(async (req: Request, res: Response) => {
  const { pdf, fileName } = await patientsService.generateHealthCard(idParam(req), req.user!);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  res.status(200).send(pdf);
});