/**
 * Appointment emails to the PATIENT: booked, confirmed, moved (rescheduled)
 * and cancelled. (Doctors are told in the app - see appointmentNotifications.ts.)
 *
 * Every email is also saved in the patient's notifications, with a row in
 * notification_deliveries (channel EMAIL, status SENT or FAILED plus the
 * reason), so you can see in MySQL exactly which emails went out.
 *
 * Call emailPatientAboutAppointment() WITHOUT await (`void ...`): the
 * screen never waits for email, and a failed email never stops a booking.
 */
import { randomUUID } from 'crypto';
import { db } from '../../db/client';
import { notifications, notificationDeliveries } from '../../db/schema';
import type { notificationTypeValues } from '../../db/schema/enums';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { looksLikeEmail, sendEmail } from '../../lib/email';

export type AppointmentEmailEvent = 'BOOKED' | 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED';

interface AppointmentForEmail {
  status: string;
  scheduledAt: Date;
  patientUserId: string;
  patientFirstName: string;
  patientLastName: string;
  patientEmail: string;
  doctorFirstName: string;
  doctorLastName: string;
  doctorSpecialty?: string | null;
}

interface EmailExtras {
  previousScheduledAt?: Date; // RESCHEDULED: the old time
  reason?: string;            // CANCELLED / RESCHEDULED: why
}

const HOSPITAL_NAME = 'Smart Hospital';

// Patients registered without an email get a placeholder address
// (see patients.service.ts). Never email those.
const NO_EMAIL_DOMAIN = '@no-email.invalid';

const NOTIFICATION_TYPE: Record<AppointmentEmailEvent, (typeof notificationTypeValues)[number]> = {
  BOOKED: 'GENERAL',
  CONFIRMED: 'APPOINTMENT_CONFIRMED',
  RESCHEDULED: 'GENERAL',
  CANCELLED: 'APPOINTMENT_CANCELLED',
};

export function canEmailPatient(email: string | null | undefined): email is string {
  return looksLikeEmail(email) && !email.endsWith(NO_EMAIL_DOMAIN);
}

// Always Zambian time, whatever time zone the server runs in.
function when(d: Date): string {
  return d.toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildEmail(event: AppointmentEmailEvent, a: AppointmentForEmail, extras: EmailExtras) {
  const doctor = `Dr ${a.doctorFirstName} ${a.doctorLastName}`.trim();
  const dept = a.doctorSpecialty ? ` (${a.doctorSpecialty})` : '';
  const time = when(a.scheduledAt);
  const reasonLine = extras.reason ? `Reason: ${extras.reason}` : '';

  switch (event) {
    case 'BOOKED':
      return {
        subject: `Appointment booked for ${time}`,
        title: 'Appointment booked',
        lines: [
          `Your appointment with ${doctor}${dept} has been booked for ${time}.`,
          'The doctor still needs to confirm it. We will email you again once it is confirmed.',
        ],
      };
    case 'CONFIRMED':
      return {
        subject: `Appointment confirmed for ${time}`,
        title: 'Appointment confirmed',
        lines: [
          `${doctor}${dept} has confirmed your appointment.`,
          `Date and time: ${time}.`,
          'Please arrive 15 minutes early and bring your health card.',
        ],
      };
    case 'RESCHEDULED':
      return {
        subject: `Appointment moved to ${time}`,
        title: 'Appointment moved',
        lines: [
          `Your appointment with ${doctor}${dept} has been moved.`,
          extras.previousScheduledAt ? `Old time: ${when(extras.previousScheduledAt)}.` : '',
          `New time: ${time}.`,
          reasonLine,
          a.status === 'CONFIRMED'
            ? 'The doctor has confirmed this new time.'
            : 'The doctor still needs to confirm the new time. We will email you once it is confirmed.',
          'If the new time does not suit you, please contact reception.',
        ].filter(Boolean),
      };
    case 'CANCELLED':
      return {
        subject: `Appointment on ${time} cancelled`,
        title: 'Appointment cancelled',
        lines: [
          `Your appointment with ${doctor}${dept} on ${time} has been cancelled.`,
          reasonLine,
          'Please contact reception if you would like to book a new appointment.',
        ].filter(Boolean),
      };
  }
}

async function emailPatient(
  event: AppointmentEmailEvent,
  appointment: AppointmentForEmail,
  extras: EmailExtras,
): Promise<void> {
  if (!canEmailPatient(appointment.patientEmail)) return;

  const { subject, title, lines } = buildEmail(event, appointment, extras);
  const name = `${appointment.patientFirstName} ${appointment.patientLastName}`.trim();
  const greeting = `Dear ${name},`;

  const text = [greeting, '', ...lines, '', 'Kind regards,', HOSPITAL_NAME].join('\n');
  // Render sets RENDER_EXTERNAL_URL to this server's public address.
  const publicUrl = process.env.RENDER_EXTERNAL_URL || env.APP_BASE_URL;
  const logoUrl = publicUrl ? `${publicUrl.replace(/\/$/, '')}/public/email/hospital-logo.png` : null;
  const html = `<div style="margin:0;padding:16px 0;background:#f5f7fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,sans-serif;color:#1f2937">
  <tr>
    <td style="background:#2563eb;padding:20px 24px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        ${logoUrl ? `<td style="padding-right:14px"><img src="${logoUrl}" width="56" height="56" alt="Smart Hospital logo" style="display:block;border:0;border-radius:28px"></td>` : ''}
        <td style="color:#ffffff;font-size:22px;font-weight:bold">${esc(HOSPITAL_NAME)}<div style="font-size:13px;font-weight:normal;color:#dbeafe;margin-top:2px">${esc(title)}</div></td>
      </tr></table>
    </td>
  </tr>
  <tr>
    <td style="padding:24px;font-size:15px;line-height:1.5">
      <p style="margin:0 0 12px">${esc(greeting)}</p>
      ${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('\n      ')}
      <p style="margin:20px 0 0">Kind regards,<br>${esc(HOSPITAL_NAME)}</p>
    </td>
  </tr>
  <tr>
    <td style="padding:12px 24px;background:#f9fafb;font-size:12px;color:#6b7280">This is an automatic message. Please do not reply.</td>
  </tr>
</table>
</div>`;

  const result = await sendEmail({ to: appointment.patientEmail, toName: name, subject, html, text });

  // Keep a record of the email in the patient's notifications.
  const notificationId = randomUUID();
  await db.insert(notifications).values({
    id: notificationId,
    userId: appointment.patientUserId,
    type: NOTIFICATION_TYPE[event],
    title,
    message: lines.join(' '),
  });
  await db.insert(notificationDeliveries).values({
    id: randomUUID(),
    notificationId,
    channel: 'EMAIL',
    status: result.sent ? 'SENT' : 'FAILED',
    errorMessage: result.sent ? null : (result.error ?? 'Unknown error').slice(0, 500),
    sentAt: result.sent ? new Date() : null,
  });
}

export function emailPatientAboutAppointment(
  event: AppointmentEmailEvent,
  appointment: AppointmentForEmail,
  extras: EmailExtras = {},
): Promise<void> {
  return emailPatient(event, appointment, extras).catch((err) => {
    logger.warn({ err, event }, '[email] appointment email could not be recorded');
  });
}
