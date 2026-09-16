import { mysqlTable, varchar, text, timestamp, int, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { appointmentStatusValues, userRoleValues } from './enums';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';

export const appointments = mysqlTable('appointments', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id, { onDelete: 'cascade' }),
  scheduledAt: timestamp('scheduled_at').notNull(),
  durationMinutes: int('duration_minutes').notNull().default(30),
  status: mysqlEnum('status', appointmentStatusValues).notNull().default('SCHEDULED'),
  reason: varchar('reason', { length: 500 }),
  notes: text('notes'),
  cancelledAt: timestamp('cancelled_at'),
  cancelledByRole: mysqlEnum('cancelled_by_role', userRoleValues),
  cancellationReason: varchar('cancellation_reason', { length: 500 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});