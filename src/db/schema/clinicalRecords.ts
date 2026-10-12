import { mysqlTable, text, timestamp, date } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { patientProfiles } from './patients';
import { doctorProfiles } from './doctors';
import { appointments } from './appointments';

/**
 * A doctor's consultation note. `internalNote` is for clinical staff only
 * and is never returned to the patient.
 */
export const clinicalRecords = mysqlTable('clinical_records', {
  id: idColumn(),
  patientId: refColumn('patient_id')
    .notNull()
    .references(() => patientProfiles.id, { onDelete: 'cascade' }),
  // No cascade: a patient's medical history must survive even if the
  // doctor's account is later removed (records-retention requirement).
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id),
  appointmentId: refColumn('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
  consultationNotes: text('consultation_notes'),
  symptoms: text('symptoms'),
  diagnosis: text('diagnosis'),
  treatmentPlan: text('treatment_plan'),
  allergies: text('allergies'),
  relevantMedicalHistory: text('relevant_medical_history'),
  internalNote: text('internal_note'),
  followUpDate: date('follow_up_date', { mode: 'string' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});
