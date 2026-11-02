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
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  CLIENT_URL: z.string().default('http://localhost:3000'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),
  // The Payment Product name registered on your Africa's Talking dashboard
  // (Payments > Products). Required for real mobile money checkout - see
  // src/lib/payments.ts. Left unset, mobile checkout requests fail
  // gracefully instead of crashing the server (same pattern as SMS).
  AFRICASTALKING_PAYMENT_PRODUCT_NAME: z.string().optional(),
  // true (default) routes checkout requests to Africa's Talking's sandbox
  // - safe to leave on while you're testing, since it never touches real
  // money. Africa's Talking sandbox mode is selected by the literal
  // username "sandbox" paired with your real API key, independent of
  // whatever AFRICASTALKING_USERNAME is set to for SMS.
  AFRICASTALKING_PAYMENTS_SANDBOX: z.coerce.boolean().default(true),
  // ISO 4217 currency code used for mobile money charges. ZMW = Zambian Kwacha.
  PAYMENT_CURRENCY_CODE: z.string().default('ZMW'),
  // Public URL your backend is reachable at once deployed, e.g.
  // https://api.your-hospital.example. Used only to embed a verification
  // link in the QR code printed on PDF receipts (src/lib/receipt.ts).
  // Left unset in local dev, the QR code just encodes the receipt's raw
  // details instead of a scannable link - still useful, just not clickable.
  APP_BASE_URL: z.string().url().optional(),
  // Powers the patient-facing chat assistant (src/modules/chatbot) and the
  // doctor/lab decision support (src/modules/ai) via Google Gemini. Get a
  // key from https://aistudio.google.com/apikey. Left unset, the assistant
  // just tells the patient it isn't set up yet instead of crashing the
  // server (same graceful-degrade pattern as the Africa's Talking
  // integration above).
  GEMINI_API_KEY: z.string().optional(),
  // Check https://ai.google.dev/gemini-api/docs/models for the current
  // recommended fast model if this one is ever retired - a chat FAQ
  // assistant doesn't need a large model.
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  // First-run ADMIN account (src/db/initAdmin.ts). Only used when the
  // database has no ADMIN yet. There is deliberately NO default password:
  // a hospital system must never ship with a publicly known admin login.
  // Leave INITIAL_ADMIN_PASSWORD unset to skip auto-creation entirely.
  INITIAL_ADMIN_EMAIL: z.string().email().default('admin@hospital.local'),
  INITIAL_ADMIN_PASSWORD: z.string().min(10, 'INITIAL_ADMIN_PASSWORD must be at least 10 characters').optional(),
  INITIAL_ADMIN_FIRST_NAME: z.string().default('System'),
  INITIAL_ADMIN_LAST_NAME: z.string().default('Admin'),
  INITIAL_ADMIN_PHONE: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment variables - check your .env file');
}

export const env = parsed.data;
