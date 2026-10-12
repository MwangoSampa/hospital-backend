import { mysqlTable, varchar, decimal, timestamp, mysqlEnum, index } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { mobileMoneyProviderValues, paymentRequestStatusValues } from './enums';
import { invoices } from './billing';
import { patientProfiles } from './patients';
import { users } from './users';

export const paymentRequests = mysqlTable(
  'payment_requests',
  {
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
    // Africa's Talking's transactionId for the mobile checkout request
    // (format "ATPid_..."). Null until the checkout call succeeds; this is
    // how the payment callback webhook finds its way back to this row.
    checkoutRequestId: varchar('checkout_request_id', { length: 100 }),
    // Set when status becomes FAILED - either the checkout call itself was
    // rejected, or the callback reported a failure (insufficient balance,
    // user cancelled, etc). Africa's Talking's own description, verbatim.
    failureReason: varchar('failure_reason', { length: 255 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    respondedAt: timestamp('responded_at'),
  },
  (table) => [index('payment_requests_checkout_request_id_idx').on(table.checkoutRequestId)],
);