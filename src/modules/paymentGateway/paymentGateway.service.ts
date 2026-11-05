/**
 * Smart Pay - a simulated payment gateway, in the spirit of Africa's
 * Talking / Lenco, so the billing flow can be demonstrated end to end
 * without moving real money:
 *
 *  - Mobile money (Airtel Money / MTN Money): reception sends a payment
 *    prompt to the patient's phone number. The phone simulator web page
 *    (/simulator, see src/modules/simulator - it only knows its phone
 *    number) shows the network PIN prompt; the patient enters a 4-digit
 *    PIN and gets an SMS-style confirmation.
 *  - Card / bank account: same, but the prompt looks like a bank
 *    approval request for the given account or card number.
 *  - Insurance: reception enters the insurer and member ID; the "insurer"
 *    approves the claim automatically after a few seconds.
 *
 * Charges live in memory only (they last a few minutes); the payment
 * itself is written to the database through billingService.recordPayment,
 * exactly like a payment reception records by hand.
 */
import { randomUUID, randomInt } from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { patientProfiles, users } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { logger } from '../../config/logger';
import * as billingService from '../billing/billing.service';
import { checkDeposit, initiateDeposit, pawapayEnabled } from './pawapay';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreateChargeInput, RespondInput } from './paymentGateway.schema';

type Method = CreateChargeInput['method'];
type Status = 'PENDING' | 'SUCCESS' | 'FAILED';

interface Charge {
  id: string;
  invoiceId: string;
  patientName: string;
  amount: number;
  method: Method;
  network?: 'AIRTEL_MONEY' | 'MTN_MONEY';
  phone?: string; // digits only, last 9 (e.g. 971234567)
  accountLast4?: string;
  insurer?: string;
  memberId?: string;
  status: Status;
  failureReason?: string;
  transactionId?: string;
  message?: string; // the SMS / confirmation text the patient sees
  createdAt: number;
  respondedAt?: number;
  initiatedBy: AuthenticatedUser;
  // Set while pawaPay is processing an approved mobile money payment.
  processing?: boolean;
  gateway?: 'SMART_PAY' | 'PAWAPAY';
}

const HOSPITAL = 'SMART MOBILE HOSPITAL';
const PROMPT_TIMEOUT_MS = 3 * 60 * 1000;
const INSURER_DELAY_MS = 5000;
const KEEP_MS = 30 * 60 * 1000;

const charges = new Map<string, Charge>();

const NETWORK_LABEL = { AIRTEL_MONEY: 'Airtel Money', MTN_MONEY: 'MTN MoMo' } as const;

function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-9);
}

function kwacha(n: number): string {
  return `K${n.toFixed(2)}`;
}

function txnId(prefix: string): string {
  return `${prefix}${Date.now().toString().slice(-6)}${randomInt(1000, 9999)}`;
}

