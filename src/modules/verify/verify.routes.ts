// Public pages opened by scanning the QR code on a patient health card
// or a payment receipt with any phone camera. No login is needed, so they
// only confirm the document is genuine and show the minimum needed to
// match it to the person holding it - never medical details.
//
//   GET /patients/verify/:id      (QR on the health card)
//   GET /receipts/verify/:id      (QR on a receipt; the id is the payment id)

import { Router, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { invoices, patientProfiles, payments, users } from '../../db/schema';
import { env } from '../../config/env';

const HOSPITAL_NAME = 'Smart Mobile Hospital';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendPage(
  res: Response,
  status: number,
  page: { valid: boolean; title: string; rows: [string, string][]; note: string },
) {
  const badgeColor = page.valid ? '#15803d' : '#b91c1c';
  const badgeText = page.valid ? 'Verified' : 'Not recognised';
  const rows = page.rows
    .map(([label, value]) => `<div class="row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`)
    .join('');

  res
    .status(status)
    .type('html')
    .set('Cache-Control', 'no-store')
    .send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(page.title)} - ${HOSPITAL_NAME}</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #f1f5f9; color: #0f172a; }
  .card { max-width: 420px; margin: 32px auto; background: #fff; border-radius: 14px; padding: 24px 20px; box-shadow: 0 2px 10px rgba(0,0,0,.08); }
  .hospital { font-size: 13px; color: #2563eb; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  h1 { font-size: 22px; margin: 6px 0 14px; }
  .badge { display: inline-block; color: #fff; background: ${badgeColor}; border-radius: 999px; padding: 4px 12px; font-size: 13px; font-weight: 700; }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid #e2e8f0; font-size: 15px; }
  .row span { color: #64748b; }
  .row strong { text-align: right; word-break: break-all; }
  .note { margin-top: 16px; font-size: 13px; color: #475569; line-height: 1.5; }
</style>
</head>
<body>
  <div class="card">
    <div class="hospital">${HOSPITAL_NAME}</div>
    <h1>${escapeHtml(page.title)}</h1>
    <span class="badge">${badgeText}</span>
    <div style="margin-top:14px">${rows}</div>
    <p class="note">${escapeHtml(page.note)}</p>
  </div>
</body>
</html>`);
}

// "Mwango Sampa" -> "Mwango S." - enough to match the card to its holder.
function shortName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName ? `${lastName.charAt(0)}.` : ''}`.trim();
}

const router = Router();

router.get('/patients/verify/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const [row] = UUID_PATTERN.test(id)
      ? await db
          .select({ firstName: users.firstName, lastName: users.lastName, isActive: users.isActive })
          .from(patientProfiles)
          .innerJoin(users, eq(patientProfiles.userId, users.id))
          .where(eq(patientProfiles.id, id))
          .limit(1)
      : [];

    if (!row) {
      sendPage(res, 404, {
        valid: false,
        title: 'Health card',
        rows: [],
        note: 'This card does not match any patient at this hospital. Please ask the patient to show their card from the Hospital app.',
      });
      return;
    }

    sendPage(res, 200, {
      valid: true,
      title: 'Patient health card',
      rows: [
        ['Patient', shortName(row.firstName, row.lastName)],
        ['Patient ID', id],
        ['Account', row.isActive ? 'Active' : 'Inactive'],
      ],
      note: 'This is a genuine health card. To check the patient in, reception opens Triage in the Hospital app and scans the card there.',
    });
  } catch (err) {
    next(err);
  }
});

router.get('/receipts/verify/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const [row] = UUID_PATTERN.test(id)
      ? await db
          .select({
            amount: payments.amount,
            method: payments.method,
            paidAt: payments.paidAt,
            invoiceStatus: invoices.status,
          })
          .from(payments)
          .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
          .where(eq(payments.id, id))
          .limit(1)
      : [];

    if (!row) {
      sendPage(res, 404, {
        valid: false,
        title: 'Payment receipt',
        rows: [],
        note: 'This receipt does not match any payment recorded at this hospital.',
      });
      return;
    }

    sendPage(res, 200, {
      valid: true,
      title: 'Payment receipt',
      rows: [
        ['Receipt number', id],
        ['Amount', `${env.PAYMENT_CURRENCY_CODE} ${Number(row.amount).toFixed(2)}`],
        ['Method', row.method.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())],
        ['Date paid', row.paidAt.toLocaleString('en-GB', { timeZone: 'Africa/Lusaka' })],
        ['Invoice', row.invoiceStatus.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())],
      ],
      note: 'This payment is recorded in the hospital billing system.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
