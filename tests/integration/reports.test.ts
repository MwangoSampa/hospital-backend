import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

function futureDate(daysAhead: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

describe('Reports module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /api/v1/reports/patient-registrations', () => {
    it('allows an admin to view the patient registrations report', async () => {
      const admin = await createAdmin();
      await registerPatient();
      await registerPatient();

      const res = await request(app)
        .get('/api/v1/reports/patient-registrations')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
    });

    it('forbids a patient from viewing the report', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .get('/api/v1/reports/patient-registrations')
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/v1/reports/patient-registrations');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/v1/reports/appointments-summary', () => {
    it('allows an admin to view the appointments summary', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/appointments')
        .set(authHeader(patient.accessToken))
        .send({ doctorId: doctor.profileId, scheduledAt: futureDate(2, 10), reason: 'Checkup' });

      const res = await request(app)
        .get('/api/v1/reports/appointments-summary')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
    });

    it('forbids a doctor from viewing the report', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');

      const res = await request(app)
        .get('/api/v1/reports/appointments-summary')
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/reports/revenue-summary', () => {
    it('allows an admin to view a revenue summary reflecting recorded payments', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const invoice = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Consultation', quantity: 1, unitPrice: 75 }] });

      await request(app)
        .post(`/api/v1/billing/${invoice.body.data.id}/payments`)
        .set(authHeader(admin.accessToken))
        .send({ amount: 75, method: 'CASH' });

      const res = await request(app)
        .get('/api/v1/reports/revenue-summary')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
    });

    it('forbids a receptionist from viewing the report', async () => {
      const admin = await createAdmin();
      const receptionist = await createStaff(admin.accessToken, 'RECEPTIONIST');

      const res = await request(app)
        .get('/api/v1/reports/revenue-summary')
        .set(authHeader(receptionist.accessToken));

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/reports/pharmacy-stock', () => {
    it('allows an admin to view the pharmacy stock report', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/reports/pharmacy-stock')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
    });
  });

  describe('GET /api/v1/reports/lab-turnaround', () => {
    it('allows an admin to view the lab turnaround report', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/reports/lab-turnaround')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
    });
  });
});