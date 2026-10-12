import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from './client';
import { users } from './schema';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { hashPassword } from '../modules/auth/password.service';

/**
 * Checks if an ADMIN account exists in the database.
 * If no ADMIN user exists, creates an initial ADMIN user using details from environment variables.
 */
export async function ensureInitialAdmin(): Promise<void> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.role, 'ADMIN'));

  if (Number(count) > 0) {
    logger.info('Admin check: ADMIN user exists.');
    return;
  }

  if (!env.INITIAL_ADMIN_PASSWORD) {
    logger.warn(
      'Admin check: no ADMIN account exists and INITIAL_ADMIN_PASSWORD is not set in .env - ' +
        'skipping auto-creation. Set INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD, then restart.',
    );
    return;
  }

  logger.info('Admin check: No ADMIN user found. Initializing initial admin account...');

  const passwordHash = await hashPassword(env.INITIAL_ADMIN_PASSWORD);

  const existingEmail = await db.query.users.findFirst({
    where: eq(users.email, env.INITIAL_ADMIN_EMAIL),
  });

  if (existingEmail) {
    await db
      .update(users)
      .set({
        role: 'ADMIN',
        passwordHash,
        isActive: true,
      })
      .where(eq(users.id, existingEmail.id));

    logger.info(`Promoted existing user (${env.INITIAL_ADMIN_EMAIL}) to ADMIN.`);
    return;
  }

  const userId = randomUUID();

  await db.insert(users).values({
    id: userId,
    email: env.INITIAL_ADMIN_EMAIL,
    passwordHash,
    firstName: env.INITIAL_ADMIN_FIRST_NAME,
    lastName: env.INITIAL_ADMIN_LAST_NAME,
    phone: env.INITIAL_ADMIN_PHONE ?? null,
    role: 'ADMIN',
    isActive: true,
  });

  logger.info(`Initial admin account created successfully (${env.INITIAL_ADMIN_EMAIL})`);
}
