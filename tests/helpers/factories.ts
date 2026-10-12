import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { app } from './app';
import { db } from '../../src/db/client';
import { users } from '../../src/db/schema';

interface TestUser {
  id: string;
  profileId?: string;
  email: string;
  role: string;
  accessToken: string;
}

let counter = 0;
function unique(prefix: string): string {
  counter += 1;
  return `${prefix}${Date.now()}${counter}`;
}

export async function registerPatient(overrides: Record<string, unknown> = {}) {
  const email = (overrides.email as string) ?? `${unique('patient')}@example.com`;
  const payload = {
    password: 'SecurePass123',
    firstName: 'Test',
    lastName: 'Patient',
    phone: '0900000000',
    dateOfBirth: '1995-01-01',
    gender: 'FEMALE',
    ...overrides,
    email,
  };

  const res = await request(app).post('/api/v1/auth/register').send(payload);
  const accessToken = res.body.data.accessToken as string;

  const meRes = await request(app)
    .get('/api/v1/patients/me')
    .set('Authorization', `Bearer ${accessToken}`);

  return {
    id: res.body.data.user.id as string,
    profileId: meRes.body.data.id as string,
    email: res.body.data.user.email as string,
    role: res.body.data.user.role as string,
    accessToken,
  };
}

export async function createAdmin(): Promise<TestUser> {
  const email = `${unique('admin')}@example.com`;
  const password = 'AdminPass123';
  const passwordHash = await bcrypt.hash(password, 12);
  const id = randomUUID();

  await db.insert(users).values({
    id, email, passwordHash,
    firstName: 'Test', lastName: 'Admin', phone: '0900000001', role: 'ADMIN',
  });

  const { accessToken } = await loginAs(email, password);
  return { id, email, role: 'ADMIN', accessToken };
}

export async function loginAs(email: string, password: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return {
    accessToken: res.body.data.accessToken as string,
    user: res.body.data.user,
  };
}

export async function createStaff(
  adminToken: string,
  role: 'DOCTOR' | 'NURSE' | 'RECEPTIONIST' | 'PHARMACIST' | 'LAB_TECHNICIAN',
  overrides: Record<string, unknown> = {},
): Promise<TestUser> {
  const email = (overrides.email as string) ?? `${unique(role.toLowerCase())}@example.com`;
  const password = 'StaffPass123';

  const payload: Record<string, unknown> = {
    password, firstName: 'Test', lastName: role, phone: '0900000002', role,
    ...overrides, email,
  };

  if (role === 'DOCTOR' && !payload.specialty) {
    payload.specialty = 'General Medicine';
    payload.licenseNumber = unique('LIC');
  }

  const createRes = await request(app)
    .post('/api/v1/auth/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(payload);

  const userId = createRes.body.data.user.id as string;
  const { accessToken } = await loginAs(email, password);

  let profileId: string | undefined;
  if (role === 'DOCTOR') {
    const listRes = await request(app)
      .get('/api/v1/doctors?limit=100')
      .set('Authorization', `Bearer ${adminToken}`);
    const match = (listRes.body.data as Array<{ id: string; userId: string }>)?.find(
      (d) => d.userId === userId,
    );
    profileId = match?.id;
  }

  return { id: userId, profileId, email, role, accessToken };
}

/**
 * Opens up every day of the week, all day, for one doctor. Booking an
 * appointment is only allowed when the requested time falls inside the
 * doctor's declared availability (see appointments.service.ts), and a
 * freshly created doctor starts with none - so any test that books an
 * appointment for a test doctor needs to call this first.
 */
export async function giveDoctorAvailability(
  adminToken: string,
  doctorProfileId: string,
): Promise<void> {
  await request(app)
    .put(`/api/v1/doctors/${doctorProfileId}/availability`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      slots: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startTime: '00:00',
        endTime: '23:59',
      })),
    });
}

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}