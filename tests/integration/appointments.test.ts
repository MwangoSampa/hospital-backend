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

describe('Appointments module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('POST /api/v1/appointments', () => {
    it('allows a patient to book an appointment with a doctor', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(3, 10), reason: 'General checkup' });

      expect(res.status).toBe(201);
      expect(res.body.data.doctorId).toBe(doctor.profileId);
      expect(res.body.data.status).toBe('SCHEDULED');
    });

    it('rejects a booking outside the doctor availability window', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const targetDay = new Date(futureDate(3, 20)).getDay();
      await request(app)
        .put(`/api/v1/doctors/${doctor.profileId}/availability`)
        .set(authHeader(admin.accessToken))
        .send({ slots: [{ dayOfWeek: targetDay, startTime: '08:00', endTime: '12:00' }] });
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(3, 20), reason: 'Evening visit' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('OUTSIDE_AVAILABILITY');
    });

    it('rejects a booking in the past', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(-1, 10), reason: 'General checkup' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PAST_DATE');
    });

    it('rejects a second booking that overlaps an existing one for the same doctor', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const first = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientA.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(3, 10), reason: 'First booking' });
      expect(first.status).toBe(201);

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientB.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(3, 10), reason: 'Conflicting booking' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SLOT_UNAVAILABLE');
    });

    it('rejects a booking with a missing doctorId', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ scheduledAt: futureDate(3, 10), reason: 'General checkup' });

      expect(res.status).toBe(400);
    });

    it('forbids a pharmacist from booking an appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const pharmacist = await createStaff(admin.accessToken, 'PHARMACIST');

      const res = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(pharmacist.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(3, 10), reason: 'General checkup' });

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/appointments', () => {
    it('shows a patient only their own appointments', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientA.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup A' });

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientB.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 11), reason: 'Checkup B' });

      const res = await request(app)
        .get('/api/v1/appointments')
        .set(authHeader(patientA.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].reason).toBe('Checkup A');
    });

    it('shows a doctor only appointments booked with them', async () => {
      const admin = await createAdmin();
      const doctorA = await createStaff(admin.accessToken, 'DOCTOR');
      const doctorB = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctorA.profileId!);
      await giveDoctorAvailability(admin.accessToken, doctorB.profileId!);
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctorA.profileId, scheduledAt: futureDate(1, 9), reason: 'With A' });

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctorB.profileId, scheduledAt: futureDate(1, 11), reason: 'With B' });

      const res = await request(app)
        .get('/api/v1/appointments')
        .set(authHeader(doctorA.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].reason).toBe('With A');
    });

    it('shows an admin every appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get('/api/v1/appointments')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/v1/appointments');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/appointments/:id', () => {
    it('allows a patient to view their own appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get(`/api/v1/appointments/${created.body.data.id}`)
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(created.body.data.id);
    });

    it('forbids a patient from viewing another patient appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientA.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .get(`/api/v1/appointments/${created.body.data.id}`)
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a nonexistent appointment', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .get('/api/v1/appointments/00000000-0000-0000-0000-000000000000')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/appointments/:id/confirm', () => {
    it('allows the doctor to confirm a pending appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/confirm`)
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CONFIRMED');
    });

    it('forbids a patient not involved in the appointment from confirming it', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();
      const otherPatient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/confirm`)
        .set(authHeader(otherPatient.accessToken));

      expect(res.status).toBe(403);
    });
  });

  describe('PATCH /api/v1/appointments/:id/complete', () => {
    it('allows the doctor to mark a confirmed appointment completed', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/confirm`)
        .set(authHeader(doctor.accessToken));

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/complete`)
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('COMPLETED');
    });

    it('rejects completing an appointment that has already been cancelled', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/cancel`)
        .set(authHeader(patient.accessToken))
        .send({});

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/complete`)
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(400);
    });

    it('forbids a patient from marking an appointment completed', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/complete`)
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(403);
    });
  });

  describe('PATCH /api/v1/appointments/:id/cancel', () => {
    it('allows a patient to cancel their own upcoming appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/cancel`)
        .set(authHeader(patient.accessToken))
        .send({ reason: 'Schedule conflict' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });

    it('forbids a patient from cancelling another patient appointment', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      await giveDoctorAvailability(admin.accessToken, doctor.profileId!);
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const created = await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patientA.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(1, 9), reason: 'Checkup' });

      const res = await request(app)
        .patch(`/api/v1/appointments/${created.body.data.id}/cancel`)
        .set(authHeader(patientB.accessToken))
        .send({});

      expect(res.status).toBe(403);
    });
  });
});