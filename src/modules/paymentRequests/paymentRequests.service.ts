import { randomUUID } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { paymentRequests, patientProfiles } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { dispatchNotification } from '../notifications/notifications.service';
import { sendSms } from '../../lib/sms';
import * as billingService from '../billing/billing.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreatePaymentRequestInput, RespondPaymentRequestInput } from './paymentRequests.schema';

const STAFF_WHO_INITIATE_PAYMENTS = ['ADMIN', 'RECEPTIONIST'] as const;

function assertCanInitiatePayment(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_INITIATE_PAYMENTS.includes(actor.role as (typeof STAFF_WHO_INITIATE_PAYMENTS)[number])) {
    throw new ForbiddenError('Only reception or admin staff can initiate a mobile money payment request');
  }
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

  const providerLabel = input.provider === 'AIRTEL_MONEY' ? 'Airtel Money' : 'MTN Money';
  await dispatchNotification({
    userId: patientOwner.userId,
    type: 'GENERAL',
    title: 'Mobile money payment request',
    message: `A payment request for ${input.amount.toFixed(2)} via ${providerLabel} is waiting for your approval.`,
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

export async function respondToPaymentRequest(
  id: string,
  actor: AuthenticatedUser,
  input: RespondPaymentRequestInput,
) {
  const row = await getPaymentRequestRow(id);

  const ownProfileId = await getOwnPatientProfileId(actor.id);
  if (row.patientId !== ownProfileId) {
    throw new ForbiddenError('This payment request does not belong to you');
  }

  if (row.status !== 'PENDING') {
    throw new BadRequestError('This payment request has already been responded to', 'INVALID_STATUS');
  }

  const newStatus = input.approve ? 'APPROVED' : 'DECLINED';

  await db
    .update(paymentRequests)
    .set({ status: newStatus, respondedAt: new Date() })
    .where(eq(paymentRequests.id, id));

  if (input.approve) {
    await billingService.applyPaymentToInvoice(
      row.invoiceId,
      {
        amount: Number(row.amount),
        method: 'MOBILE_MONEY',
        reference: `${row.provider} - ${row.phone}`,
      },
      row.initiatedByUserId,
    );

    const providerLabel = row.provider === 'AIRTEL_MONEY' ? 'Airtel Money' : 'MTN Money';
    await sendSms(
      row.phone,
      `Your payment of ${Number(row.amount).toFixed(2)} via ${providerLabel} has been confirmed. Thank you.`,
    );
  }

  return getPaymentRequestRow(id);
}