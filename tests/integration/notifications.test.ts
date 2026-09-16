import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import {
  registerPatient,
  createAdmin,
  createStaff,
  giveDoctorAvailability,
  authHeader,
} from '../helpers/factories';

function futureDate(daysAhead: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

describe('Notifications module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /api/v1/notifications', () => {
    it('creates a notification for the patient when their appointment is booked', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get('/api/v1/notifications')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(
        res.body.data.some((n: { type: string }) => n.type === 'APPOINTMENT_CONFIRMED'),
      ).toBe(true);
    });

    it('also creates a notification for the doctor when the appointment is booked', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get('/api/v1/notifications')
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(200);
      expect(
        res.body.data.some((n: { type: string }) => n.type === 'APPOINTMENT_CONFIRMED'),
      ).toBe(true);
    });

    it('only returns notifications belonging to the logged-in user', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientA.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get('/api/v1/notifications')
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/v1/notifications');
      expect(res.status).toBe(401);
    });
  });

  describe('PATCH /api/v1/notifications/:id/read', () => {
    it('allows a user to mark their own notification as read', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const list = await request(app)
        .get('/api/v1/notifications')
        .set(authHeader(patient.accessToken));
      const notificationId = list.body.data[0].id;

      const res = await request(app)
        .patch(`/api/v1/notifications/${notificationId}/read`)
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.isRead).toBe(true);
    });

    it('forbids marking another user notification as read', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();
      const otherPatient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const list = await request(app)
        .get('/api/v1/notifications')
        .set(authHeader(patient.accessToken));
      const notificationId = list.body.data[0].id;

      const res = await request(app)
        .patch(`/api/v1/notifications/${notificationId}/read`)
        .set(authHeader(otherPatient.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a nonexistent notification', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .patch('/api/v1/notifications/00000000-0000-0000-0000-000000000000/read')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(404);
    });
  });
});