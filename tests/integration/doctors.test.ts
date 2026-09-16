import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

describe('Doctors module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /api/v1/doctors', () => {
    it('lists doctors for any authenticated user', async () => {
      const admin = await createAdmin();
      await createStaff(admin.accessToken, 'DOCTOR');
      await createStaff(admin.accessToken, 'DOCTOR');

      const patient = await registerPatient();

      const res = await request(app)
        .get('/api/v1/doctors')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/v1/doctors');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/doctors/:id', () => {
    it('returns a single doctor profile', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .get(`/api/v1/doctors/${doctor.profileId}`)
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(doctor.profileId);
      expect(res.body.data.specialty).toBeTruthy();
      expect(res.body.data.licenseNumber).toBeTruthy();
    });

    it('returns 404 for a nonexistent doctor', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/doctors/00000000-0000-0000-0000-000000000000')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/doctors/:id', () => {
    it('allows a doctor to update their own profile', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .patch(`/api/v1/doctors/${doctor.profileId}`)
        .set(authHeader(doctor.accessToken))
        .send({ specialty: 'Cardiology' });

      expect(res.status).toBe(200);
      expect(res.body.data.specialty).toBe('Cardiology');
    });

    it('allows an admin to update any doctor profile', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .patch(`/api/v1/doctors/${doctor.profileId}`)
        .set(authHeader(admin.accessToken))
        .send({ specialty: 'Neurology' });

      expect(res.status).toBe(200);
      expect(res.body.data.specialty).toBe('Neurology');
    });

    it('forbids one doctor from updating another doctor profile', async () => {
      const admin = await createAdmin();
      const doctorA = await createStaff(admin.accessToken, 'DOCTOR');
      const doctorB = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .patch(`/api/v1/doctors/${doctorB.profileId}`)
        .set(authHeader(doctorA.accessToken))
        .send({ specialty: 'Pediatrics' });

      expect(res.status).toBe(403);
    });

    it('forbids a patient from updating a doctor profile', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      const res = await request(app)
        .patch(`/api/v1/doctors/${doctor.profileId}`)
        .set(authHeader(patient.accessToken))
        .send({ specialty: 'Dermatology' });

      expect(res.status).toBe(403);
    });
  });

  describe('Doctor availability', () => {
    it('returns an empty availability list for a new doctor', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .get(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(0);
    });

    it('allows a doctor to set their own availability', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(doctor.accessToken))
        .send({
          slots: [
            { dayOfWeek: 1, startTime: '09:00', endTime: '17:00' },
            { dayOfWeek: 3, startTime: '10:00', endTime: '15:00' },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(2);
    });

    it('replaces existing availability rather than appending', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(doctor.accessToken))
        .send({ slots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }] });

      const res = await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(doctor.accessToken))
        .send({ slots: [{ dayOfWeek: 5, startTime: '08:00', endTime: '12:00' }] });

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].dayOfWeek).toBe(5);
    });

    it('allows an admin to set availability for a doctor', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(admin.accessToken))
        .send({ slots: [{ dayOfWeek: 2, startTime: '09:00', endTime: '13:00' }] });

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
    });

    it('forbids one doctor from setting another doctor availability', async () => {
      const admin = await createAdmin();
      const doctorA = await createStaff(admin.accessToken, 'DOCTOR');
      const doctorB = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .put(`/api/v1/doctors/${doctorB.profileId}/availability`)
        .set(authHeader(doctorA.accessToken))
        .send({ slots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }] });

      expect(res.status).toBe(403);
    });

    it('rejects an availability payload with a badly formatted time', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(doctor.accessToken))
        .send({ slots: [{ dayOfWeek: 1, startTime: '9:00', endTime: '17:00' }] });

      expect(res.status).toBe(400);
    });
  });
});