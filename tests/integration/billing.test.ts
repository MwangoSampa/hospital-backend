import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

describe('Billing module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('POST /api/v1/billing', () => {
    it('allows a receptionist to create an invoice for a patient', async () => {
      const admin = await createAdmin();
      const receptionist = await createStaff(admin.accessToken, 'RECEPTIONIST');
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(receptionist.accessToken))
        .send({
          patientId: patient.profileId,
          items: [
            { description: 'Consultation fee', quantity: 1, unitPrice: 50 },
            { description: 'Blood pressure check', quantity: 1, unitPrice: 10 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.patientId).toBe(patient.profileId);
      expect(Number(res.body.data.totalAmount)).toBe(60);
    });

    it('allows an admin to create an invoice', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Consultation fee', quantity: 1, unitPrice: 50 }] });

      expect(res.status).toBe(201);
    });

    it('forbids a patient from creating their own invoice', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(patient.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Consultation fee', quantity: 1, unitPrice: 50 }] });

      expect(res.status).toBe(403);
    });

    it('rejects an invoice with no items', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [] });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/v1/billing', () => {
    it('shows a patient only their own invoices', async () => {
      const admin = await createAdmin();
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patientA.profileId, items: [{ description: 'Fee A', quantity: 1, unitPrice: 20 }] });

      await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patientB.profileId, items: [{ description: 'Fee B', quantity: 1, unitPrice: 30 }] });

      const res = await request(app)
        .get('/api/v1/billing')
        .set(authHeader(patientA.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
    });

    it('shows an admin every invoice', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 20 }] });

      const res = await request(app)
        .get('/api/v1/billing')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('GET /api/v1/billing/:id', () => {
    it('allows a patient to view their own invoice', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 20 }] });

      const res = await request(app)
        .get(`/api/v1/billing/${created.body.data.id}`)
        .set(authHeader(patient.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(1);
    });

    it('forbids a patient from viewing another patient invoice', async () => {
      const admin = await createAdmin();
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patientA.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 20 }] });

      const res = await request(app)
        .get(`/api/v1/billing/${created.body.data.id}`)
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a nonexistent invoice', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/billing/00000000-0000-0000-0000-000000000000')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/v1/billing/:id/payments', () => {
    it('marks an invoice as paid once the full amount is recorded', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 50 }] });

      const res = await request(app)
        .post(`/api/v1/billing/${created.body.data.id}/payments`)
        .set(authHeader(admin.accessToken))
        .send({ amount: 50, method: 'CASH' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PAID');
    });

    it('marks an invoice as partially paid when less than the full amount is recorded', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 100 }] });

      const res = await request(app)
        .post(`/api/v1/billing/${created.body.data.id}/payments`)
        .set(authHeader(admin.accessToken))
        .send({ amount: 40, method: 'CASH' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PARTIALLY_PAID');
    });

    it('forbids a patient from recording a payment', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 50 }] });

      const res = await request(app)
        .post(`/api/v1/billing/${created.body.data.id}/payments`)
        .set(authHeader(patient.accessToken))
        .send({ amount: 50, method: 'CASH' });

      expect(res.status).toBe(403);
    });

    it('rejects a payment larger than the outstanding balance', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 50 }] });

      const res = await request(app)
        .post(`/api/v1/billing/${created.body.data.id}/payments`)
        .set(authHeader(admin.accessToken))
        .send({ amount: 999, method: 'CASH' });

      expect(res.status).toBe(400);
    });
  });

  describe('PATCH /api/v1/billing/:id/cancel', () => {
    it('allows an admin to cancel a pending invoice', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 50 }] });

      const res = await request(app)
        .patch(`/api/v1/billing/${created.body.data.id}/cancel`)
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });

    it('rejects cancelling an invoice that has already been paid', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const created = await request(app)
        .post('/api/v1/billing')
        .set(authHeader(admin.accessToken))
        .send({ patientId: patient.profileId, items: [{ description: 'Fee', quantity: 1, unitPrice: 50 }] });

      await request(app)
        .post(`/api/v1/billing/${created.body.data.id}/payments`)
        .set(authHeader(admin.accessToken))
        .send({ amount: 50, method: 'CASH' });

      const res = await request(app)
        .patch(`/api/v1/billing/${created.body.data.id}/cancel`)
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(400);
    });
  });
});