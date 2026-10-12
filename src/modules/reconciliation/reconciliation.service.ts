// src/modules/reconciliation/reconciliation.service.ts
//
// Backs the admin "reconciliation" screen: a transaction-level view of
// money that has actually landed (the `payments` table - cash, card,
// mobile money, insurance) alongside the mobile money *attempts* that
// may or may not have turned into one (`payment_requests`). The two are
// deliberately kept separate rather than merged into one list: a
// successful payment_request always has a matching payment row (see
// paymentRequests.service.ts's resolvePaymentRequest), but a FAILED or
// stuck PENDING one never does, and reconciliation's whole job is
// surfacing exactly that gap.
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { db } from '../../db/client';
import { invoices, patientProfiles, paymentRequests, payments, users } from '../../db/schema';

const receivedByUsers = alias(users, 'received_by_users');
import type {
  ReconciliationPaymentRequestsQuery,
  ReconciliationPaymentsQuery,
  ReconciliationRangeQuery,
} from './reconciliation.schema';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';

// A mobile money request that's been sitting in PENDING for longer than
// this is almost certainly abandoned (patient never entered their PIN,
// or Africa's Talking's callback never arrived) rather than genuinely
// still in flight - worth an admin's attention either way.
const STUCK_PENDING_THRESHOLD_MS = 15 * 60 * 1000;

function dateRange(range: ReconciliationRangeQuery): { from: Date; to: Date } {
  const to = range.to ? new Date(range.to) : new Date();
  const from = range.from ? new Date(range.from) : new Date(to.getTime() - 24 * 60 * 60 * 1000);
  return { from, to };
}

export async function getReconciliationSummary(range: ReconciliationRangeQuery) {
  const { from, to } = dateRange(range);

  const paymentTotalsByMethod = await db
    .select({
      method: payments.method,
      total: sql<string>`coalesce(sum(${payments.amount}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(payments)
    .where(and(gte(payments.paidAt, from), lte(payments.paidAt, to)))
    .groupBy(payments.method);

  const totalCollected = paymentTotalsByMethod.reduce((sum, row) => sum + Number(row.total), 0);

  const requestCountsByStatus = await db
    .select({
      status: paymentRequests.status,
      total: sql<string>`coalesce(sum(${paymentRequests.amount}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(paymentRequests)
    .where(and(gte(paymentRequests.createdAt, from), lte(paymentRequests.createdAt, to)))
    .groupBy(paymentRequests.status);

  const [{ stuckCount }] = await db
    .select({ stuckCount: sql<number>`count(*)` })
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.status, 'PENDING'),
        lte(paymentRequests.createdAt, new Date(Date.now() - STUCK_PENDING_THRESHOLD_MS)),
      ),
    );

  return {
    range: { from: from.toISOString(), to: to.toISOString() },
    payments: {
      totalCollected,
      byMethod: paymentTotalsByMethod.map((row) => ({
        method: row.method,
        total: Number(row.total),
        count: Number(row.count),
      })),
    },
    paymentRequests: {
      byStatus: requestCountsByStatus.map((row) => ({
        status: row.status,
        total: Number(row.total),
        count: Number(row.count),
      })),
      stuckPendingCount: Number(stuckCount),
    },
  };
}

export async function listPayments(query: ReconciliationPaymentsQuery) {
  const { from, to } = dateRange(query);
  const pagination: PaginationQuery = { page: query.page, limit: query.limit };

  const conditions = [gte(payments.paidAt, from), lte(payments.paidAt, to)];
  if (query.method) conditions.push(eq(payments.method, query.method));
  const whereClause = and(...conditions);

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        id: payments.id,
        invoiceId: payments.invoiceId,
        amount: payments.amount,
        method: payments.method,
        reference: payments.reference,
        paidAt: payments.paidAt,
        patientFirstName: users.firstName,
        patientLastName: users.lastName,
        receivedByFirstName: receivedByUsers.firstName,
        receivedByLastName: receivedByUsers.lastName,
      })
      .from(payments)
      .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
      .innerJoin(patientProfiles, eq(invoices.patientId, patientProfiles.id))
      .innerJoin(users, eq(patientProfiles.userId, users.id))
      .innerJoin(receivedByUsers, eq(receivedByUsers.id, payments.receivedByUserId))
      .where(whereClause)
      .orderBy(desc(payments.paidAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(payments).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function listPaymentRequests(query: ReconciliationPaymentRequestsQuery) {
  const { from, to } = dateRange(query);
  const pagination: PaginationQuery = { page: query.page, limit: query.limit };

  const conditions = [gte(paymentRequests.createdAt, from), lte(paymentRequests.createdAt, to)];
  if (query.status) conditions.push(eq(paymentRequests.status, query.status));
  const whereClause = and(...conditions);

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        id: paymentRequests.id,
        invoiceId: paymentRequests.invoiceId,
        phone: paymentRequests.phone,
        provider: paymentRequests.provider,
        amount: paymentRequests.amount,
        status: paymentRequests.status,
        checkoutRequestId: paymentRequests.checkoutRequestId,
        failureReason: paymentRequests.failureReason,
        createdAt: paymentRequests.createdAt,
        respondedAt: paymentRequests.respondedAt,
        patientFirstName: users.firstName,
        patientLastName: users.lastName,
      })
      .from(paymentRequests)
      .innerJoin(patientProfiles, eq(paymentRequests.patientId, patientProfiles.id))
      .innerJoin(users, eq(patientProfiles.userId, users.id))
      .where(whereClause)
      .orderBy(desc(paymentRequests.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(paymentRequests).where(whereClause),
  ]);

  const stuckCutoff = Date.now() - STUCK_PENDING_THRESHOLD_MS;
  return {
    data: rows.map((row) => ({
      ...row,
      stuck: row.status === 'PENDING' && row.createdAt.getTime() <= stuckCutoff,
    })),
    meta: buildMeta(pagination, count),
  };
}
