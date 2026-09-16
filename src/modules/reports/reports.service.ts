import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { appointments, invoices, medications, labOrders, users } from '../../db/schema';
import type { DateRangeQuery, RegistrationsQuery } from './reports.schema';

export async function appointmentsSummary(range: DateRangeQuery) {
  const conditions = [];
  if (range.from) conditions.push(gte(appointments.scheduledAt, new Date(range.from)));
  if (range.to) conditions.push(lte(appointments.scheduledAt, new Date(range.to)));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({ status: appointments.status, count: sql<number>`count(*)` })
    .from(appointments)
    .where(whereClause)
    .groupBy(appointments.status);

  const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
  return { total, byStatus: rows.map((r) => ({ status: r.status, count: Number(r.count) })) };
}

export async function revenueSummary(range: DateRangeQuery) {
  const conditions = [];
  if (range.from) conditions.push(gte(invoices.createdAt, new Date(range.from)));
  if (range.to) conditions.push(lte(invoices.createdAt, new Date(range.to)));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [totals] = await db
    .select({
      totalBilled: sql<string>`coalesce(sum(${invoices.totalAmount}), 0)`,
      totalCollected: sql<string>`coalesce(sum(${invoices.amountPaid}), 0)`,
      invoiceCount: sql<number>`count(*)`,
    })
    .from(invoices)
    .where(whereClause);

  return {
    totalBilled: Number(totals.totalBilled),
    totalCollected: Number(totals.totalCollected),
    outstanding: Number(totals.totalBilled) - Number(totals.totalCollected),
    invoiceCount: Number(totals.invoiceCount),
  };
}

export async function pharmacyStockSummary() {
  const [totals] = await db
    .select({
      totalMedications: sql<number>`count(*)`,
      lowStockCount: sql<number>`sum(case when ${medications.stockQuantity} <= ${medications.reorderLevel} then 1 else 0 end)`,
    })
    .from(medications)
    .where(eq(medications.isActive, true));

  const lowStockItems = await db
    .select({
      id: medications.id,
      name: medications.name,
      stockQuantity: medications.stockQuantity,
      reorderLevel: medications.reorderLevel,
    })
    .from(medications)
    .where(and(eq(medications.isActive, true), sql`${medications.stockQuantity} <= ${medications.reorderLevel}`));

  return {
    totalMedications: Number(totals.totalMedications),
    lowStockCount: Number(totals.lowStockCount),
    lowStockItems,
  };
}

export async function labTurnaroundSummary(range: DateRangeQuery) {
  const conditions = [sql`${labOrders.completedAt} is not null`];
  if (range.from) conditions.push(sql`${labOrders.orderedAt} >= ${new Date(range.from)}`);
  if (range.to) conditions.push(sql`${labOrders.orderedAt} <= ${new Date(range.to)}`);

  const [totals] = await db
    .select({
      completedCount: sql<number>`count(*)`,
      avgTurnaroundHours: sql<string>`coalesce(avg(timestampdiff(hour, ${labOrders.orderedAt}, ${labOrders.completedAt})), 0)`,
    })
    .from(labOrders)
    .where(and(...conditions));

  return {
    completedCount: Number(totals.completedCount),
    averageTurnaroundHours: Number(Number(totals.avgTurnaroundHours).toFixed(1)),
  };
}

export async function patientRegistrationsSummary(query: RegistrationsQuery) {
  const conditions = [eq(users.role, 'PATIENT' as const)];
  if (query.from) conditions.push(gte(users.createdAt, new Date(query.from)));
  if (query.to) conditions.push(lte(users.createdAt, new Date(query.to)));

  const groupFormat = query.groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d';

  const rows = await db
    .select({
      period: sql<string>`date_format(${users.createdAt}, ${groupFormat})`,
      count: sql<number>`count(*)`,
    })
    .from(users)
    .where(and(...conditions))
    .groupBy(sql`date_format(${users.createdAt}, ${groupFormat})`)
    .orderBy(sql`date_format(${users.createdAt}, ${groupFormat})`);

  return { groupBy: query.groupBy, data: rows.map((r) => ({ period: r.period, count: Number(r.count) })) };
}