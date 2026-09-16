import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, authHeader } from '../helpers/factories';

describe('Users module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /api/v1/users', () => {
    it('allows an admin to list all users', async () => {
      const admin = await createAdmin();
      await registerPatient();
      await registerPatient();

      const res = await request(app)
        .get('/api/v1/users')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(3);
    });

    it('filters by role', async () => {
      const admin = await createAdmin();
      await registerPatient();

      const res = await request(app)
        .get('/api/v1/users?role=PATIENT')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.every((u: { role: string }) => u.role === 'PATIENT')).toBe(true);
    });

    it('rejects a non-admin', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .get('/api/v1/users')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/v1/users');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/users/:id', () => {
    it('allows an admin to view any user', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const res = await request(app)
        .get(`/api/v1/users/${patient.id}`)
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(patient.id);
    });

    it('allows a non-admin to view their own account', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .get(`/api/v1/users/${patient.id}`)
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(patient.id);
    });

    it('forbids a non-admin from viewing another user account', async () => {
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const res = await request(app)
        .get(`/api/v1/users/${patientB.id}`)
        .set(authHeader(patientA.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a user that does not exist', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/users/00000000-0000-0000-0000-000000000000')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/users/:id', () => {
    it('allows a user to update their own profile', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .patch(`/api/v1/users/${patient.id}`)
        .set(authHeader(patient.accessToken))
        .send({ firstName: 'Updated', phone: '0911111111' });

      expect(res.status).toBe(200);
      expect(res.body.data.firstName).toBe('Updated');
    });

    it('allows an admin to update any user profile', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const res = await request(app)
        .patch(`/api/v1/users/${patient.id}`)
        .set(authHeader(admin.accessToken))
        .send({ lastName: 'ChangedByAdmin' });

      expect(res.status).toBe(200);
      expect(res.body.data.lastName).toBe('ChangedByAdmin');
    });

    it('forbids a non-admin from updating another user profile', async () => {
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const res = await request(app)
        .patch(`/api/v1/users/${patientB.id}`)
        .set(authHeader(patientA.accessToken))
        .send({ firstName: 'Hacked' });

      expect(res.status).toBe(403);
    });
  });
});