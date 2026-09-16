import { mysqlTable, varchar, int, decimal, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { invoiceStatusValues, paymentMethodValues } from './enums';
import { patientProfiles } from './patients';
import { appointments } from './appointments';
import { users } from './users';

export const invoices = mysqlTable('invoices', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  totalAmount: decimal('total_amount', { precision: 10, scale: 2 }).notNull(),
  amountPaid: decimal('amount_paid', { precision: 10, scale: 2 }).notNull().default('0.00'),
  status: mysqlEnum('status', invoiceStatusValues).notNull().default('UNPAID'),
  issuedByUserId: refColumn('issued_by_user_id')
    .notNull()
    .references(() => users.id),
  notes: varchar('notes', { length: 500 }),
  dueDate: timestamp('due_date'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const invoiceItems = mysqlTable('invoice_items', {
  id: idColumn(),
  invoiceId: refColumn('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  description: varchar('description', { length: 300 }).notNull(),
  quantity: int('quantity').notNull().default(1),
  unitPrice: decimal('unit_price', { precision: 10, scale: 2 }).notNull(),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
});

export const payments = mysqlTable('payments', {
  id: idColumn(),
  invoiceId: refColumn('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  method: mysqlEnum('method', paymentMethodValues).notNull(),
  reference: varchar('reference', { length: 150 }),
  receivedByUserId: refColumn('received_by_user_id')
    .notNull()
    .references(() => users.id),
  paidAt: timestamp('paid_at').notNull().defaultNow(),
});