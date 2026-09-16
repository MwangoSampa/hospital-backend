import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'crypto';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../utils/AppError';
import type { AccessTokenPayload, AuthenticatedUser } from './auth.types';

export function signAccessToken(user: AuthenticatedUser): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

/**
 * Refresh tokens aren't JWTs - they're just random opaque strings. We only
 * ever store a hash of them (like a password), so a database leak alone
 * can't be used to impersonate a user.
 */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('hex');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function getRefreshTokenExpiry(): Date {
  const days = parseDurationDays(env.JWT_REFRESH_EXPIRES_IN);
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function parseDurationDays(duration: string): number {
  const match = /^(\d+)d$/.exec(duration);
  if (!match) {
    throw new Error(`Unsupported JWT_REFRESH_EXPIRES_IN format: "${duration}" (expected e.g. "7d")`);
  }
  return Number(match[1]);
}