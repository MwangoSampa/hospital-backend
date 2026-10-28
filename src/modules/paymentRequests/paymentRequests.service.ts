import { randomUUID } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { paymentRequests, patientProfiles } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { dispatchNotification } from '../notifications/notifications.service';
import { sendSms } from '../../lib/sms';
import { initiateMobileCheckout } from '../../lib/payments';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import * as billingService from '../billing/billing.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ConfirmPaymentInput, CreatePaymentRequestInput, SimulateCallbackInput } from './paymentRequests.schema';

const SIMULATED_PREFIX = 'SIM-';

// Simulator mode is on whenever no Africa's Talking Payment Product is
// configured (or PAYMENTS_SIMULATOR=true forces it on).
function isSimulatorMode(): boolean {
  return process.env.PAYMENTS_SIMULATOR === 'true' || !env.AFRICASTALKING_PAYMENT_PRODUCT_NAME;
}

const STAFF_WHO_INITIATE_PAYMENTS = ['ADMIN', 'RECEPTIONIST'] as const;

function assertCanInitiatePayment(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_INITIATE_PAYMENTS.includes(actor.role as (typeof STAFF_WHO_INITIATE_PAYMENTS)[number])) {
    throw new ForbiddenError('Only reception or admin staff can initiate a mobile money payment request');
  }
}

function providerLabel(provider: 'AIRTEL_MONEY' | 'MTN_MONEY'): string {
  return provider === 'AIRTEL_MONEY' ? 'Airtel Money' : 'MTN Money';
}

async function getPaymentRequestRow(id: string) {
  const [row] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id)).limit(1);
  if (!row) {
    throw new NotFoundError('Payment request not found');
  }
  return row;
}

async function getOwnPatientProfileId(userId: string): Promise<string> {
  const [profile] = await db
    .select({ id: patientProfiles.id })
    .from(patientProfiles)
    .where(eq(patientProfiles.userId, userId))
    .limit(1);
  if (!profile) {
    throw new NotFoundError('Patient profile not found');
  }
  return profile.id;
}

/**
 * Initiates the request row, then calls Africa's Talking to actually
 * push a mobile money prompt to the patient's phone. If AT rejects the
 * request outright (bad number, gateway not configured, etc.) the row
 * is saved as FAILED immediately instead of sitting there as a PENDING
 * request that will never resolve.
 */
export async function createPaymentRequest(actor: AuthenticatedUser, input: CreatePaymentRequestInput) {
  assertCanInitiatePayment(actor);

  const invoice = await billingService.getInvoiceWithItems(input.invoiceId);
  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    throw new BadRequestError('This invoice cannot accept a new payment', 'INVALID_STATUS');
  }

  const remaining = Number(invoice.totalAmount) - Number(invoice.amountPaid);
  if (input.amount > remaining + 0.01) {
    throw new BadRequestError(
      `Amount ${input.amount} exceeds the remaining balance of ${remaining.toFixed(2)}`,
      'OVERPAYMENT',
    );
  }

  const [patientOwner] = await db
    .select({ userId: patientProfiles.userId })
    .from(patientProfiles)
    .where(eq(patientProfiles.id, invoice.patientId))
    .limit(1);
  if (!patientOwner) {
    throw new NotFoundError('Patient not found for this invoice');
  }

  const id = randomUUID();
  await db.insert(paymentRequests).values({
    id,
    invoiceId: input.invoiceId,
    patientId: invoice.patientId,
    initiatedByUserId: actor.id,
    phone: input.phone,
    provider: input.provider,
    amount: input.amount.toFixed(2),
    status: 'PENDING',
  });

  // Demo / simulator mode: no Africa's Talking Payments product is set up,
  // so instead of calling the real gateway the prompt is shown inside the
  // patient's own hospital app (Airtel/MTN-style PIN screen). The patient
  // approves or declines there - see confirmSimulatedPayment() below.
  if (isSimulatorMode()) {
    await db
      .update(paymentRequests)
      .set({ checkoutRequestId: `${SIMULATED_PREFIX}${id}` })
      .where(eq(paymentRequests.id, id));
    await dispatchNotification({
      userId: patientOwner.userId,
      type: 'GENERAL',
      title: `${providerLabel(input.provider)} payment request`,
      message: `Open the app to approve a payment of K${input.amount.toFixed(2)} with your PIN.`,
    });
    return getPaymentRequestRow(id);
  }

  const checkout = await initiateMobileCheckout({
    phoneNumber: input.phone,
    amount: input.amount,
    metadata: { paymentRequestId: id, invoiceId: input.invoiceId },
  });

  if (!checkout.accepted) {
    await db
      .update(paymentRequests)
      .set({ status: 'FAILED', failureReason: checkout.description ?? 'Payment gateway rejected the request', respondedAt: new Date() })
      .where(eq(paymentRequests.id, id));
    return getPaymentRequestRow(id);
  }

  await db
    .update(paymentRequests)
    .set({ checkoutRequestId: checkout.transactionId })
    .where(eq(paymentRequests.id, id));

  await dispatchNotification({
    userId: patientOwner.userId,
    type: 'GENERAL',
    title: 'Mobile money payment request',
    message: `Check your phone for a ${providerLabel(input.provider)} prompt to pay ${input.amount.toFixed(2)}.`,
  });

  return getPaymentRequestRow(id);
}

export async function getPaymentRequest(id: string, actor: AuthenticatedUser) {
  const row = await getPaymentRequestRow(id);

  if (actor.role === 'ADMIN' || actor.role === 'RECEPTIONIST') return row;

  if (actor.role === 'PATIENT') {
    const ownProfileId = await getOwnPatientProfileId(actor.id);
    if (row.patientId === ownProfileId) return row;
  }

  throw new ForbiddenError('You do not have access to this payment request');
}

