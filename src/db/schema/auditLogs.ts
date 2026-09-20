import { mysqlTable, varchar, json, timestamp, mysqlEnum, index } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { auditActionValues } from './enums';
import { users } from './users';

/**
 * Who touched what, and when. Every read/write of a sensitive record
 * (patient profiles first, more modules can log here over time) writes
 * one row here. actorUserId is nullable and onDelete 'set null' so a
 * deleted account never takes its own audit history down with it -
 * that history is often exactly what you need to keep.
 */
export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: idColumn(),
    actorUserId: refColumn('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: varchar('actor_role', { length: 30 }),
    action: mysqlEnum('action', auditActionValues).notNull(),
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: varchar('entity_id', { length: 36 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('audit_logs_actor_idx').on(table.actorUserId),
    index('audit_logs_created_at_idx').on(table.createdAt),
  ],
);
