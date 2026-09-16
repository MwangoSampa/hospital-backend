import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';
import { resetDatabase, closeDatabase } from '../helpers/db';
import { registerPatient, createAdmin, createStaff, authHeader } from '../helpers/factories';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe('GET /api/v1/patients/me', () => {
  it("returns the logged-in patient's own profile", async () => {
    const patient = await registerPatient({ email: 'myprofile@example.com', address: '1 Test Lane' });

    const res = await request(app).get('/api/v1/patients/me').set(authHeader(patient.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('myprofile@example.com');
    expect(res.body.data.address).toBe('1 Test Lane');
  });
});

describe('GET /api/v1/patients', () => {
  it('allows staff (doctor) to list patients', async () => {
    const admin = await createAdmin();
    const doctor = await createStaff(admin.accessToken, 'DOCTOR');
    await registerPatient({ email: 'searchable@example.com' });

    const res = await request(app).get('/api/v1/patients').set(authHeader(doctor.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects a patient trying to list all patients', async () => {
    const patient = await registerPatient();

    const res = await request(app).get('/api/v1/patients').set(authHeader(patient.accessToken));

    expect(res.status).toBe(403);
  });

  it('supports searching by name', async () => {
    const admin = await createAdmin();
    await registerPatient({ email: 'findme@example.com', firstName: 'Zebra', lastName: 'Unique' });
    await registerPatient({ email: 'other@example.com', firstName: 'Someone', lastName: 'Else' });

    const res = await request(app).get('/api/v1/patients?search=Zebra').set(authHeader(admin.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.some((p: { firstName: string }) => p.firstName === 'Zebra')).toBe(true);
  });
});

describe('GET /api/v1/patients/:id', () => {
  it('allows a patient to view their own record by id', async () => {
    const patient = await registerPatient({ email: 'ownrecord@example.com' });
    const meRes = await request(app).get('/api/v1/patients/me').set(authHeader(patient.accessToken));
    const patientProfileId = meRes.body.data.id;

    const res = await request(app)
      .get(`/api/v1/patients/${patientProfileId}`)
      .set(authHeader(patient.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('ownrecord@example.com');
  });

  it("rejects a patient viewing another patient's record", async () => {
    const patientA = await registerPatient({ email: 'pa@example.com' });
    const patientB = await registerPatient({ email: 'pb@example.com' });

    const meResB = await request(app).get('/api/v1/patients/me').set(authHeader(patientB.accessToken));
    const patientBProfileId = meResB.body.data.id;

    const res = await request(app)
      .get(`/api/v1/patients/${patientBProfileId}`)
      .set(authHeader(patientA.accessToken));

    expect(res.status).toBe(403);
  });

  it('allows staff to view any patient record', async () => {
    const admin = await createAdmin();
    const patient = await registerPatient({ email: 'viewedbystaff@example.com' });
    const meRes = await request(app).get('/api/v1/patients/me').set(authHeader(patient.accessToken));

    const res = await request(app)
      .get(`/api/v1/patients/${meRes.body.data.id}`)
      .set(authHeader(admin.accessToken));

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('viewedbystaff@example.com');
  });

  it('returns 404 for a patient profile that does not exist', async () => {
    const admin = await createAdmin();

    const res = await request(app)
      .get('/api/v1/patients/00000000-0000-0000-0000-000000000000')
      .set(authHeader(admin.accessToken));

    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/v1/patients/:id', () => {
  it('allows a patient to update their own address', async () => {
    const patient = await registerPatient({ email: 'updateaddress@example.com' });
    const meRes = await request(app).get('/api/v1/patients/me').set(authHeader(patient.accessToken));

    const res = await request(app)
      .patch(`/api/v1/patients/${meRes.body.data.id}`)
      .set(authHeader(patient.accessToken))
      .send({ address: '99 New Address Rd' });

    expect(res.status).toBe(200);
    expect(res.body.data.address).toBe('99 New Address Rd');
  });

  it("rejects a patient updating another patient's record", async () => {
    const patientA = await registerPatient({ email: 'upa@example.com' });
    const patientB = await registerPatient({ email: 'upb@example.com' });
    const meResB = await request(app).get('/api/v1/patients/me').set(authHeader(patientB.accessToken));

    const res = await request(app)
      .patch(`/api/v1/patients/${meResB.body.data.id}`)
      .set(authHeader(patientA.accessToken))
      .send({ address: 'Hacked Address' });

    expect(res.status).toBe(403);
  });
});