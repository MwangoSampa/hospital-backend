import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

describe('Laboratory module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('POST /api/v1/laboratory/tests', () => {
    it('allows an admin to add a lab test to the catalog', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('Full Blood Count');
    });

    it('forbids a patient from adding a lab test to the catalog', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(patient.accessToken))
        .send({ name: 'Malaria Test', price: 10, turnaroundHours: 12 });

      expect(res.status).toBe(403);
    });
  });

  describe('POST /api/v1/laboratory/orders', () => {
    it('allows a doctor to order a lab test for a patient', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const res = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id], notes: 'Routine check' });

      expect(res.status).toBe(201);
      expect(res.body.data.patientId).toBe(patient.profileId);
      expect(res.body.data.status).toBe('REQUESTED');
    });

    it('forbids a patient from ordering their own lab test', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const res = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(patient.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id] });

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/laboratory/orders', () => {
    it('shows a patient only their own lab orders', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patientA.profileId, testIds: [test.body.data.id] });

      const res = await request(app)
        .get('/api/v1/laboratory/orders')
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('shows a lab technician every order', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const labTech = await createStaff(admin.accessToken, 'LAB_TECHNICIAN');
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id] });

      const res = await request(app)
        .get('/api/v1/laboratory/orders')
        .set(authHeader(labTech.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('GET /api/v1/laboratory/orders/:id', () => {
    it('forbids a patient from viewing another patient lab order', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const order = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patientA.profileId, testIds: [test.body.data.id] });

      const res = await request(app)
        .get(`/api/v1/laboratory/orders/${order.body.data.id}`)
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(403);
    });

    it('returns 404 for a nonexistent lab order', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .get('/api/v1/laboratory/orders/00000000-0000-0000-0000-000000000000')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/laboratory/orders/:id/result', () => {
    it('marks the order completed once the only result is recorded', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const labTech = await createStaff(admin.accessToken, 'LAB_TECHNICIAN');
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const order = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id] });

      await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/status`)
        .set(authHeader(labTech.accessToken))
        .send({ status: 'SAMPLE_COLLECTED' });

      const res = await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
        .set(authHeader(labTech.accessToken))
        .send({ labTestId: test.body.data.id, result: 'Normal', notes: 'No abnormalities found' });

      expect(res.status).toBe(200);

      const updatedOrder = await request(app)
        .get(`/api/v1/laboratory/orders/${order.body.data.id}`)
        .set(authHeader(labTech.accessToken));

      expect(updatedOrder.body.data.status).toBe('COMPLETED');
    });

    it('keeps the order open until every test has a recorded result', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const labTech = await createStaff(admin.accessToken, 'LAB_TECHNICIAN');
      const patient = await registerPatient();

      const testA = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const testB = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Malaria Test', price: 10, turnaroundHours: 12 });

      const order = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [testA.body.data.id, testB.body.data.id] });

      await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/status`)
        .set(authHeader(labTech.accessToken))
        .send({ status: 'SAMPLE_COLLECTED' });

      await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
        .set(authHeader(labTech.accessToken))
        .send({ labTestId: testA.body.data.id, result: 'Normal' });

      const midOrder = await request(app)
        .get(`/api/v1/laboratory/orders/${order.body.data.id}`)
        .set(authHeader(labTech.accessToken));

      expect(midOrder.body.data.status).not.toBe('COMPLETED');

      await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
        .set(authHeader(labTech.accessToken))
        .send({ labTestId: testB.body.data.id, result: 'Negative' });

      const finalOrder = await request(app)
        .get(`/api/v1/laboratory/orders/${order.body.data.id}`)
        .set(authHeader(labTech.accessToken));

      expect(finalOrder.body.data.status).toBe('COMPLETED');
    });

    it('refuses results before the sample has been collected', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const labTech = await createStaff(admin.accessToken, 'LAB_TECHNICIAN');
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const order = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id] });

      const res = await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
        .set(authHeader(labTech.accessToken))
        .send({ labTestId: test.body.data.id, result: 'Normal' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SAMPLE_NOT_COLLECTED');
    });

    it('forbids a doctor from recording a lab result', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      const test = await request(app)
        .post('/api/v1/laboratory/tests')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Full Blood Count', price: 15, turnaroundHours: 24 });

      const order = await request(app)
        .post('/api/v1/laboratory/orders')
        .set(authHeader(doctor.accessToken))
        .send({ patientId: patient.profileId, testIds: [test.body.data.id] });

      const res = await request(app)
        .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
        .set(authHeader(doctor.accessToken))
        .send({ labTestId: test.body.data.id, result: 'Normal' });

      expect(res.status).toBe(403);
    });
  });
});