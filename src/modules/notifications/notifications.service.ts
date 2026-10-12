import { randomUUID } from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications, notificationDeliveries, users } from '../../db/schema';
import { notificationTypeValues } from '../../db/schema/enums';
import { sendEmail } from './email.service';
// Uses the shared, safely-degrading SMS wrapper (lib/sms.ts) rather than
// this module's own older sms.service.ts - that older file called the
// Africa's Talking SDK unconditionally at startup and crashed the whole
// server the moment AFRICASTALKING_API_KEY/AFRICASTALKING_USERNAME
// weren't set, instead of just disabling SMS. See sms.ts's own comment.
import { sendSms } from '../../lib/sms';
import { logger } from '../../config/logger';
import { NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import type { AuthenticatedUser } from '../auth/auth.types';

type NotificationType = (typeof notificationTypeValues)[number];

interface DispatchNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  email?: {
    to: string;
    subject: string;
    html: string;
    text: string;
  };
}

/**
 * The single entry point every other module calls when something happens
 * that a user should be told about. Always creates an in-app notification.
 * If an `email` payload is also given, it attempts to send it too. It also
 * always tries an SMS, looked up automatically from the user's phone number
 * on their account - callers don't need to pass anything extra for that.
 * A failed email or SMS is logged and recorded, never thrown, so it can't
 * block whatever action triggered it (e.g. booking an appointment still
 * succeeds even if the SMS provider is briefly down).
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

  if (input.email) {
    const deliveryId = randomUUID();
    await db.insert(notificationDeliveries).values({
      id: deliveryId,
      notificationId,
      channel: 'EMAIL',
      status: 'PENDING',
    });

    try {
      await sendEmail(input.email);
      await db
        .update(notificationDeliveries)
        .set({ status: 'SENT', sentAt: new Date() })
        .where(eq(notificationDeliveries.id, deliveryId));
    } catch (err) {
      logger.error({ err }, 'Failed to send notification email');
      await db
        .update(notificationDeliveries)
        .set({ status: 'FAILED', errorMessage: err instanceof Error ? err.message : 'Unknown error' })
        .where(eq(notificationDeliveries.id, deliveryId));
    }
  }

  const [recipient] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);

  logger.info({ userId: input.userId, phone: recipient?.phone ?? null }, 'SMS phone lookup for notification');

  if (recipient?.phone) {
    const deliveryId = randomUUID();
    await db.insert(notificationDeliveries).values({
      id: deliveryId,
      notificationId,
      channel: 'SMS',
      status: 'PENDING',
    });

    try {
      logger.info({ to: recipient.phone }, 'Attempting SMS send');
      await sendSms(recipient.phone, `${input.title}: ${input.message}`);
      await db
        .update(notificationDeliveries)
        .set({ status: 'SENT', sentAt: new Date() })
        .where(eq(notificationDeliveries.id, deliveryId));
      logger.info('SMS sent successfully');
    } catch (err) {
      logger.error({ err }, 'Failed to send notification SMS');
      await db
        .update(notificationDeliveries)
        .set({ status: 'FAILED', errorMessage: err instanceof Error ? err.message : 'Unknown error' })
        .where(eq(notificationDeliveries.id, deliveryId));
    }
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