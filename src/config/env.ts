import { z } from 'zod';
import 'dotenv/config';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(1, 'JWT_ACCESS_SECRET is required'),
  JWT_REFRESH_SECRET: z.string().min(1, 'JWT_REFRESH_SECRET is required'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  // Base64-encoded 32-byte (256-bit) key used to encrypt sensitive patient
  // fields at rest (see src/lib/encryption.ts). Generate one with:
  //   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ENCRYPTION_KEY: z
    .string()
    .min(1, 'ENCRYPTION_KEY is required')
    .refine((value) => Buffer.from(value, 'base64').length === 32, {
      message: 'ENCRYPTION_KEY must be a base64-encoded 32-byte (256-bit) key',
    }),
  CLIENT_URL: z.string().default('http://localhost:3000'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  // Per IP, per window. Staff screens refresh lists regularly (the queue
  // every 15 seconds), so this has to allow steady use; logins have their
  // own, much tighter limit (see app.ts).
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(1000),
  // ISO 4217 currency code printed on receipts. ZMW = Zambian Kwacha.
  PAYMENT_CURRENCY_CODE: z.string().default('ZMW'),
  // Public URL your backend is reachable at once deployed, e.g.
  // https://api.your-hospital.example. Used only to embed a verification
  // link in the QR code printed on PDF receipts (src/lib/receipt.ts).
  // Left unset in local dev, the QR code just encodes the receipt's raw
  // details instead of a scannable link - still useful, just not clickable.
  APP_BASE_URL: z.string().url().optional(),
  // First-run ADMIN account (src/db/initAdmin.ts). Only used when the
  // database has no ADMIN yet. There is deliberately NO default password:
  // a hospital system must never ship with a publicly known admin login.
  // Leave INITIAL_ADMIN_PASSWORD unset to skip auto-creation entirely.
  INITIAL_ADMIN_EMAIL: z.string().email().default('admin@hospital.local'),
  INITIAL_ADMIN_PASSWORD: z.string().min(10, 'INITIAL_ADMIN_PASSWORD must be at least 10 characters').optional(),
  INITIAL_ADMIN_FIRST_NAME: z.string().default('System'),
  INITIAL_ADMIN_LAST_NAME: z.string().default('Admin'),
  INITIAL_ADMIN_PHONE: z.string().optional(),
  // Appointment emails to patients (src/lib/email.ts), sent through Brevo's
  // HTTP API because Render's free plan blocks the SMTP ports. Get the key
  // at brevo.com > SMTP & API > API keys. EMAIL_FROM must be a sender
  // address verified in Brevo. Leave BREVO_API_KEY unset to turn emails off.
  BREVO_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().email().optional().or(z.literal('')),
  EMAIL_FROM_NAME: z.string().default('Smart Hospital'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment variables - check your .env file');
}

export const env = parsed.data;
