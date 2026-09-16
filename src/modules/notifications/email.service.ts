import nodemailer from 'nodemailer';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER && env.SMTP_PASSWORD ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

/**
 * Called once at server startup to check the SMTP connection is actually
 * reachable, so a misconfigured .env shows up immediately in the logs
 * instead of silently failing the first time someone books an appointment.
 */
export async function verifyEmailTransport(): Promise<void> {
  try {
    await transporter.verify();
    logger.info('Email transport verified successfully');
  } catch (err) {
    logger.warn(
      { err },
      'Email transport could not be verified - emails may not send. Check your SMTP settings in .env',
    );
  }
}

interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

// example.com (and its sibling example.org/.net) is a domain reserved
// by IANA specifically so it can never have a real mail server behind
// it - it's meant for exactly this kind of placeholder/test data. Any
// address here is guaranteed to bounce, and since our outgoing SMTP
// relay actually accepts the message before the far end rejects it,
// that bounce comes back as a real "undelivered" email in our own
// inbox. Skip these instead of attempting delivery, the same way
// src/lib/sms.ts skips sending when it has no real credentials to
// work with.
const NEVER_DELIVERABLE_DOMAINS = ['example.com', 'example.org', 'example.net'];

function isKnownFakeAddress(to: string): boolean {
  const domain = to.trim().split('@')[1]?.toLowerCase();
  return !!domain && NEVER_DELIVERABLE_DOMAINS.includes(domain);
}

export async function sendEmail(input: SendEmailInput): Promise<void> {
  if (isKnownFakeAddress(input.to)) {
    logger.info(
      { to: input.to },
      '[email] Skipping send - this is a reserved placeholder domain (example.com/.org/.net) and can never receive real mail',
    );
    return;
  }

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });
}