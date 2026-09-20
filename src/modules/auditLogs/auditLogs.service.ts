import { randomUUID } from 'crypto';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, users } from '../../db/schema';
import { logger } from '../../config/logger';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ListAuditLogsQuery } from './auditLogs.schema';
import type { auditActionValues } from '../../db/schema/enums';

export type AuditAction = (typeof auditActionValues)[number];

export interface AuditLogEntry {
  /** null for an unauthenticated/system-initiated action */
  actor: Pick<AuthenticatedUser, 'id' | 'role'> | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Writes one audit trail row. Deliberately swallows its own errors -
 * a failure to *log* an action should never block the action itself
 * (e.g. a doctor viewing a chart shouldn't 500 because the audit
 * insert hiccuped). The failure is still logged to the app logger so
 * it doesn't disappear silently.
 */
export async function recordAuditLog(entry: AuditLogEntry): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: randomUUID(),
      actorUserId: entry.actor?.id ?? null,
      actorRole: entry.actor?.role ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      ipAddress: entry.ipAddress ?? null,
      metadata: entry.metadata,
    });
  } catch (error) {
    logger.error({ err: error, entry }, '[audit] Failed to record audit log');
  }
}

export async function listAuditLogs(
  _actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Omit<ListAuditLogsQuery, 'page' | 'limit'>,
) {
  const conditions = [];
  if (filters.entityType) conditions.push(eq(auditLogs.entityType, filters.entityType));
  if (filters.entityId) conditions.push(eq(auditLogs.entityId, filters.entityId));
  if (filters.actorUserId) conditions.push(eq(auditLogs.actorUserId, filters.actorUserId));
  if (filters.action) conditions.push(eq(auditLogs.action, filters.action));
  if (filters.from) conditions.push(gte(auditLogs.createdAt, new Date(filters.from)));
  if (filters.to) conditions.push(lte(auditLogs.createdAt, new Date(filters.to)));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        actorUserId: auditLogs.actorUserId,
        actorRole: auditLogs.actorRole,
        actorFirstName: users.firstName,
        actorLastName: users.lastName,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        ipAddress: auditLogs.ipAddress,
        metadata: auditLogs.metadata,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(auditLogs).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}
