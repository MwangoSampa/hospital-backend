import { mysqlTable, varchar, int, decimal, boolean, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { prescriptionStatusValues } from './enums';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';
import { appointments } from './appointments';
import { users } from './users';

export const medications = mysqlTable('medications', {
  id: idColumn(),
  name: varchar('name', { length: 200 }).notNull(),
  genericName: varchar('generic_name', { length: 200 }),
  dosageForm: varchar('dosage_form', { length: 100 }), // e.g. "tablet", "syrup"
  strength: varchar('strength', { length: 100 }), // e.g. "500mg"
  category: varchar('category', { length: 100 }),
  batchNumber: varchar('batch_number', { length: 100 }),
  expiryDate: timestamp('expiry_date'),
  unitPrice: decimal('unit_price', { precision: 10, scale: 2 }).notNull(),
  stockQuantity: int('stock_quantity').notNull().default(0),
  reorderLevel: int('reorder_level').notNull().default(10),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const prescriptions = mysqlTable('prescriptions', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  status: mysqlEnum('status', prescriptionStatusValues).notNull().default('PENDING'),
  notes: varchar('notes', { length: 500 }),
  dispensedByUserId: refColumn('dispensed_by_user_id').references(() => users.id),
  dispensedAt: timestamp('dispensed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const prescriptionItems = mysqlTable('prescription_items', {
  id: idColumn(),
  prescriptionId: refColumn('prescription_id')
    .notNull()
    .references(() => prescriptions.id, { onDelete: 'cascade' }),
  medicationId: refColumn('medication_id')
    .notNull()
    .references(() => medications.id),
  quantity: int('quantity').notNull(),
  // How much of `quantity` the pharmacy has actually handed over so far.
  // Less than `quantity` means the prescription was only partly dispensed
  // (e.g. the pharmacy ran short) and the rest is still owed.
  dispensedQuantity: int('dispensed_quantity').notNull().default(0),
  dosageInstructions: varchar('dosage_instructions', { length: 300 }),
});