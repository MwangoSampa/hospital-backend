import { randomUUID } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { paymentRequests, patientProfiles } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { dispatchNotification } from '../notifications/notifications.service';
import { logger } from '../../config/logger';
import * as billingService from '../billing/billing.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ConfirmPaymentInput, CreatePaymentRequestInput, ResolvePaymentRequestInput } from './paymentRequests.schema';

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
 * Reception/admin charges a patient by mobile money. The request is
 * saved as PENDING and the patient is notified; the patient then
 * approves it with their PIN (or cancels) on the payment screen in their
 * own app - see confirmPayment() below. This is a demo of the mobile
 * money flow: no payment gateway is called and no real money moves.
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

  await dispatchNotification({
    userId: patientOwner.userId,
    type: 'GENERAL',
    title: `${providerLabel(input.provider)} payment request`,
    message: `Open the app to approve a payment of K${input.amount.toFixed(2)} with your PIN.`,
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
 * Moves a PENDING request to its final state and, on success, applies the
 * payment to the invoice. Calling it again on an already-resolved request
 * is a no-op, so a double tap can never record the same payment twice.
 */
async function resolvePaymentRequest(
  row: typeof paymentRequests.$inferSelect,
  outcome: { status: 'SUCCESS' | 'FAILED'; reason?: string },
) {
  if (row.status !== 'PENDING') {
    logger.info({ id: row.id, status: row.status }, '[payments] Payment request already resolved - ignoring');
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
        reference: `${row.provider} - ${row.phone}`,
      },
      row.initiatedByUserId,
    );

  }

  return getPaymentRequestRow(row.id);
}

/**
 * The patient approves (with any 4-digit PIN) or cancels the request from
 * the payment screen in their app. The PIN is only checked for format and
 * never stored - this is a demo of the flow, not real money.
 */
export async function confirmPayment(id: string, actor: AuthenticatedUser, input: ConfirmPaymentInput) {
  const row = await getPaymentRequestRow(id);
  const ownProfileId = await getOwnPatientProfileId(actor.id);
  if (row.patientId !== ownProfileId) {
    throw new ForbiddenError('You do not have access to this payment request');
  }
  if (!input.approve) {
    return resolvePaymentRequest(row, { status: 'FAILED', reason: 'Declined by the patient' });
  }
  return resolvePaymentRequest(row, { status: 'SUCCESS' });
}

/**
 * Admin-only: settle a request that has been stuck in PENDING (e.g. the
 * patient never opened the payment screen), from the reconciliation screen.
 */
export async function resolveManually(id: string, actor: AuthenticatedUser, input: ResolvePaymentRequestInput) {
  // Route-level authorize('ADMIN') already restricts this, but double
  // check here too since it directly moves money onto an invoice.
  if (actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only admins can resolve a payment request by hand');
  }
  const row = await getPaymentRequestRow(id);
  return resolvePaymentRequest(row, { status: input.status, reason: input.reason });
}
