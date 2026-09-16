import { mysqlTable, varchar, decimal, int, timestamp } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { users } from './users';

export const doctorProfiles = mysqlTable('doctor_profiles', {
  id: idColumn(),
  userId: refColumn('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  specialty: varchar('specialty', { length: 150 }).notNull(),
  licenseNumber: varchar('license_number', { length: 100 }).notNull().unique(),
  bio: varchar('bio', { length: 1000 }),
  consultationFee: decimal('consultation_fee', { precision: 10, scale: 2 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const doctorAvailability = mysqlTable('doctor_availability', {
  id: idColumn(),
  doctorId: refColumn('doctor_id')
    .notNull()
    .references(() => doctorProfiles.id, { onDelete: 'cascade' }),
  // 0 = Sunday, 1 = Monday, ... 6 = Saturday
  dayOfWeek: int('day_of_week').notNull(),
  // Stored as simple "HH:MM" strings, e.g. "09:00" and "17:00"
  startTime: varchar('start_time', { length: 5 }).notNull(),
  endTime: varchar('end_time', { length: 5 }).notNull(),
  slotDurationMinutes: int('slot_duration_minutes').notNull().default(30),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});