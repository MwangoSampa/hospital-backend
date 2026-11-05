import { randomUUID } from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications, notificationDeliveries, users } from '../../db/schema';
import { notificationTypeValues } from '../../db/schema/enums';
import { NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import type { AuthenticatedUser } from '../auth/auth.types';

type NotificationType = (typeof notificationTypeValues)[number];

interface DispatchNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
}

/**
 * The single entry point every other module calls when something happens
 * that a user should be told about. Creates an in-app notification, which
 * the user sees in the app's notifications list.
 */
export async function dispatchNotification(input: DispatchNotificationInput): Promise<void> {
  const notificationId = randomUUID();

  await db.insert(notifications).values({
    id: notificationId,
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
  });

  await db.insert(notificationDeliveries).values({
    id: randomUUID(),
    notificationId,
    channel: 'IN_APP',
    status: 'SENT',
    sentAt: new Date(),
  });
}

/**
 * Tells every active staff member with one of these roles, e.g. all
 * doctors when a new patient joins the queue. Failures are logged by the
 * caller's error handling only; a notification must never block the
 * action that caused it.
 */
export async function notifyRoles(
  roles: AuthenticatedUser['role'][],
  input: Omit<DispatchNotificationInput, 'userId'>,
  exceptUserId?: string,
): Promise<void> {
  const rows = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.isActive, true));
  const targets = rows.filter((u) => roles.includes(u.role) && u.id !== exceptUserId);
  for (const u of targets) {
    await dispatchNotification({ ...input, userId: u.id });
  }
}

export async function listNotifications(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: { unreadOnly?: boolean },
) {
  const conditions = [eq(notifications.userId, actor.id)];
  if (filters.unreadOnly) conditions.push(eq(notifications.isRead, false));
  const whereClause = and(...conditions);

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(whereClause)
      .orderBy(desc(notifications.createdAt))
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(notifications).where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function markAsRead(id: string, actor: AuthenticatedUser) {
  const [existing] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
  if (!existing) {
    throw new NotFoundError('Notification not found');
  }
  if (existing.userId !== actor.id) {
    throw new ForbiddenError('You do not have access to this notification');
  }

  await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
  return { ...existing, isRead: true };
}