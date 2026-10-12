/**
 * One full hospital visit, end to end:
 * reception triage -> queue -> doctor calls & sees patient -> consultation
 * note -> prescription (partly dispensed) -> lab test (sample, result) ->
 * patient views their own record (without staff-only notes).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

describe('Hospital visit workflow', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('runs a patient from arrival to discharge', async () => {
    const admin = await createAdmin();
    const receptionist = await createStaff(admin.accessToken, 'RECEPTIONIST');
    const doctor = await createStaff(admin.accessToken, 'DOCTOR');
    const pharmacist = await createStaff(admin.accessToken, 'PHARMACIST');
    const labTech = await createStaff(admin.accessToken, 'LAB_TECHNICIAN');
    const patient = await registerPatient({ firstName: 'Chanda' });
    const other = await registerPatient({ firstName: 'Bwalya' });

    // --- Reception: triage. Fever 39.2 should be HIGH priority.
    const triage = await request(app)
      .post('/api/v1/triage/assessments')
      .set(authHeader(receptionist.accessToken))
      .send({
        patientId: patient.profileId,
        temperatureC: 39.2,
        systolicBloodPressure: 118,
        diastolicBloodPressure: 76,
        heartRateBpm: 96,
        symptoms: 'fever and headache for 2 days',
        reasonForVisit: 'feeling unwell',
      });
    expect(triage.status).toBe(201);
    expect(triage.body.data.priority).toBe('HIGH');

    // A routine patient arrives first with normal vitals.
    const routineTriage = await request(app)
      .post('/api/v1/triage/assessments')
      .set(authHeader(receptionist.accessToken))
      .send({
        patientId: other.profileId,
        temperatureC: 36.7,
        systolicBloodPressure: 120,
        diastolicBloodPressure: 80,
        heartRateBpm: 72,
        symptoms: 'repeat blood pressure check',
        reasonForVisit: 'review',
      });
    await request(app)
      .post('/api/v1/queue')
      .set(authHeader(receptionist.accessToken))
      .send({ patientId: other.profileId, triageId: routineTriage.body.data.id });

    const queued = await request(app)
      .post('/api/v1/queue')
      .set(authHeader(receptionist.accessToken))
      .send({ patientId: patient.profileId, triageId: triage.body.data.id });
    expect(queued.status).toBe(201);
    expect(queued.body.data.queueNumber).toBe(2);

    // Cannot queue the same person twice.
    const duplicate = await request(app)
      .post('/api/v1/queue')
      .set(authHeader(receptionist.accessToken))
      .send({ patientId: patient.profileId, triageId: triage.body.data.id });
    expect(duplicate.status).toBe(409);

    // HIGH priority patient is listed before the earlier routine patient.
    const queue = await request(app).get('/api/v1/queue').set(authHeader(doctor.accessToken));
    expect(queue.status).toBe(200);
    expect(queue.body.data[0].patientId).toBe(patient.profileId);
    expect(queue.body.data[0].patient.firstName).toBe('Chanda');

    // Patient can see their place in line.
    const mine = await request(app).get('/api/v1/queue/me').set(authHeader(patient.accessToken));
    expect(mine.body.data.queueNumber).toBe(2);

    // Can't skip straight from WAITING to COMPLETED.
    const skip = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(doctor.accessToken))
      .send({ status: 'COMPLETED' });
    expect(skip.status).toBe(400);

    // Receptionist can't start a consultation.
    await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(doctor.accessToken))
      .send({ status: 'CALLED' });
    const recStart = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(receptionist.accessToken))
      .send({ status: 'IN_CONSULTATION' });
    expect(recStart.status).toBe(403);

    const started = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(doctor.accessToken))
      .send({ status: 'IN_CONSULTATION' });
    expect(started.status).toBe(200);
    expect(started.body.data.doctorId).toBe(doctor.profileId);

    // --- Doctor: consultation note with a private note.
    const note = await request(app)
      .post('/api/v1/medical-records')
      .set(authHeader(doctor.accessToken))
      .send({
        patientId: patient.profileId,
        symptoms: 'fever, headache',
        diagnosis: 'Suspected malaria',
        treatmentPlan: 'Antimalarial, fluids, rest',
        internalNote: 'Check for anaemia if not improving',
      });
    expect(note.status).toBe(201);

    // --- Prescription, then a partial dispense because stock is short.
    const med = await request(app)
      .post('/api/v1/pharmacy/medications')
      .set(authHeader(pharmacist.accessToken))
      .send({ name: 'Coartem', unitPrice: 12, stockQuantity: 10, reorderLevel: 5 });
    const rx = await request(app)
      .post('/api/v1/pharmacy/prescriptions')
      .set(authHeader(doctor.accessToken))
      .send({
        patientId: patient.profileId,
        items: [{ medicationId: med.body.data.id, quantity: 24, dosageInstructions: '4 tablets twice daily for 3 days' }],
      });
    expect(rx.status).toBe(201);

    await request(app)
      .patch(`/api/v1/pharmacy/prescriptions/${rx.body.data.id}/status`)
      .set(authHeader(pharmacist.accessToken))
      .send({ status: 'PROCESSING' });

    const tooMuch = await request(app)
      .patch(`/api/v1/pharmacy/prescriptions/${rx.body.data.id}/dispense`)
      .set(authHeader(pharmacist.accessToken))
      .send({});
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error.code).toBe('INSUFFICIENT_STOCK');

    const partial = await request(app)
      .patch(`/api/v1/pharmacy/prescriptions/${rx.body.data.id}/dispense`)
      .set(authHeader(pharmacist.accessToken))
      .send({ items: [{ medicationId: med.body.data.id, quantity: 10 }] });
    expect(partial.status).toBe(200);
    expect(partial.body.data.status).toBe('PARTIALLY_DISPENSED');
    expect(partial.body.data.items[0].remainingQuantity).toBe(14);

    // Restock, then hand over the rest.
    await request(app)
      .patch(`/api/v1/pharmacy/medications/${med.body.data.id}/stock`)
      .set(authHeader(pharmacist.accessToken))
      .send({ delta: 50, reason: 'delivery' });
    const rest = await request(app)
      .patch(`/api/v1/pharmacy/prescriptions/${rx.body.data.id}/dispense`)
      .set(authHeader(pharmacist.accessToken))
      .send({});
    expect(rest.body.data.status).toBe('DISPENSED');

    // --- Lab: sample, processing, result.
    const test = await request(app)
      .post('/api/v1/laboratory/tests')
      .set(authHeader(admin.accessToken))
      .send({ name: 'Malaria RDT', price: 10, turnaroundHours: 1 });
    const order = await request(app)
      .post('/api/v1/laboratory/orders')
      .set(authHeader(doctor.accessToken))
      .send({ patientId: patient.profileId, testIds: [test.body.data.id] });
    expect(order.body.data.status).toBe('REQUESTED');

    const earlyComplete = await request(app)
      .patch(`/api/v1/laboratory/orders/${order.body.data.id}/status`)
      .set(authHeader(labTech.accessToken))
      .send({ status: 'COMPLETED' });
    expect(earlyComplete.status).toBe(400);

    await request(app)
      .patch(`/api/v1/laboratory/orders/${order.body.data.id}/status`)
      .set(authHeader(labTech.accessToken))
      .send({ status: 'SAMPLE_COLLECTED' });
    await request(app)
      .patch(`/api/v1/laboratory/orders/${order.body.data.id}/status`)
      .set(authHeader(labTech.accessToken))
      .send({ status: 'IN_PROGRESS' });
    const result = await request(app)
      .patch(`/api/v1/laboratory/orders/${order.body.data.id}/result`)
      .set(authHeader(labTech.accessToken))
      .send({ labTestId: test.body.data.id, result: 'Positive (P. falciparum)' });
    expect(result.body.data.status).toBe('COMPLETED');

    const labList = await request(app).get('/api/v1/laboratory/orders').set(authHeader(labTech.accessToken));
    expect(labList.body.data[0].tests[0].name).toBe('Malaria RDT');
    expect(labList.body.data[0].patient.firstName).toBe('Chanda');

    // --- Finish the consultation.
    const done = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(doctor.accessToken))
      .send({ status: 'COMPLETED' });
    expect(done.body.data.status).toBe('COMPLETED');

    // --- Doctor sees the full record including the private note.
    const doctorView = await request(app)
      .get(`/api/v1/patients/${patient.profileId}/timeline`)
      .set(authHeader(doctor.accessToken));
    expect(doctorView.status).toBe(200);
    const consult = doctorView.body.data.find((e: { type: string }) => e.type === 'CONSULTATION');
    expect(consult.internalNote).toBe('Check for anaemia if not improving');
    expect(doctorView.body.data.map((e: { type: string }) => e.type)).toEqual(
      expect.arrayContaining(['CONSULTATION', 'TRIAGE', 'PRESCRIPTION', 'LAB_RESULT']),
    );

    // --- Patient sees their record, without the private note.
    const patientView = await request(app).get('/api/v1/patients/me/timeline').set(authHeader(patient.accessToken));
    expect(patientView.status).toBe(200);
    const patientConsult = patientView.body.data.find((e: { type: string }) => e.type === 'CONSULTATION');
    expect(patientConsult.diagnosis).toBe('Suspected malaria');
    expect(patientConsult.internalNote).toBeUndefined();

    // --- Another patient cannot read this patient's record.
    const snoop = await request(app)
      .get(`/api/v1/patients/${patient.profileId}/timeline`)
      .set(authHeader(other.accessToken));
    expect(snoop.status).toBe(403);
    const snoopRecord = await request(app)
      .get(`/api/v1/medical-records/${note.body.data.id}`)
      .set(authHeader(other.accessToken));
    expect(snoopRecord.status).toBe(403);
  });

  it('marks danger-sign symptoms as URGENT', async () => {
    const admin = await createAdmin();
    const receptionist = await createStaff(admin.accessToken, 'RECEPTIONIST');
    const patient = await registerPatient();

    const triage = await request(app)
      .post('/api/v1/triage/assessments')
      .set(authHeader(receptionist.accessToken))
      .send({
        patientId: patient.profileId,
        temperatureC: 36.9,
        systolicBloodPressure: 125,
        diastolicBloodPressure: 82,
        heartRateBpm: 88,
        symptoms: 'chest pain radiating to left arm',
        reasonForVisit: 'pain',
      });
    expect(triage.body.data.priority).toBe('URGENT');
  });

  it('lets a nurse triage, queue and call a patient and read the chart, but not start a consultation or write notes', async () => {
    const admin = await createAdmin();
    const nurse = await createStaff(admin.accessToken, 'NURSE');
    const doctor = await createStaff(admin.accessToken, 'DOCTOR');
    const patient = await registerPatient();

    const search = await request(app).get('/api/v1/patients?search=Test').set(authHeader(nurse.accessToken));
    expect(search.status).toBe(200);

    const triage = await request(app)
      .post('/api/v1/triage/assessments')
      .set(authHeader(nurse.accessToken))
      .send({
        patientId: patient.profileId,
        temperatureC: 37.0,
        systolicBloodPressure: 122,
        diastolicBloodPressure: 78,
        heartRateBpm: 80,
        symptoms: 'rash',
        reasonForVisit: 'skin rash',
      });
    expect(triage.status).toBe(201);

    const queued = await request(app)
      .post('/api/v1/queue')
      .set(authHeader(nurse.accessToken))
      .send({ patientId: patient.profileId, triageId: triage.body.data.id });
    expect(queued.status).toBe(201);

    const called = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(nurse.accessToken))
      .send({ status: 'CALLED' });
    expect(called.status).toBe(200);

    const start = await request(app)
      .patch(`/api/v1/queue/${queued.body.data.id}/status`)
      .set(authHeader(nurse.accessToken))
      .send({ status: 'IN_CONSULTATION' });
    expect(start.status).toBe(403);

    const note = await request(app)
      .post('/api/v1/medical-records')
      .set(authHeader(nurse.accessToken))
      .send({ patientId: patient.profileId, diagnosis: 'x' });
    expect(note.status).toBe(403);

    await request(app)
      .post('/api/v1/medical-records')
      .set(authHeader(doctor.accessToken))
      .send({ patientId: patient.profileId, diagnosis: 'Contact dermatitis' });
    const chart = await request(app)
      .get(`/api/v1/patients/${patient.profileId}/timeline`)
      .set(authHeader(nurse.accessToken));
    expect(chart.status).toBe(200);
    expect(chart.body.data.some((e: { diagnosis?: string }) => e.diagnosis === 'Contact dermatitis')).toBe(true);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: nurse.email, password: 'StaffPass123', module: 'NURSE' });
    expect(login.status).toBe(200);
  });

  it('blocks logging into the wrong portal', async () => {
    const patient = await registerPatient({ email: 'portal-test@example.com' });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: patient.email, password: 'SecurePass123', module: 'DOCTOR' });
    expect(res.status).toBe(401);
    const ok = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: patient.email, password: 'SecurePass123', module: 'PATIENT' });
    expect(ok.status).toBe(200);
  });
});
