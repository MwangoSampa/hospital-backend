import { mysqlTable, varchar, timestamp } from 'drizzle-orm/mysql-core';
import { idColumn, refColumn } from './columns';
import { users } from './users';

export const refreshTokens = mysqlTable('refresh_tokens', {
  id: idColumn(),
  userId: refColumn('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 255 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});