export async function listPendingForPatient(actor: AuthenticatedUser) {
  const ownProfileId = await getOwnPatientProfileId(actor.id);
  return db
    .select()
    .from(paymentRequests)
    .where(and(eq(paymentRequests.patientId, ownProfileId), eq(paymentRequests.status, 'PENDING')));
}

/**
 * Shared by both the real webhook and the admin simulate-callback
 * endpoint: moves a PENDING request to its final state and, on success,
 * actually applies the payment to the invoice. Idempotent - calling it
 * again on an already-resolved request is a silent no-op, since Africa's
 * Talking (like most payment gateways) can retry a webhook delivery.
 */
async function resolvePaymentRequest(
  row: typeof paymentRequests.$inferSelect,
  outcome: { status: 'SUCCESS' | 'FAILED'; reason?: string },
) {
  if (row.status !== 'PENDING') {
    logger.info({ id: row.id, status: row.status }, '[payments] Ignoring callback for an already-resolved payment request');
    return getPaymentRequestRow(row.id);
  }

  await db
    .update(paymentRequests)
    .set({
      status: outcome.status,
      failureReason: outcome.status === 'FAILED' ? (outcome.reason ?? 'Payment failed') : null,
      respondedAt: new Date(),
    })
    .where(eq(paymentRequests.id, row.id));

  if (outcome.status === 'SUCCESS') {
    await billingService.applyPaymentToInvoice(
      row.invoiceId,
      {
        amount: Number(row.amount),
        method: 'MOBILE_MONEY',
        reference: `${row.provider} - ${row.phone}${row.checkoutRequestId ? ` (${row.checkoutRequestId})` : ''}`,
      },
      row.initiatedByUserId,
    );

    await sendSms(
      row.phone,
      `Your payment of ${Number(row.amount).toFixed(2)} via ${providerLabel(row.provider)} has been confirmed. Thank you.`,
    );
  } else {
    await sendSms(
      row.phone,
      `Your ${providerLabel(row.provider)} payment of ${Number(row.amount).toFixed(2)} was not completed${
        outcome.reason ? ` (${outcome.reason})` : ''
      }. Please ask reception to try again.`,
    );
  }

  return getPaymentRequestRow(row.id);
}

/**
 * Handles Africa's Talking's payment notification webhook (configured
 * on your Payment Product as the "Payment Notification URL"). Public,
 * unauthenticated by design - AT calls this directly, not a logged-in
 * user - so it's deliberately defensive: a payload it can't make sense
 * of is logged in full and dropped rather than thrown, since a 500 here
 * just makes Africa's Talking retry a request that will never succeed.
 *
 * NOTE: the exact field names below (transactionId/status/description)
 * match Africa's Talking's documented Mobile Checkout response shape,
 * but their *callback* payload wasn't independently verifiable while
 * building this (their docs site requires JS to render). The raw body
 * is always logged - check it against what's below on your first real
 * sandbox test and adjust field names here if they don't match.
 */
export async function handlePaymentCallback(rawBody: unknown): Promise<void> {
  logger.info({ rawBody }, '[payments] Received payment callback');

  if (!rawBody || typeof rawBody !== 'object') {
    logger.warn('[payments] Payment callback body was not an object - ignoring');
    return;
  }

  const body = rawBody as Record<string, unknown>;
  const transactionId = (body.transactionId ?? body.checkoutRequestId ?? body.id) as string | undefined;
  const rawStatus = (body.status ?? body.transactionStatus) as string | undefined;
  const description = (body.description ?? body.reason) as string | undefined;

  if (!transactionId || !rawStatus) {
    logger.warn({ body }, '[payments] Payment callback missing transactionId/status - ignoring');
    return;
  }

  const [row] = await db
    .select()
    .from(paymentRequests)
    .where(eq(paymentRequests.checkoutRequestId, transactionId))
    .limit(1);

  if (!row) {
    logger.warn({ transactionId }, '[payments] No payment request found for this callback\'s transactionId');
    return;
  }

  const status = rawStatus.toLowerCase() === 'success' ? 'SUCCESS' : 'FAILED';
  await resolvePaymentRequest(row, { status, reason: description ?? rawStatus });
}

/**
 * Simulator mode only: the patient approves (with any 4-digit PIN) or
 * declines the request from the PIN screen in their app. The PIN is only
 * checked for format and never stored - this is a demo of the flow, not
 * real money.
 */
export async function confirmSimulatedPayment(id: string, actor: AuthenticatedUser, input: ConfirmPaymentInput) {
  const row = await getPaymentRequestRow(id);
  const ownProfileId = await getOwnPatientProfileId(actor.id);
  if (row.patientId !== ownProfileId) {
    throw new ForbiddenError('You do not have access to this payment request');
  }
  if (!row.checkoutRequestId?.startsWith(SIMULATED_PREFIX)) {
    throw new BadRequestError('This payment must be confirmed on your phone network prompt', 'NOT_SIMULATED');
  }
  if (!input.approve) {
    return resolvePaymentRequest(row, { status: 'FAILED', reason: 'Declined by the patient' });
  }
  return resolvePaymentRequest(row, { status: 'SUCCESS' });
}

export async function simulateCallback(id: string, actor: AuthenticatedUser, input: SimulateCallbackInput) {
  // Route-level authorize('ADMIN') already restricts this, but double
  // check here too since it directly moves money onto an invoice.
  if (actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only admins can simulate a payment callback');
  }
  const row = await getPaymentRequestRow(id);
  return resolvePaymentRequest(row, { status: input.status, reason: input.reason });
}
