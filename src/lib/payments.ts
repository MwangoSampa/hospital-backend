// src/lib/payments.ts
//
// Thin wrapper around Africa's Talking's Mobile Checkout API (the real
// STK-push-style mobile money charge - the customer gets a USSD/PIN
// prompt directly from their network, we never see or handle their PIN).
//
// The installed `africastalking` npm SDK (v0.7.9) doesn't implement the
// Payments product at all (only SMS/Airtime/Voice/USSD/MobileData/
// Insights/Application), so this talks to the documented REST endpoint
// directly with axios, using the same apiKey-header auth pattern the SDK
// itself uses internally for Airtime.
//
// Endpoints (confirmed against Africa's Talking's published endpoint list):
//   live:    https://payments.africastalking.com/mobile/checkout/request
//   sandbox: https://payments.sandbox.africastalking.com/mobile/checkout/request
//
// IMPORTANT: the exact webhook/callback payload Africa's Talking POSTs to
// your configured Payment Notification URL isn't nailed down here (their
// docs site is a JS app that couldn't be fetched as text while building
// this). handlePaymentCallback() in paymentRequests.service.ts is written
// defensively - it logs the full raw body and tries a couple of
// reasonable field-name variants. The FIRST time you get a real sandbox
// callback, check the logs and adjust the field names there if needed.

import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../config/logger';

const BASE_URL = env.AFRICASTALKING_PAYMENTS_SANDBOX
  ? 'https://payments.sandbox.africastalking.com'
  : 'https://payments.africastalking.com';

// Africa's Talking sandbox mode is selected by literally using the
// username "sandbox" (paired with your real API key) - this is
// independent of whatever AFRICASTALKING_USERNAME is set to for SMS.
// Matches lib/sms.ts's pattern of reading these two directly off
// process.env rather than the validated `env` object, since they're
// optional/feature-gated rather than required server config.
const AFRICASTALKING_API_KEY = process.env.AFRICASTALKING_API_KEY;
const AFRICASTALKING_USERNAME = process.env.AFRICASTALKING_USERNAME;

const PAYMENTS_USERNAME = env.AFRICASTALKING_PAYMENTS_SANDBOX ? 'sandbox' : AFRICASTALKING_USERNAME;

export interface MobileCheckoutParams {
  phoneNumber: string;
  amount: number;
  metadata?: Record<string, string>;
}

export interface MobileCheckoutResult {
  /** true only when Africa's Talking accepted the request and pushed a prompt to the phone. */
  accepted: boolean;
  /** Africa's Talking's reference for this transaction (format "ATPid_..."). Save this as checkoutRequestId. */
  transactionId?: string;
  /** Human-readable status/description from Africa's Talking, useful for error messages and logs. */
  description?: string;
}

export async function initiateMobileCheckout(params: MobileCheckoutParams): Promise<MobileCheckoutResult> {
  if (!AFRICASTALKING_API_KEY || !AFRICASTALKING_USERNAME) {
    logger.warn('[payments] AFRICASTALKING_API_KEY/AFRICASTALKING_USERNAME not set - cannot initiate mobile checkout');
    return { accepted: false, description: 'Payment gateway is not configured on this server' };
  }
  if (!env.AFRICASTALKING_PAYMENT_PRODUCT_NAME) {
    logger.warn(
      '[payments] AFRICASTALKING_PAYMENT_PRODUCT_NAME not set - register a Payment Product on your Africa\'s ' +
        'Talking dashboard (Payments > Products) and set this env var to its name',
    );
    return { accepted: false, description: 'No payment product configured on this server' };
  }

  try {
    const response = await axios.post(
      `${BASE_URL}/mobile/checkout/request`,
      {
        username: PAYMENTS_USERNAME,
        productName: env.AFRICASTALKING_PAYMENT_PRODUCT_NAME,
        phoneNumber: params.phoneNumber,
        currencyCode: env.PAYMENT_CURRENCY_CODE,
        amount: params.amount,
        metadata: params.metadata ?? {},
      },
      {
        headers: {
          apiKey: AFRICASTALKING_API_KEY,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      },
    );

    const data = response.data as { status?: string; transactionId?: string; description?: string };
    // "PendingConfirmation" is Africa's Talking's documented status for
    // "accepted, prompt sent to phone, wait for the callback".
    const accepted = data.status === 'PendingConfirmation';

    if (!accepted) {
      logger.warn({ data }, '[payments] Mobile checkout was not accepted by Africa\'s Talking');
    }

    return { accepted, transactionId: data.transactionId, description: data.description ?? data.status };
  } catch (error) {
    const description = axios.isAxiosError(error)
      ? ((error.response?.data as { description?: string } | undefined)?.description ?? error.message)
      : 'Unknown error contacting the payment gateway';
    logger.error({ err: error }, '[payments] Mobile checkout request failed');
    return { accepted: false, description };
  }
}
