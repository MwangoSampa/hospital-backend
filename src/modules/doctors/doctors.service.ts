import { randomUUID } from 'crypto';
import { and, eq, like, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { doctorProfiles, doctorAvailability, users } from '../../db/schema';
import { NotFoundError, ForbiddenError } from '../../utils/AppError';
import { toOffset, buildMeta, type PaginationQuery } from '../../utils/pagination';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { ListDoctorsQuery, UpdateDoctorInput, SetAvailabilityInput } from './doctors.schema';

function assertCanManageDoctor(doctorOwnUserId: string, actor: AuthenticatedUser): void {
  if (actor.role === 'ADMIN') return;
  if (actor.role === 'DOCTOR' && actor.id === doctorOwnUserId) return;
  throw new ForbiddenError('You do not have permission to manage this doctor profile');
}

async function getProfileRow(id: string) {
  const [row] = await db
    .select({
      id: doctorProfiles.id,
      userId: doctorProfiles.userId,
      specialty: doctorProfiles.specialty,
      licenseNumber: doctorProfiles.licenseNumber,
      bio: doctorProfiles.bio,
      consultationFee: doctorProfiles.consultationFee,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      phone: users.phone,
    })
    .from(doctorProfiles)
    .innerJoin(users, eq(doctorProfiles.userId, users.id))
    .where(eq(doctorProfiles.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Doctor not found');
  }
  return row;
}

export async function listDoctors(
  pagination: PaginationQuery,
  filters: Pick<ListDoctorsQuery, 'search' | 'specialty'>,
) {
  const conditions = [];
  if (filters.specialty) conditions.push(eq(doctorProfiles.specialty, filters.specialty));
  if (filters.search) {
    const term = `%${filters.search}%`;
    conditions.push(
      or(like(users.firstName, term), like(users.lastName, term), like(doctorProfiles.specialty, term)),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [{ count }]] = await Promise.all([
    db
      .select({
        id: doctorProfiles.id,
        userId: doctorProfiles.userId,
        specialty: doctorProfiles.specialty,
        bio: doctorProfiles.bio,
        consultationFee: doctorProfiles.consultationFee,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(doctorProfiles)
      .innerJoin(users, eq(doctorProfiles.userId, users.id))
      .where(whereClause)
      .limit(pagination.limit)
      .offset(toOffset(pagination)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(doctorProfiles)
      .innerJoin(users, eq(doctorProfiles.userId, users.id))
      .where(whereClause),
  ]);

  return { data: rows, meta: buildMeta(pagination, count) };
}

export async function getDoctorById(id: string) {
  return getProfileRow(id);
}

export async function updateDoctor(id: string, actor: AuthenticatedUser, input: UpdateDoctorInput) {
  const existing = await getProfileRow(id);
  assertCanManageDoctor(existing.userId, actor);

  const updateValues: { specialty?: string; bio?: string; consultationFee?: string } = {};
  if (input.specialty !== undefined) updateValues.specialty = input.specialty;
  if (input.bio !== undefined) updateValues.bio = input.bio;
  if (input.consultationFee !== undefined) updateValues.consultationFee = input.consultationFee.toFixed(2);

  await db.update(doctorProfiles).set(updateValues).where(eq(doctorProfiles.id, id));

  return getProfileRow(id);
}

// Doctors who haven't set their own working hours yet are treated as
// available every day 08:00-17:00 in 30-minute slots, so patients can
// always book them. As soon as a doctor saves their own hours, those win.
export const DEFAULT_START_TIME = '08:00';
export const DEFAULT_END_TIME = '17:00';
export const DEFAULT_SLOT_MINUTES = 30;

export function defaultAvailability(doctorId: string) {
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    id: `default-${dayOfWeek}`,
    doctorId,
    dayOfWeek,
    startTime: DEFAULT_START_TIME,
    endTime: DEFAULT_END_TIME,
    slotDurationMinutes: DEFAULT_SLOT_MINUTES,
    isDefault: true,
  }));
}

export async function getAvailability(doctorId: string) {
  await getProfileRow(doctorId); // throws NotFoundError if the doctor doesn't exist
  const rows = await db
    .select()
    .from(doctorAvailability)
    .where(eq(doctorAvailability.doctorId, doctorId))
    .orderBy(doctorAvailability.dayOfWeek);
  return rows.length > 0 ? rows : defaultAvailability(doctorId);
}

export async function setAvailability(doctorId: string, actor: AuthenticatedUser, input: SetAvailabilityInput) {
  const existing = await getProfileRow(doctorId);
  assertCanManageDoctor(existing.userId, actor);

  await db.transaction(async (tx) => {
    await tx.delete(doctorAvailability).where(eq(doctorAvailability.doctorId, doctorId));
    await tx.insert(doctorAvailability).values(
      input.slots.map((slot) => ({
        id: randomUUID(),
        doctorId,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        slotDurationMinutes: slot.slotDurationMinutes,
      })),
    );
  });

  return getAvailability(doctorId);
}