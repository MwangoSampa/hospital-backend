import { mysqlTable, varchar, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { genderValues } from './enums';
import { users } from './users';

export const patientProfiles = mysqlTable('patient_profiles', {
  id: idColumn(),
  userId: refColumn('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  // Encrypted at rest (AES-256-GCM, see src/lib/encryption.ts) - stored as
  // ciphertext, so these are no longer plain SQL `date`/`varchar` values
  // and are wider than the plaintext to fit [iv][authTag][ciphertext] in
  // base64. Always read/write these through patients.service.ts /
  // auth.service.ts, never directly, or they'll come out as gibberish.
  dateOfBirth: varchar('date_of_birth', { length: 100 }).notNull(),
  gender: mysqlEnum('gender', genderValues).notNull(),
  address: varchar('address', { length: 500 }),
  emergencyContactName: varchar('emergency_contact_name', { length: 150 }),
  emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),
  bloodGroup: varchar('blood_group', { length: 5 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});