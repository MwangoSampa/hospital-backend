import { Request, Response, NextFunction } from 'express';
import * as clinicalRecordsService from './clinicalRecords.service';
import { db } from '../../db/client';
import { doctorProfiles } from '../../db/schema';
import { eq } from 'drizzle-orm';
import { AppError } from '../../utils/AppError';

export const createClinicalRecord = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const doctors = await db.select().from(doctorProfiles).where(eq(doctorProfiles.userId, userId)).limit(1);
    if (!doctors.length) {
      throw new AppError('Only doctors can create clinical records', 403);
    }
    const result = await clinicalRecordsService.createClinicalRecord(doctors[0].id, req.body);
    res.status(201).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};

export const getPatientRecords = async (req: Request, res: Response, next: NextFunction) => {
  try {
    // If patient, can only view own records.
    if (req.user!.role === 'PATIENT') {
      // Logic to verify patientId matches would go here...
    }
    const result = await clinicalRecordsService.getPatientRecords(req.params.patientId as string);
    res.status(200).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};

export const getRecordById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await clinicalRecordsService.getRecordById(req.params.id as string);
    res.status(200).json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
};