function when(ts: number): string {
  return new Date(ts).toLocaleString('en-GB', { timeZone: 'Africa/Lusaka', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Drops old charges and times out prompts nobody answered. */
function sweep() {
  const now = Date.now();
  for (const c of charges.values()) {
    if (c.status === 'PENDING' && !c.processing && c.method !== 'INSURANCE' && now - c.createdAt > PROMPT_TIMEOUT_MS) {
      c.status = 'FAILED';
      c.failureReason = 'The patient did not respond in time';
      c.respondedAt = now;
    }
    if (now - c.createdAt > KEEP_MS) charges.delete(c.id);
  }
}

function publicView(c: Charge) {
  return {
    id: c.id,
    invoiceId: c.invoiceId,
    amount: c.amount,
    method: c.method,
    network: c.network,
    phone: c.phone ? `0${c.phone}` : undefined,
    accountLast4: c.accountLast4,
    insurer: c.insurer,
    memberId: c.memberId,
    status: c.status,
    failureReason: c.failureReason,
    transactionId: c.transactionId,
    message: c.message,
    gateway: c.gateway ?? 'SMART_PAY',
    processing: Boolean(c.processing),
    createdAt: new Date(c.createdAt).toISOString(),
  };
}

/** What the patient's phone shows: no invoice or medical details. */
function promptView(c: Charge) {
  return {
    id: c.id,
    amount: c.amount,
    method: c.method,
    network: c.network,
    accountLast4: c.accountLast4,
    merchant: HOSPITAL,
    patientName: c.patientName,
    status: c.processing ? 'PROCESSING' : c.status,
    failureReason: c.failureReason,
    transactionId: c.transactionId,
    message: c.message,
    createdAt: new Date(c.createdAt).toISOString(),
  };
}

async function settle(c: Charge, outcome: { approve: boolean; reason?: string }, gatewayTxnId?: string) {
  if (c.status !== 'PENDING') return; // a double tap can never pay twice
  c.processing = false;
  c.respondedAt = Date.now();
  if (!outcome.approve) {
    c.status = 'FAILED';
    c.failureReason = outcome.reason ?? 'Declined by the patient';
    c.message =
      c.method === 'INSURANCE'
        ? `${c.insurer}: claim for ${kwacha(c.amount)} was declined.`
        : outcome.reason
          ? `Payment of ${kwacha(c.amount)} to ${HOSPITAL} failed: ${outcome.reason}`
          : `Payment of ${kwacha(c.amount)} to ${HOSPITAL} was cancelled.`;
    return;
  }

  const prefix = c.method === 'MOBILE_MONEY' ? (c.network === 'AIRTEL_MONEY' ? 'AM' : 'MP') : c.method === 'CARD' ? 'BK' : 'IN';
  const id = gatewayTxnId ?? txnId(prefix);
  const reference =
    c.method === 'MOBILE_MONEY'
      ? `${NETWORK_LABEL[c.network!]} · ${c.gateway === 'PAWAPAY' ? 'pawaPay ' : ''}${id}`
      : c.method === 'CARD'
        ? `Bank ****${c.accountLast4} · ${id}`
        : `${c.insurer} · member ${c.memberId} · approval ${id}`;

  try {
    await billingService.recordPayment(c.invoiceId, c.initiatedBy, {
      amount: c.amount,
      method: c.method,
      reference,
    });
  } catch (err) {
    logger.warn({ err, chargeId: c.id }, '[smart-pay] Could not record the payment');
    c.status = 'FAILED';
    c.failureReason = err instanceof Error ? err.message : 'Could not record the payment';
    return;
  }

  c.status = 'SUCCESS';
  c.transactionId = id;
  const at = when(c.respondedAt);
  c.message =
    c.method === 'MOBILE_MONEY'
      ? `${id} Confirmed. You have paid ${kwacha(c.amount)} to ${HOSPITAL} on ${at}. Thank you for using ${NETWORK_LABEL[c.network!]}.`
      : c.method === 'CARD'
        ? `Bank alert: ${kwacha(c.amount)} debited from account ****${c.accountLast4} to ${HOSPITAL} on ${at}. Ref ${id}.`
        : `${c.insurer}: claim of ${kwacha(c.amount)} for member ${c.memberId} approved on ${at}. Approval code ${id}.`;
}

export async function createCharge(actor: AuthenticatedUser, input: CreateChargeInput) {
  if (actor.role !== 'ADMIN' && actor.role !== 'RECEPTIONIST') {
    throw new ForbiddenError('Only reception or admin staff can request a payment');
  }
  sweep();

  const invoice = await billingService.getInvoiceWithItems(input.invoiceId);
  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    throw new BadRequestError('This invoice cannot accept a new payment', 'INVALID_STATUS');
  }
  const remaining = Number(invoice.totalAmount) - Number(invoice.amountPaid);
  if (input.amount > remaining + 0.01) {
    throw new BadRequestError(`Amount ${input.amount} exceeds the remaining balance of ${remaining.toFixed(2)}`, 'OVERPAYMENT');
  }

  const [patient] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, invoice.patientId))
    .limit(1);
  const c: Charge = {
    id: randomUUID(),
    invoiceId: input.invoiceId,
    patientName: `${patient?.firstName ?? ''} ${patient?.lastName ?? ''}`.trim(),
    amount: Number(input.amount.toFixed(2)),
    method: input.method,
    network: input.method === 'MOBILE_MONEY' ? input.network : undefined,
    phone: input.phone ? phoneKey(input.phone) : undefined,
    accountLast4: input.accountNumber ? input.accountNumber.replace(/\D/g, '').slice(-4) : undefined,
    insurer: input.method === 'INSURANCE' ? input.insurer : undefined,
    memberId: input.method === 'INSURANCE' ? input.memberId : undefined,
    status: 'PENDING',
    createdAt: Date.now(),
    initiatedBy: actor,
  };
  charges.set(c.id, c);

  if (c.method === 'INSURANCE') {
    // The insurer "reviews" the claim and approves it after a few seconds.
    setTimeout(() => void settle(c, { approve: true }), INSURER_DELAY_MS);
  }

  return publicView(c);
}

