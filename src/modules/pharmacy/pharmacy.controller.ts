import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as pharmacyService from './pharmacy.service';

// --- Medications ---

export const createMedication = asyncHandler(async (req: Request, res: Response) => {
  const medication = await pharmacyService.createMedication(req.user!, req.body);
  res.status(201).json({ data: medication });
});

export const listMedications = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, search, lowStockOnly } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    // Always defined after the schema's transform runs (defaults to false).
    lowStockOnly: boolean;
  };
  const result = await pharmacyService.listMedications({ page, limit }, { search, lowStockOnly });
  res.status(200).json(result);
});

export const getMedication = asyncHandler(async (req: Request, res: Response) => {
  const medication = await pharmacyService.getMedicationById(idParam(req));
  res.status(200).json({ data: medication });
});

export const updateMedication = asyncHandler(async (req: Request, res: Response) => {
  const medication = await pharmacyService.updateMedication(req.user!, idParam(req), req.body);
  res.status(200).json({ data: medication });
});

export const adjustStock = asyncHandler(async (req: Request, res: Response) => {
  const medication = await pharmacyService.adjustStock(req.user!, idParam(req), req.body);
  res.status(200).json({ data: medication });
});

// --- Prescriptions ---

export const createPrescription = asyncHandler(async (req: Request, res: Response) => {
  const prescription = await pharmacyService.createPrescription(req.user!, req.body);
  res.status(201).json({ data: prescription });
});

export const listPrescriptions = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, status, patientId } = req.query as unknown as {
    page: number;
    limit: number;
    status?: 'PENDING' | 'PROCESSING' | 'DISPENSED' | 'PARTIALLY_DISPENSED' | 'UNAVAILABLE' | 'CANCELLED';
    patientId?: string;
  };
  const result = await pharmacyService.listPrescriptions(req.user!, { page, limit }, { status, patientId });
  res.status(200).json(result);
});

export const getPrescription = asyncHandler(async (req: Request, res: Response) => {
  const prescription = await pharmacyService.getPrescription(idParam(req), req.user!);
  res.status(200).json({ data: prescription });
});

export const dispensePrescription = asyncHandler(async (req: Request, res: Response) => {
  const prescription = await pharmacyService.dispensePrescription(idParam(req), req.user!, req.body ?? {});
  res.status(200).json({ data: prescription });
});

export const updatePrescriptionStatus = asyncHandler(async (req: Request, res: Response) => {
  const prescription = await pharmacyService.updatePrescriptionStatus(idParam(req), req.user!, req.body);
  res.status(200).json({ data: prescription });
});

export const cancelPrescription = asyncHandler(async (req: Request, res: Response) => {
  const prescription = await pharmacyService.cancelPrescription(idParam(req), req.user!);
  res.status(200).json({ data: prescription });
});