// src/lib/healthCard.ts
//
// Renders a wallet-card-sized PDF "QR health card" for a patient: their
// basic identity/emergency info plus a QR code encoding their patient
// ID. The idea is a receptionist/nurse can scan the card (once camera
// scanning is wired up client-side, or with any generic QR scanner app)
// to jump straight to that patient's record instead of searching by
// name - handy for repeat visits, and especially for anyone who can't
// easily state their own details (small children, unconscious patients
// arriving by ambulance, etc).
//
// Mirrors receipt.ts's structure/conventions closely on purpose - same
// QR fallback logic, same "no APP_BASE_URL configured yet" handling.

import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../config/env';

export interface HealthCardData {
  patientId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string; // already decrypted plaintext by the caller
  gender: string;
  bloodGroup: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
}

const HOSPITAL_NAME = 'Smart Mobile Hospital';

function buildVerificationPayload(data: HealthCardData): string {
  if (env.APP_BASE_URL) {
    return `${env.APP_BASE_URL.replace(/\/$/, '')}/patients/verify/${data.patientId}`;
  }
  return ['PATIENT', data.patientId, `${data.firstName} ${data.lastName}`, data.dateOfBirth].join('|');
}

/**
 * Renders the card as a PDF (credit-card-ish proportions, landscape) and
 * resolves with the full file as a Buffer.
 */
export async function generateHealthCardPdf(data: HealthCardData): Promise<Buffer> {
  const qrDataUrl = await QRCode.toDataURL(buildVerificationPayload(data), { margin: 1, width: 200 });
  const qrImage = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  return new Promise((resolve, reject) => {
    try {
      // Roughly credit-card proportions (85.6mm x 54mm), scaled up a bit
      // for legibility when printed, in points (72pt = 1in).
      const doc = new PDFDocument({ size: [280, 176], margin: 14 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Left column: hospital name + patient details.
      doc.font('Helvetica-Bold').fontSize(11).text(HOSPITAL_NAME, 14, 14, { width: 170 });
      doc.font('Helvetica').fontSize(7).fillColor('#555555').text('Patient Health Card', 14, 28, { width: 170 });
      doc.fillColor('#000000');

      doc.font('Helvetica-Bold').fontSize(12).text(`${data.firstName} ${data.lastName}`, 14, 44, { width: 170 });

      doc.font('Helvetica').fontSize(8);
      doc.text(`DOB: ${data.dateOfBirth}`, 14, 62, { width: 170 });
      doc.text(`Gender: ${data.gender}`, 14, 74, { width: 170 });
      doc.text(`Blood Group: ${data.bloodGroup ?? 'Not recorded'}`, 14, 86, { width: 170 });

      if (data.emergencyContactName || data.emergencyContactPhone) {
        doc.font('Helvetica-Bold').fontSize(7).text('Emergency Contact', 14, 102, { width: 170 });
        doc.font('Helvetica').fontSize(8);
        doc.text(
          [data.emergencyContactName, data.emergencyContactPhone].filter(Boolean).join(' — '),
          14,
          112,
          { width: 170 },
        );
      }

      doc
        .font('Helvetica')
        .fontSize(6)
        .fillColor('#888888')
        .text(`Patient ID: ${data.patientId}`, 14, 152, { width: 170 });

      // Right column: QR code.
      doc.image(qrImage, 196, 40, { width: 70, height: 70 });
      doc
        .fontSize(6)
        .fillColor('#888888')
        .text('Scan at reception', 196, 112, { width: 70, align: 'center' });

      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
