import { mysqlTable, varchar, int, decimal, boolean, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { labOrderStatusValues } from './enums';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';
import { appointments } from './appointments';
import { users } from './users';

export const labTests = mysqlTable('lab_tests', {
  id: idColumn(),
  name: varchar('name', { length: 200 }).notNull(),
  description: varchar('description', { length: 500 }),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  turnaroundHours: int('turnaround_hours').notNull().default(24),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const labOrders = mysqlTable('lab_orders', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  status: mysqlEnum('status', labOrderStatusValues).notNull().default('REQUESTED'),
  orderedAt: timestamp('ordered_at').notNull().defaultNow(),
  sampleCollectedAt: timestamp('sample_collected_at'),
  completedAt: timestamp('completed_at'),
  recordedByUserId: refColumn('recorded_by_user_id').references(() => users.id),
  notes: varchar('notes', { length: 500 }),
  reportFileUrl: varchar('report_file_url', { length: 500 }),
});

export const labOrderItems = mysqlTable('lab_order_items', {
  id: idColumn(),
  labOrderId: refColumn('lab_order_id')
    .notNull()
    .references(() => labOrders.id, { onDelete: 'cascade' }),
  labTestId: refColumn('lab_test_id')
    .notNull()
    .references(() => labTests.id),
  resultValue: varchar('result_value', { length: 500 }),
  resultNotes: varchar('result_notes', { length: 500 }),
});