import { randomUUID } from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { invoiceItems, invoices, patientProfiles, payments, users } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { dispatchNotification } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreateInvoiceInput, ListInvoicesQuery, RecordPaymentInput } from './billing.schema';

const STAFF_WHO_MANAGE_BILLING = ['ADMIN', 'RECEPTIONIST'] as const;

function assertCanManageBilling(actor: AuthenticatedUser): void {
  if (!STAFF_WHO_MANAGE_BILLING.includes(actor.role as (typeof STAFF_WHO_MANAGE_BILLING)[number])) {
    throw new ForbiddenError('Only reception or admin staff can manage billing');
  }
}

async function getPatientOwner(patientId: string) {
  const [row] = await db
    .select({ userId: patientProfiles.userId, email: users.email, firstName: users.firstName, lastName: users.lastName })
    .from(patientProfiles)
    .innerJoin(users, eq(patientProfiles.userId, users.id))
    .where(eq(patientProfiles.id, patientId))
    .limit(1);
  if (!row) {
    throw new NotFoundError('Patient not found');
  }
  return row;
}

async function getInvoiceRow(id: string) {
  const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!invoice) {
    throw new NotFoundError('Invoice not found');
  }
  return invoice;
}

function assertCanViewInvoice(patientOwnUserId: string, actor: AuthenticatedUser): void {
  if (actor.role === 'ADMIN' || actor.role === 'RECEPTIONIST') return;
  if (actor.role === 'PATIENT' && patientOwnUserId === actor.id) return;
  throw new ForbiddenError('You do not have access to this invoice');
}

export async function createInvoice(actor: AuthenticatedUser, input: CreateInvoiceInput) {
  assertCanManageBilling(actor);

  const patientOwner = await getPatientOwner(input.patientId);
  const totalAmount = input.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

  const invoiceId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(invoices).values({
      id: invoiceId,
      patientId: input.patientId,
      appointmentId: input.appointmentId,
      totalAmount: totalAmount.toFixed(2),
      issuedByUserId: actor.id,
      notes: input.notes,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
    });

    await tx.insert(invoiceItems).values(
      input.items.map((item) => ({
        id: randomUUID(),
        invoiceId,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toFixed(2),
        amount: (item.quantity * item.unitPrice).toFixed(2),
      })),
    );
  });

  await dispatchNotification({
    userId: patientOwner.userId,
    type: 'GENERAL',
    title: 'New invoice issued',
    message: `An invoice for ${totalAmount.toFixed(2)} has been issued to your account.`,
    email: {
      to: patientOwner.email,
      subject: 'New invoice from your hospital visit',
      html: `<p>Hi ${patientOwner.firstName},</p><p>An invoice totaling <strong>${totalAmount.toFixed(2)}</strong> has been issued. You can view the breakdown and pay from your patient portal.</p>`,
      text: `Hi ${patientOwner.firstName}, an invoice totaling ${totalAmount.toFixed(2)} has been issued to your account.`,
    },
  });

  return getInvoiceWithItems(invoiceId);
}

export async function getInvoiceWithItems(id: string) {
  const invoice = await getInvoiceRow(id);
  const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id));
  const paymentRows = await db
    .select()
    .from(payments)
    .where(eq(payments.invoiceId, id))
    .orderBy(desc(payments.paidAt));
  return { ...invoice, items, payments: paymentRows };
}

export async function getInvoice(id: string, actor: AuthenticatedUser) {
  const invoice = await getInvoiceRow(id);
  const patientOwner = await getPatientOwner(invoice.patientId);
  assertCanViewInvoice(patientOwner.userId, actor);
  return getInvoiceWithItems(id);
}

export async function listInvoices(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListInvoicesQuery, 'status' | 'patientId'>,
) {
  const conditions = [];

  if (actor.role === 'PATIENT') {
    const [profile] = await db
      .select({ id: patientProfiles.id })
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, actor.id))
      .limit(1);
    if (!profile) throw new NotFoundError('Patient profile not found');
    conditions.push(eq(invoices.patientId, profile.id));
  } else {
    assertCanManageBilling(actor);
    if (filters.patientId) conditions.push(eq(invoices.patientId, filters.patientId));
  }

  if (filters.status) conditions.push(eq(invoices.status, filters.status));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(whereClause)
      .orderBy(desc(invoices.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(invoices).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

/**
 * The actual work of recording a payment against an invoice: inserting
 * the payment row, updating the invoice's amountPaid/status, and
 * notifying the patient once it's fully paid. Pulled out on its own so
 * it can be reused by the payment-requests module (mobile money
 * simulation), where the person confirming the payment is the PATIENT,
 * not the staff member who is credited as having "received" it.
 */
export async function applyPaymentToInvoice(
  invoiceId: string,
  input: RecordPaymentInput,
  receivedByUserId: string,
) {
  const invoice = await getInvoiceRow(invoiceId);
  if (invoice.status === 'CANCELLED') {
    throw new BadRequestError('Cannot record a payment against a cancelled invoice', 'INVALID_STATUS');
  }
  if (invoice.status === 'PAID') {
    throw new BadRequestError('This invoice is already fully paid', 'INVALID_STATUS');
  }

  const remaining = Number(invoice.totalAmount) - Number(invoice.amountPaid);
  if (input.amount > remaining + 0.01) {
    throw new BadRequestError(
      `Payment of ${input.amount} exceeds the remaining balance of ${remaining.toFixed(2)}`,
      'OVERPAYMENT',
    );
  }

  const newAmountPaid = Number(invoice.amountPaid) + input.amount;
  const newStatus = newAmountPaid >= Number(invoice.totalAmount) - 0.01 ? 'PAID' : 'PARTIALLY_PAID';

  await db.transaction(async (tx) => {
    await tx.insert(payments).values({
      id: randomUUID(),
      invoiceId,
      amount: input.amount.toFixed(2),
      method: input.method,
      reference: input.reference,
      receivedByUserId,
    });

    await tx
      .update(invoices)
      .set({ amountPaid: newAmountPaid.toFixed(2), status: newStatus, updatedAt: new Date() })
      .where(eq(invoices.id, invoiceId));
  });

  if (newStatus === 'PAID') {
    const patientOwner = await getPatientOwner(invoice.patientId);
    await dispatchNotification({
      userId: patientOwner.userId,
      type: 'GENERAL',
      title: 'Invoice fully paid',
      message: `Your invoice of ${invoice.totalAmount} has been paid in full. Thank you.`,
    });
  }

  return getInvoiceWithItems(invoiceId);
}

export async function recordPayment(invoiceId: string, actor: AuthenticatedUser, input: RecordPaymentInput) {
  assertCanManageBilling(actor);
  return applyPaymentToInvoice(invoiceId, input, actor.id);
}

export async function cancelInvoice(id: string, actor: AuthenticatedUser) {
  assertCanManageBilling(actor);
  const invoice = await getInvoiceRow(id);
  if (invoice.status === 'PAID') {
    throw new BadRequestError('Cannot cancel an invoice that has already been paid', 'INVALID_STATUS');
  }

  await db
    .update(invoices)
    .set({ status: 'CANCELLED', updatedAt: new Date() })
    .where(eq(invoices.id, id));

  return getInvoiceWithItems(id);
}