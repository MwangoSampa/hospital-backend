import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

describe('Pharmacy module', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('POST /api/v1/pharmacy/medications', () => {
    it('allows an admin to add a medication to the catalog', async () => {
      const admin = await createAdmin();

      const res = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('Amoxicillin');
      expect(res.body.data.stockQuantity).toBe(100);
    });

    it('allows a pharmacist to add a medication to the catalog', async () => {
      const admin = await createAdmin();
      const pharmacist = await createStaff(admin.accessToken, 'PHARMACIST');

      const res = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(pharmacist.accessToken))
        .send({ name: 'Paracetamol', unitPrice: 2, stockQuantity: 200 });

      expect(res.status).toBe(201);
    });

    it('forbids a patient from adding a medication', async () => {
      const patient = await registerPatient();

      const res = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(patient.accessToken))
        .send({ name: 'Ibuprofen', unitPrice: 3, stockQuantity: 50 });

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/pharmacy/medications', () => {
    it('lists medications and supports a search query', async () => {
      const admin = await createAdmin();

      await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Paracetamol', unitPrice: 2, stockQuantity: 200 });

      const res = await request(app)
        .get('/api/v1/pharmacy/medications?search=amox')
        .set(authHeader(admin.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe('Amoxicillin');
    });
  });

  describe('POST /api/v1/pharmacy/prescriptions', () => {
    it('allows a doctor to write a prescription for a patient', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      const res = await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(doctor.accessToken))
        .send({
          patientId: patient.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10, dosageInstructions: '500mg twice daily' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.patientId).toBe(patient.profileId);
    });

    it('forbids a patient from writing their own prescription', async () => {
      const admin = await createAdmin();
      const patient = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      const res = await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(patient.accessToken))
        .send({
          patientId: patient.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10, dosageInstructions: '500mg twice daily' }],
        });

      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/v1/pharmacy/prescriptions', () => {
    it('shows a patient only their own prescriptions', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patientA = await registerPatient();
      const patientB = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(doctor.accessToken))
        .send({
          patientId: patientA.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10 }],
        });

      const res = await request(app)
        .get('/api/v1/pharmacy/prescriptions')
        .set(authHeader(patientB.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('shows a pharmacist every pending prescription', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const pharmacist = await createStaff(admin.accessToken, 'PHARMACIST');
      const patient = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(doctor.accessToken))
        .send({
          patientId: patient.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10 }],
        });

      const res = await request(app)
        .get('/api/v1/pharmacy/prescriptions')
        .set(authHeader(pharmacist.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('PATCH /api/v1/pharmacy/prescriptions/:id/dispense', () => {
    it('allows a pharmacist to dispense a prescription and decrement stock', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const pharmacist = await createStaff(admin.accessToken, 'PHARMACIST');
      const patient = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      const prescription = await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(doctor.accessToken))
        .send({
          patientId: patient.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10 }],
        });

      const res = await request(app)
        .patch(`/api/v1/pharmacy/prescriptions/${prescription.body.data.id}/dispense`)
        .set(authHeader(pharmacist.accessToken));

      expect(res.status).toBe(200);

      const updatedMedication = await request(app)
        .get('/api/v1/pharmacy/medications?search=Amoxicillin')
        .set(authHeader(admin.accessToken));

      expect(updatedMedication.body.data[0].stockQuantity).toBe(90);
    });

    it('forbids a doctor from dispensing a prescription', async () => {
      const admin = await createAdmin();
      const doctor = await createStaff(admin.accessToken, 'DOCTOR');
      const patient = await registerPatient();

      const medication = await request(app)
        .post('/api/v1/pharmacy/medications')
        .set(authHeader(admin.accessToken))
        .send({ name: 'Amoxicillin', unitPrice: 5.5, stockQuantity: 100 });

      const prescription = await request(app)
        .post('/api/v1/pharmacy/prescriptions')
        .set(authHeader(doctor.accessToken))
        .send({
          patientId: patient.profileId,
          items: [{ medicationId: medication.body.data.id, quantity: 10 }],
        });

      const res = await request(app)
        .patch(`/api/v1/pharmacy/prescriptions/${prescription.body.data.id}/dispense`)
        .set(authHeader(doctor.accessToken));

      expect(res.status).toBe(403);
    });
  });
});