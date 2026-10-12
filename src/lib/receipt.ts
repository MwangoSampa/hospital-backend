// src/lib/receipt.ts
//
// Builds a one-page PDF receipt for a single payment against an invoice,
// with a QR code staff/patients can scan to verify it. Used by
// GET /billing/:invoiceId/payments/:paymentId/receipt (see
// billing.service.ts / billing.controller.ts).
//
// The QR code encodes a verification URL when APP_BASE_URL is configured
// (once this backend is actually deployed somewhere reachable), and falls
// back to a compact pipe-delimited string of the receipt's own details
// when it isn't - still scannable and still proves the receipt wasn't
// hand-edited-in-a-text-editor levels of tampering, just not clickable.

import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../config/env';

export interface ReceiptInvoiceItem {
  description: string;
  quantity: number;
  unitPrice: string | number;
  amount: string | number;
}

export interface ReceiptData {
  receiptNumber: string; // the payment's own id, used as the receipt number
  invoiceId: string;
  paidAt: Date;
  amount: string | number;
  method: string; // CASH | CARD | MOBILE_MONEY | INSURANCE
  reference: string | null;
  patientName: string;
  patientPhone?: string | null;
  receivedByName: string;
  invoiceTotal: string | number;
  invoiceAmountPaid: string | number;
  invoiceStatus: string;
  items: ReceiptInvoiceItem[];
}

const HOSPITAL_NAME = 'Smart Mobile Hospital';
const CURRENCY = env.PAYMENT_CURRENCY_CODE;

function money(value: string | number): string {
  return `${CURRENCY} ${Number(value).toFixed(2)}`;
}

function buildVerificationPayload(data: ReceiptData): string {
  if (env.APP_BASE_URL) {
    return `${env.APP_BASE_URL.replace(/\/$/, '')}/receipts/verify/${data.receiptNumber}`;
  }
  // No public URL yet - encode the essentials directly so the QR code is
  // still meaningful (e.g. scanned into a notes app) even in sandbox/local
  // testing, before this backend has a real deployed address.
  return [
    'RECEIPT',
    data.receiptNumber,
    data.invoiceId,
    money(data.amount),
    data.paidAt.toISOString(),
  ].join('|');
}

/**
 * Renders the receipt as a PDF and resolves with the full file as a
 * Buffer. Kept as a pure function (no DB/network access) so it's easy to
 * unit test later - all the data it needs is passed in already assembled.
 */
export async function generateReceiptPdf(data: ReceiptData): Promise<Buffer> {
  const qrDataUrl = await QRCode.toDataURL(buildVerificationPayload(data), {
    margin: 1,
    width: 160,
  });
  const qrImage = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A5', margin: 36 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.font('Helvetica-Bold').fontSize(16).text(HOSPITAL_NAME, { align: 'center' });
      doc.font('Helvetica').fontSize(9).fillColor('#555555').text('Payment Receipt', { align: 'center' });
      doc.moveDown(1);
      doc.fillColor('#000000');

      doc.fontSize(9);
      doc.text(`Receipt No: ${data.receiptNumber}`);
      doc.text(`Invoice No: ${data.invoiceId}`);
      doc.text(`Date Paid: ${data.paidAt.toLocaleString('en-GB', { timeZone: 'Africa/Lusaka' })}`);
      doc.text(`Patient: ${data.patientName}`);
      if (data.patientPhone) {
        doc.text(`Phone: ${data.patientPhone}`);
      }
      doc.text(`Received By: ${data.receivedByName}`);
      doc.moveDown(0.75);

      // Invoice line items table (simple, monospaced-alignment via fixed columns).
      doc.font('Helvetica-Bold').text('Items', { underline: true });
      doc.font('Helvetica');
      const colX = { desc: doc.page.margins.left, qty: 260, unit: 300, amount: 360 };
      doc.fontSize(8);
      for (const item of data.items) {
        const y = doc.y;
        doc.text(item.description, colX.desc, y, { width: 220 });
        doc.text(String(item.quantity), colX.qty, y, { width: 30, align: 'right' });
        doc.text(money(item.unitPrice), colX.unit, y, { width: 60, align: 'right' });
        doc.text(money(item.amount), colX.amount, y, { width: 70, align: 'right' });
        doc.moveDown(0.3);
      }
      doc.moveDown(0.5);
      doc.fontSize(9);

      // Payment + invoice summary.
      doc.font('Helvetica-Bold').text(`This Payment: ${money(data.amount)}`, { align: 'right' });
      doc.font('Helvetica').fontSize(8).fillColor('#444444');
      doc.text(`Method: ${data.method}${data.reference ? ` (Ref: ${data.reference})` : ''}`, {
        align: 'right',
      });
      doc.text(
        `Invoice Total: ${money(data.invoiceTotal)}  •  Paid to Date: ${money(data.invoiceAmountPaid)}  •  Status: ${data.invoiceStatus}`,
        { align: 'right' },
      );
      doc.fillColor('#000000');
      doc.moveDown(1.5);

      // QR code, bottom-left, with a small caption.
      const qrY = doc.y;
      doc.image(qrImage, doc.page.margins.left, qrY, { width: 80, height: 80 });
      doc
        .fontSize(7)
        .fillColor('#666666')
        .text('Scan to verify this receipt', doc.page.margins.left, qrY + 82, { width: 100 });

      doc
        .fontSize(7)
        .fillColor('#999999')
        .text('Generated automatically - keep this as proof of payment.', doc.page.margins.left, qrY + 100, {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
        });

      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
