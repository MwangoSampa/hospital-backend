import { mysqlTable, varchar, decimal, int, text, timestamp, mysqlEnum, index } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { triagePriorityValues, queueStatusValues } from './enums';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';
import { appointments } from './appointments';
import { users } from './users';

/**
 * One triage assessment = the vital signs and complaint captured when a
 * patient arrives at the hospital, plus the queue priority the system
 * computed from them (see modules/triage/triagePriority.ts).
 */
export const triageRecords = mysqlTable('triage_records', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  temperature: decimal('temperature', { precision: 5, scale: 2 }),
  bloodPressure: varchar('blood_pressure', { length: 20 }),
  systolicBloodPressure: int('systolic_bp'),
  diastolicBloodPressure: int('diastolic_bp'),
  heartRate: int('heart_rate'),
  symptoms: text('symptoms'),
  reasonForVisit: text('reason_for_visit'),
  relevantExistingConditions: text('relevant_existing_conditions'),
  priority: mysqlEnum('priority', triagePriorityValues).notNull().default('NORMAL'),
  // Human-readable reasons the priority was raised, e.g. "Heart rate 135 bpm".
  priorityReasons: text('priority_reasons'),
  recordedByUserId: refColumn('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

/**
 * The live waiting line, from reception through consultation.
 * WAITING -> CALLED -> IN_CONSULTATION -> COMPLETED (or CANCELLED).
 */
export const patientQueue = mysqlTable(
  'patient_queue',
  {
    id: idColumn(),
    patientId: refColumn('patient_id')
      .notNull()
      .references(() => patientProfiles.id, { onDelete: 'cascade' }),
    triageId: refColumn('triage_id').references(() => triageRecords.id, { onDelete: 'set null' }),
    appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    // The doctor who called / is seeing the patient (null while waiting).
    doctorId: refColumn('doctor_id').references(() => doctorProfiles.id, { onDelete: 'set null' }),
    // Daily ticket number shown to the patient ("You are number 7").
    queueNumber: int('queue_number').notNull().default(0),
    priority: mysqlEnum('priority', triagePriorityValues).notNull().default('NORMAL'),
    status: mysqlEnum('status', queueStatusValues).notNull().default('WAITING'),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
    calledAt: timestamp('called_at'),
    consultationStartedAt: timestamp('consultation_started_at'),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('patient_queue_status_idx').on(table.status)],
);
