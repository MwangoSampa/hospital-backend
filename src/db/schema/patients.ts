import { mysqlTable, varchar, date, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { genderValues } from './enums';
import { users } from './users';

export const patientProfiles = mysqlTable('patient_profiles', {
  id: idColumn(),
  userId: refColumn('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  dateOfBirth: date('date_of_birth', { mode: 'string' }).notNull(),
  gender: mysqlEnum('gender', genderValues).notNull(),
  address: varchar('address', { length: 255 }),
  emergencyContactName: varchar('emergency_contact_name', { length: 150 }),
  emergencyContactPhone: varchar('emergency_contact_phone', { length: 30 }),
  bloodGroup: varchar('blood_group', { length: 5 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});