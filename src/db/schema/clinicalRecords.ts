import { mysqlTable, text, timestamp, date } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';
import { appointments } from './appointments';

export const clinicalRecords = mysqlTable('clinical_records', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id, { onDelete: 'cascade' }),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  consultationNotes: text('consultation_notes'),
  symptoms: text('symptoms'),
  diagnosis: text('diagnosis'),
  treatmentPlan: text('treatment_plan'),
  allergies: text('allergies'),
  relevantMedicalHistory: text('relevant_medical_history'),
  followUpDate: date('follow_up_date'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});
