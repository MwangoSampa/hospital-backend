import type { userRoleValues } from '../../db/schema/enums';

export type UserRole = (typeof userRoleValues)[number];

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: UserRole;
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}