import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { idParam } from '../../utils/httpParams';
import * as billingService from './billing.service';

export const createInvoice = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await billingService.createInvoice(req.user!, req.body);
  res.status(201).json({ data: invoice });
});

export const listInvoices = asyncHandler(async (req: Request, res: Response) => {
  const { page, limit, status, patientId } = req.query as unknown as {
    page: number;
    limit: number;
    status?: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';
    patientId?: string;
  };
  const result = await billingService.listInvoices(req.user!, { page, limit }, { status, patientId });
  res.status(200).json(result);
});

export const getInvoice = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await billingService.getInvoice(idParam(req), req.user!);
  res.status(200).json({ data: invoice });
});

export const recordPayment = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await billingService.recordPayment(idParam(req), req.user!, req.body);
  res.status(200).json({ data: invoice });
});

export const cancelInvoice = asyncHandler(async (req: Request, res: Response) => {
  const invoice = await billingService.cancelInvoice(idParam(req), req.user!);
  res.status(200).json({ data: invoice });
});

export const downloadReceipt = asyncHandler(async (req: Request, res: Response) => {
  const invoiceId = idParam(req, 'id');
  const paymentId = idParam(req, 'paymentId');
  const { pdf, fileName } = await billingService.generatePaymentReceipt(invoiceId, paymentId, req.user!);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  res.status(200).send(pdf);
});