export function getCharge(id: string) {
  sweep();
  const c = charges.get(id);
  if (!c) throw new NotFoundError('Payment request not found or expired');
  return publicView(c);
}

/** The patient-phone screen polls this with its own phone number. */
export function listPromptsForPhone(phone: string) {
  sweep();
  const key = phoneKey(phone);
  if (key.length < 9) throw new BadRequestError('Enter a valid phone number');
  return [...charges.values()]
    .filter((c) => c.phone === key && c.method !== 'INSURANCE')
    .filter((c) => c.status === 'PENDING' || Date.now() - (c.respondedAt ?? 0) < 10 * 60 * 1000)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(promptView);
}

export async function respondToPrompt(id: string, input: RespondInput) {
  sweep();
  const c = charges.get(id);
  if (!c || c.phone !== phoneKey(input.phone)) throw new NotFoundError('Payment request not found or expired');
  if (c.status !== 'PENDING' || c.processing) return promptView(c);
  if (input.approve && !input.pin) throw new BadRequestError('Enter your 4-digit PIN');

  if (input.approve && c.method === 'MOBILE_MONEY' && pawapayEnabled()) {
    await sendToPawapay(c);
    return promptView(c);
  }

  await settle(c, { approve: input.approve });
  return promptView(c);
}

/**
 * The patient approved: hand the payment to pawaPay and follow it until
 * pawaPay says COMPLETED or FAILED (checked every 3 s for up to 2 min).
 */
async function sendToPawapay(c: Charge) {
  c.gateway = 'PAWAPAY';
  c.processing = true;
  c.message = `Processing your payment of ${kwacha(c.amount)} with ${NETWORK_LABEL[c.network!]}…`;
  try {
    const started = await initiateDeposit({
      depositId: c.id,
      amount: c.amount,
      phone9: c.phone!,
      network: c.network!,
      reference: `INV-${c.invoiceId.slice(0, 8)}`,
    });
    if (started.status !== 'ACCEPTED' && started.status !== 'DUPLICATE_IGNORED') {
      await settle(c, { approve: false, reason: started.failureMessage ?? 'The mobile money network rejected the payment' });
      return;
    }
  } catch (err) {
    logger.warn({ err, chargeId: c.id }, '[smart-pay] pawaPay deposit could not be started');
    await settle(c, { approve: false, reason: 'Could not reach the payment gateway. Please try again.' });
    return;
  }

  const deadline = Date.now() + 2 * 60 * 1000;
  const follow = async () => {
    if (c.status !== 'PENDING') return;
    try {
      const result = await checkDeposit(c.id);
      if (result.status === 'COMPLETED') {
        await settle(c, { approve: true }, result.providerTransactionId || c.id.slice(0, 8).toUpperCase());
        return;
      }
      if (result.status === 'FAILED') {
        await settle(c, { approve: false, reason: result.failureMessage ?? 'The payment was not completed' });
        return;
      }
    } catch (err) {
      logger.warn({ err, chargeId: c.id }, '[smart-pay] pawaPay status check failed');
    }
    if (Date.now() > deadline) {
      await settle(c, { approve: false, reason: 'The mobile money network did not confirm the payment in time' });
      return;
    }
    setTimeout(() => void follow(), 3000);
  };
  setTimeout(() => void follow(), 3000);
}
