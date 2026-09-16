import { mysqlTable, varchar, text, boolean, timestamp, mysqlEnum } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { notificationTypeValues, notificationChannelValues, deliveryStatusValues } from './enums';
import { users } from './users';

// The actual notification content, shown in a patient/doctor's in-app inbox.
export const notifications = mysqlTable('notifications', {
  id: idColumn(),
  userId: refColumn('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: mysqlEnum('type', notificationTypeValues).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// One row per delivery attempt on a given channel (in-app, email, ...).
// Kept separate from `notifications` so a failed email never blocks or
// corrupts the in-app notification itself.
export const notificationDeliveries = mysqlTable('notification_deliveries', {
  id: idColumn(),
  notificationId: refColumn('notification_id')
    .notNull()
    .references(() => notifications.id, { onDelete: 'cascade' }),
  channel: mysqlEnum('channel', notificationChannelValues).notNull(),
  status: mysqlEnum('status', deliveryStatusValues).notNull().default('PENDING'),
  errorMessage: varchar('error_message', { length: 500 }),
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});