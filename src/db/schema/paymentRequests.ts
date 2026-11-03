// Not used by this (research) version of the app. The table stays in the
// schema because the database is shared with the full version
// (hospital-backend-full), whose mobile money PIN demo stores its requests
// here; leaving it out would let a schema push drop that data.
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
    // Payment reference. Not set for new requests (the patient approves
    // in the app); older rows may hold a value, so the column stays.
    checkoutRequestId: varchar('checkout_request_id', { length: 100 }),
    // Set when status becomes FAILED, e.g. the patient tapped Cancel or
    // an admin marked a stuck request as failed.
    failureReason: varchar('failure_reason', { length: 255 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    respondedAt: timestamp('responded_at'),
  },
  (table) => [index('payment_requests_checkout_request_id_idx').on(table.checkoutRequestId)],
);