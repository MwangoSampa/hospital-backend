import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, authHeader } from '../helpers/factories';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe('POST /api/v1/auth/register', () => {
  it('registers a new patient and returns an access token', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'newpatient@example.com',
      password: 'SecurePass123',
      firstName: 'New',
      lastName: 'Patient',
      phone: '0911111111',
      dateOfBirth: '2000-01-01',
      gender: 'MALE',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('newpatient@example.com');
    expect(res.body.data.user.role).toBe('PATIENT');
    expect(res.body.data.accessToken).toEqual(expect.any(String));
  });

  it('rejects a duplicate email', async () => {
    await registerPatient({ email: 'dupe@example.com' });

    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'dupe@example.com',
      password: 'SecurePass123',
      firstName: 'Dupe',
      lastName: 'User',
      phone: '0911111112',
      dateOfBirth: '2000-01-01',
      gender: 'MALE',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('rejects an invalid email format', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'SecurePass123',
      firstName: 'Bad',
      lastName: 'Email',
      phone: '0911111113',
      dateOfBirth: '2000-01-01',
      gender: 'MALE',
    });

    expect(res.status).toBe(400);
  });

  it('rejects a password shorter than 8 characters', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'shortpass@example.com',
      password: 'short',
      firstName: 'Short',
      lastName: 'Pass',
      phone: '0911111114',
      dateOfBirth: '2000-01-01',
      gender: 'MALE',
    });

    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/auth/login', () => {
  it('logs in with correct credentials', async () => {
    await registerPatient({ email: 'login@example.com', password: 'SecurePass123' });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'login@example.com',
      password: 'SecurePass123',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejects a wrong password', async () => {
    await registerPatient({ email: 'wrongpass@example.com', password: 'SecurePass123' });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'wrongpass@example.com',
      password: 'TotallyWrongPassword',
    });

    expect(res.status).toBe(401);
  });

  it('rejects an email that does not exist', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'doesnotexist@example.com',
      password: 'SecurePass123',
    });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('issues a new access token using the refresh cookie', async () => {
    await registerPatient({ email: 'refresh@example.com', password: 'SecurePass123' });
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'refresh@example.com',
      password: 'SecurePass123',
    });

    const cookie = loginRes.headers['set-cookie'];
    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toEqual(expect.any(String));
  });

  it('rejects when no refresh cookie is sent', async () => {
    const res = await request(app).post('/api/v1/auth/refresh');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('clears the session so the old refresh token no longer works', async () => {
    await registerPatient({ email: 'logout@example.com', password: 'SecurePass123' });
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'logout@example.com',
      password: 'SecurePass123',
    });
    const cookie = loginRes.headers['set-cookie'];

    const logoutRes = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
    expect(logoutRes.status).toBe(204);

    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(refreshRes.status).toBe(401);
  });
});

describe('POST /api/v1/auth/staff', () => {
  it('allows an admin to create a doctor account', async () => {
    const admin = await createAdmin();

    const res = await request(app)
      .post('/api/v1/auth/staff')
      .set(authHeader(admin.accessToken))
      .send({
        email: 'newdoctor@example.com',
        password: 'DoctorPass123',
        firstName: 'New',
        lastName: 'Doctor',
        phone: '0911111115',
        role: 'DOCTOR',
        specialty: 'Cardiology',
        licenseNumber: 'LIC-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('DOCTOR');
  });

  it('rejects a doctor role without specialty/licenseNumber', async () => {
    const admin = await createAdmin();

    const res = await request(app)
      .post('/api/v1/auth/staff')
      .set(authHeader(admin.accessToken))
      .send({
        email: 'incompletedoctor@example.com',
        password: 'DoctorPass123',
        firstName: 'Incomplete',
        lastName: 'Doctor',
        phone: '0911111116',
        role: 'DOCTOR',
      });

    expect(res.status).toBe(400);
  });

  it('rejects a non-admin trying to create staff', async () => {
    const patient = await registerPatient();

    const res = await request(app)
      .post('/api/v1/auth/staff')
      .set(authHeader(patient.accessToken))
      .send({
        email: 'sneaky@example.com',
        password: 'SneakyPass123',
        firstName: 'Sneaky',
        lastName: 'User',
        phone: '0911111117',
        role: 'RECEPTIONIST',
      });

    expect(res.status).toBe(403);
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the logged-in user', async () => {
    const patient = await registerPatient({ email: 'me@example.com' });

    const res = await request(app).get('/api/v1/auth/me').set(authHeader(patient.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe('me@example.com');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/change-password', () => {
  it('changes the password and the old password no longer works', async () => {
    const patient = await registerPatient({ email: 'changepw@example.com', password: 'OldPass123' });

    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set(authHeader(patient.accessToken))
      .send({ currentPassword: 'OldPass123', newPassword: 'NewPass456' });

    expect(changeRes.status).toBe(200);

    const oldLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'changepw@example.com',
      password: 'OldPass123',
    });
    expect(oldLoginRes.status).toBe(401);

    const newLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'changepw@example.com',
      password: 'NewPass456',
    });
    expect(newLoginRes.status).toBe(200);
  });

  it('rejects an incorrect current password', async () => {
    const patient = await registerPatient({ email: 'wrongcurrent@example.com', password: 'OldPass123' });

    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set(authHeader(patient.accessToken))
      .send({ currentPassword: 'WrongPassword', newPassword: 'NewPass456' });

    expect(res.status).toBe(400);
  });
});