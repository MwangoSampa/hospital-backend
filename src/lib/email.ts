/**
 * Sends email through Brevo's HTTP API (https://api.brevo.com).
 *
 * Why not nodemailer/Gmail SMTP? Render's free plan blocks the SMTP ports
 * (25, 465, 587), so SMTP times out on the live server. Brevo's API uses
 * normal HTTPS (port 443), which Render allows.
 *
 * If BREVO_API_KEY is not set, emails are skipped (logged only), so the app
 * still works on a laptop without email set up.
 *
 * sendEmail() NEVER throws: a failed email must not stop an appointment
 * from being booked, confirmed, rescheduled or cancelled.
 */
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface EmailMessage {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailResult {
  sent: boolean;
  messageId?: string;
  error?: string;
}

export function emailEnabled(): boolean {
  return Boolean(env.BREVO_API_KEY && env.EMAIL_FROM);
}

export function looksLikeEmail(value: string | null | undefined): value is string {
  return !!value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  if (!looksLikeEmail(msg.to)) {
    return { sent: false, error: 'No valid email address' };
  }
  if (!emailEnabled()) {
    logger.info({ to: msg.to, subject: msg.subject }, '[email] skipped: BREVO_API_KEY / EMAIL_FROM not set');
    return { sent: false, error: 'Email is not set up on the server' };
  }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY!,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
        to: [{ email: msg.to.trim(), name: msg.toName }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) {
      logger.warn({ status: res.status, body, to: msg.to }, '[email] Brevo rejected the email');
      return { sent: false, error: body.message ?? `Brevo error ${res.status}` };
    }
    logger.info({ to: msg.to, messageId: body.messageId }, '[email] sent');
    return { sent: true, messageId: body.messageId };
  } catch (err) {
    logger.warn({ err, to: msg.to }, '[email] could not reach Brevo');
    return { sent: false, error: 'Could not reach the email service' };
  }
}
