import { randomUUID } from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { invoiceItems, invoices, patientProfiles, payments, users } from '../../db/schema';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import { generateReceiptPdf, type ReceiptData } from '../../lib/receipt';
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


export async function createInvoice(actor: AuthenticatedUser, input: CreateInvoiceInput) {
  assertCanManageBilling(actor);

  await getPatientOwner(input.patientId); // 404 if the patient doesn't exist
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
  assertCanManageBilling(actor);
  return getInvoiceWithItems(id);
}

export async function listInvoices(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListInvoicesQuery, 'status' | 'patientId'>,
) {
  const conditions = [];

  assertCanManageBilling(actor);
  if (filters.patientId) conditions.push(eq(invoices.patientId, filters.patientId));

  if (filters.status) conditions.push(eq(invoices.status, filters.status));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        invoice: invoices,
        patientFirstName: users.firstName,
        patientLastName: users.lastName,
        patientPhone: users.phone,
      })
      .from(invoices)
      .leftJoin(patientProfiles, eq(invoices.patientId, patientProfiles.id))
      .leftJoin(users, eq(patientProfiles.userId, users.id))
      .where(whereClause)
      .orderBy(desc(invoices.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(invoices).where(whereClause),
  ]);

  const data = rows.map((r) => ({
    ...r.invoice,
    patient: { firstName: r.patientFirstName, lastName: r.patientLastName, phone: r.patientPhone },
  }));
  return { data, meta: buildMeta(pagination, count) };
}

/**
 * Reception records money the patient has paid at the desk: cash, card,
 * insurance, or mobile money sent to the hospital's till number (with the
 * transaction ID from the confirmation SMS as the reference). Updates the
 * invoice's amount paid and status in the same transaction.
 */
export async function recordPayment(invoiceId: string, actor: AuthenticatedUser, input: RecordPaymentInput) {
  assertCanManageBilling(actor);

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
      receivedByUserId: actor.id,
    });

    await tx
      .update(invoices)
      .set({ amountPaid: newAmountPaid.toFixed(2), status: newStatus, updatedAt: new Date() })
      .where(eq(invoices.id, invoiceId));
  });

  return getInvoiceWithItems(invoiceId);
}

/**
 * Assembles the data needed for a payment's PDF receipt and renders it.
 * Reception or admin staff download it to print or send to the patient.
 */
export async function generatePaymentReceipt(
  invoiceId: string,
  paymentId: string,
  actor: AuthenticatedUser,
): Promise<{ pdf: Buffer; fileName: string }> {
  const invoice = await getInvoiceRow(invoiceId);
  assertCanManageBilling(actor);
  const patientOwner = await getPatientOwner(invoice.patientId);

  const [payment] = await db
    .select({
      id: payments.id,
      amount: payments.amount,
      method: payments.method,
      reference: payments.reference,
      paidAt: payments.paidAt,
      receivedByFirstName: users.firstName,
      receivedByLastName: users.lastName,
    })
    .from(payments)
    .innerJoin(users, eq(payments.receivedByUserId, users.id))
    .where(and(eq(payments.id, paymentId), eq(payments.invoiceId, invoiceId)))
    .limit(1);

  if (!payment) {
    throw new NotFoundError('Payment not found on this invoice');
  }

  const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));

  const receiptData: ReceiptData = {
    receiptNumber: payment.id,
    invoiceId,
    paidAt: payment.paidAt,
    amount: payment.amount,
    method: payment.method,
    reference: payment.reference,
    patientName: `${patientOwner.firstName} ${patientOwner.lastName}`,
    receivedByName: `${payment.receivedByFirstName} ${payment.receivedByLastName}`,
    invoiceTotal: invoice.totalAmount,
    invoiceAmountPaid: invoice.amountPaid,
    invoiceStatus: invoice.status,
    items: items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount: item.amount,
    })),
  };

  const pdf = await generateReceiptPdf(receiptData);
  return { pdf, fileName: `receipt-${payment.id}.pdf` };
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