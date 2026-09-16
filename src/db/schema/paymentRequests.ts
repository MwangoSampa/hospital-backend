import { mysqlTable, varchar, decimal, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { mobileMoneyProviderValues, paymentRequestStatusValues } from './enums';
import { invoices } from './billing';
import { patientProfiles } from './patients';
import { users } from './users';

export const paymentRequests = mysqlTable('payment_requests', {
  id: idColumn(),
  invoiceId: refColumn('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  initiatedByUserId: refColumn('initiated_by_user_id')
    .notNull()
    .references(() => users.id),
  phone: varchar('phone', { length: 20 }).notNull(),
  provider: mysqlEnum('provider', mobileMoneyProviderValues).notNull(),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  status: mysqlEnum('status', paymentRequestStatusValues).notNull().default('PENDING'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  respondedAt: timestamp('responded_at'),
});