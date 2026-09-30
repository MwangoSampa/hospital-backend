import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { users, patientProfiles, doctorProfiles, refreshTokens } from '../../db/schema';
import { ConflictError, UnauthorizedError, NotFoundError, BadRequestError } from '../../utils/AppError';
import { hashPassword, comparePassword } from './password.service';
import { encryptField, encryptOptionalField } from '../../lib/encryption';
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry,
} from './token.service';
import type { AuthenticatedUser, UserRole } from './auth.types';
import type { RegisterPatientInput, CreateStaffInput, LoginInput, ChangePasswordInput } from './auth.schema';
import { MODULE_ROLE_MAP } from './auth.schema';

interface SessionResult {
  user: AuthenticatedUser;
  accessToken: string;
  refreshToken: string;
}

async function findUserByEmail(email: string) {
  return db.query.users.findFirst({ where: eq(users.email, email) });
}

async function issueSession(user: { id: string; email: string; firstName?: string; lastName?: string; role: UserRole }): Promise<SessionResult> {
  const authenticatedUser: AuthenticatedUser = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
  };
  const accessToken = signAccessToken(authenticatedUser);
  const refreshToken = generateRefreshToken();

  await db.insert(refreshTokens).values({
    id: randomUUID(),
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: getRefreshTokenExpiry(),
  });

  return { user: authenticatedUser, accessToken, refreshToken };
}

export async function registerPatient(input: RegisterPatientInput): Promise<SessionResult> {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email: input.email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      role: 'PATIENT',
    });

    await tx.insert(patientProfiles).values({
      id: randomUUID(),
      userId,
      dateOfBirth: encryptField(input.dateOfBirth),
      gender: input.gender,
      address: encryptOptionalField(input.address),
    });
  });

  return issueSession({ id: userId, email: input.email, firstName: input.firstName, lastName: input.lastName, role: 'PATIENT' });
}

export async function createStaffAccount(input: CreateStaffInput): Promise<AuthenticatedUser> {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email: input.email,
      passwordHash,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      role: input.role,
    });

    if (input.role === 'DOCTOR') {
      await tx.insert(doctorProfiles).values({
        id: randomUUID(),
        userId,
        specialty: input.specialty!,
        licenseNumber: input.licenseNumber!,
        consultationFee: input.consultationFee?.toFixed(2),
      });
    }
  });

  return { id: userId, email: input.email, firstName: input.firstName, lastName: input.lastName, role: input.role };
}

export async function login(input: LoginInput): Promise<SessionResult> {
  const user = await findUserByEmail(input.email);
  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const passwordMatches = await comparePassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // If the client specified which portal/module they're logging into,
  // verify the account's role is allowed for that portal.
  if (input.module) {
    const allowedRoles = MODULE_ROLE_MAP[input.module] as readonly string[];
    if (!allowedRoles.includes(user.role)) {
      const portalName = input.module.charAt(0) + input.module.slice(1).toLowerCase();
      throw new UnauthorizedError(
        `This account (${user.role}) is not authorised to access the ${portalName} portal.`
      );
    }
  }

  if (!user.isActive) {
    throw new UnauthorizedError('This account has been deactivated. Contact your administrator.');
  }

  return issueSession({ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role });
}

export async function refreshSession(rawRefreshToken: string): Promise<SessionResult> {
  const tokenHash = hashRefreshToken(rawRefreshToken);

  const existingToken = await db.query.refreshTokens.findFirst({
    where: eq(refreshTokens.tokenHash, tokenHash),
  });

  if (!existingToken || existingToken.revokedAt || existingToken.expiresAt < new Date()) {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  // Rotate: revoke the old token and issue a brand new one, so a stolen
  // refresh token can only ever be used once before it stops working.
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, existingToken.id));

  const user = await db.query.users.findFirst({ where: eq(users.id, existingToken.userId) });
  if (!user) {
    throw new UnauthorizedError('Account no longer exists');
  }

  return issueSession({ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role });
}

export async function logout(rawRefreshToken: string): Promise<void> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.tokenHash, tokenHash));
}

export async function changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) {
    throw new NotFoundError('User not found');
  }

  const currentMatches = await comparePassword(input.currentPassword, user.passwordHash);
  if (!currentMatches) {
    throw new BadRequestError('Current password is incorrect');
  }

  const newPasswordHash = await hashPassword(input.newPassword);
  await db.update(users).set({ passwordHash: newPasswordHash }).where(eq(users.id, userId));

  // Revoke every existing refresh token so all other sessions are logged
  // out - a real security expectation after a password change.
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, userId));
}