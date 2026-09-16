import { and, eq, like, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { users } from '../../db/schema';
import { NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ListUsersQuery, UpdateUserInput } from './users.schema';

function assertIsAdmin(actor: AuthenticatedUser): void {
  if (actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only admins can manage user accounts');
  }
}

function sanitizeUser<T extends { passwordHash: string }>(user: T) {
  const { passwordHash, ...rest } = user;
  return rest;
}

export async function listUsers(
  actor: AuthenticatedUser,
  pagination: PaginationQuery,
  filters: Pick<ListUsersQuery, 'search' | 'role'>,
) {
  assertIsAdmin(actor);

  const conditions = [];
  if (filters.role) conditions.push(eq(users.role, filters.role));
  if (filters.search) {
    const term = `%${filters.search}%`;
    conditions.push(or(like(users.firstName, term), like(users.lastName, term), like(users.email, term)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select()
      .from(users)
      .where(whereClause)
      .orderBy(users.createdAt)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db.select({ count: sql<number>`count(*)` }).from(users).where(whereClause),
  ]);

  return { data: rows.map(sanitizeUser), meta: buildMeta(pagination, count) };
}

export async function getUserById(id: string, actor: AuthenticatedUser) {
  if (actor.role !== 'ADMIN' && actor.id !== id) {
    throw new ForbiddenError('You do not have access to this account');
  }

  const user = await db.query.users.findFirst({ where: eq(users.id, id) });
  if (!user) {
    throw new NotFoundError('User not found');
  }
  return sanitizeUser(user);
}

export async function updateUser(id: string, actor: AuthenticatedUser, input: UpdateUserInput) {
  if (actor.role !== 'ADMIN' && actor.id !== id) {
    throw new ForbiddenError('You do not have permission to update this account');
  }

  const existing = await db.query.users.findFirst({ where: eq(users.id, id) });
  if (!existing) {
    throw new NotFoundError('User not found');
  }

  await db.update(users).set(input).where(eq(users.id, id));

  const updated = await db.query.users.findFirst({ where: eq(users.id, id) });
  return sanitizeUser(updated!);
}