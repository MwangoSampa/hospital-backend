// src/lib/sms.ts
//
// Thin wrapper around the Africa's Talking SDK so the rest of the
// backend can just call sendSms(phone, message) without worrying
// about SDK setup. Reads credentials from environment variables
// (AFRICASTALKING_API_KEY, AFRICASTALKING_USERNAME) — see your .env file.
//
// If those env vars aren't set, sendSms() just logs and skips
// instead of crashing — an SMS failure should never block the
// payment/appointment/lab/prescription action that triggered it.

import AfricasTalking from 'africastalking';

const apiKey = process.env.AFRICASTALKING_API_KEY;
const username = process.env.AFRICASTALKING_USERNAME;

let smsClient: ReturnType<ReturnType<typeof AfricasTalking>['SMS']> | any = null;

if (apiKey && username) {
  const client = AfricasTalking({ apiKey, username });
  smsClient = client.SMS;
} else {
  console.warn('[sms] AFRICASTALKING_API_KEY/AFRICASTALKING_USERNAME not set — SMS sending is disabled, messages will just be logged.');
}

// Africa's Talking expects international format (+260...). Numbers
// typed into the app so far are local Zambian format (0977123456),
// so this converts before sending. Adjust the country code here if
// this ever needs to support numbers outside Zambia.
function normalizeZambianPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith('+')) return trimmed;
  if (trimmed.startsWith('0')) return `+260${trimmed.slice(1)}`;
  if (trimmed.startsWith('260')) return `+${trimmed}`;
  return trimmed;
}

export async function sendSms(to: string, message: string): Promise<void> {
  const formatted = normalizeZambianPhone(to);

  if (!smsClient) {
    console.log(`[sms] (disabled) would send to ${formatted}: ${message}`);
    return;
  }

  try {
    await smsClient.send({ to: [formatted], message });
  } catch (error) {
    console.error('[sms] Failed to send SMS', { to: formatted, error });
  }
}