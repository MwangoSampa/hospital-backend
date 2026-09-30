import { mysqlTable, varchar, decimal, int, text, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { triagePriorityValues, queueStatusValues } from './enums';
import { patientProfiles } from './patients';
import { appointments } from './appointments';

export const triageRecords = mysqlTable('triage_records', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  temperature: decimal('temperature', { precision: 5, scale: 2 }),
  bloodPressure: varchar('blood_pressure', { length: 20 }),
  heartRate: int('heart_rate'),
  symptoms: text('symptoms'),
  reasonForVisit: text('reason_for_visit'),
  relevantExistingConditions: text('relevant_existing_conditions'),
  priority: mysqlEnum('priority', triagePriorityValues).notNull().default('NORMAL'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const patientQueue = mysqlTable('patient_queue', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  triageId: refColumn('triage_id').references(() => triageRecords.id, { onDelete: 'set null' }),
  status: mysqlEnum('status', queueStatusValues).notNull().default('WAITING'),
  joinedAt: timestamp('joined_at').notNull().defaultNow(),
  calledAt: timestamp('called_at'),
  completedAt: timestamp('completed_at'),
});
