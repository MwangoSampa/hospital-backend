# API Architecture & Endpoint Documentation

## Executive Overview
This directory contains official technical documentation for the **Smart Hospital Information Management System (Backend API)**.

---

## 1. RESTful Endpoint Directory

All endpoints are organized logically under the `/api/v1` base route namespace using standard RESTful HTTP methods.

### AI Clinical Assistance Module (`/api/v1/ai`)

These endpoints are decision-support tools for authorized staff, not diagnostic or prescribing services. The server sends only the context supplied in the request to Groq; do not include patient identifiers unless your privacy, consent, and data-processing controls allow it. Configure `GROQ_API_KEY` (and optionally `GROQ_MODEL`) in the server environment before use.

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/ai/doctor/assist` | Clinical question and optional structured clinical context | `ADMIN`, `DOCTOR` |
| `POST` | `/api/v1/ai/laboratory/interpret` | Summarize supplied laboratory results and identify patterns | `ADMIN`, `DOCTOR`, `LAB_TECHNICIAN` |

`POST /ai/doctor/assist` body: `{ "question": "...", "clinicalContext": { "age": 45, "symptoms": ["..."], "vitals": { "bloodPressure": "..." } } }`.

`POST /ai/laboratory/interpret` body: `{ "results": [{ "testName": "Hemoglobin", "value": "10.2", "unit": "g/dL", "referenceRange": "12-16", "flag": "LOW" }], "clinicalContext": { "age": 32 } }`.

Both return `data.response`, a mandatory clinician-review `data.disclaimer`, and the configured `data.model`. When no AI key (GROQ_API_KEY) is configured, they return `503 AI_NOT_CONFIGURED`.

### 🔑 Authentication Module (`/api/v1/auth`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Register a new patient account | Public |
| `POST` | `/api/v1/auth/login` | Authenticate user & receive access token + refresh cookie | Public |
| `POST` | `/api/v1/auth/refresh` | Issue new access token using refresh cookie | Public (Cookie required) |
| `POST` | `/api/v1/auth/logout` | Revoke refresh token & clear auth cookie | Authenticated |
| `POST` | `/api/v1/auth/staff` | Register a staff member (`DOCTOR`, `RECEPTIONIST`, etc.) | `ADMIN` |
| `GET` | `/api/v1/auth/me` | Retrieve profile of currently logged-in user | Authenticated |
| `POST` | `/api/v1/auth/change-password` | Update current user password | Authenticated |

---

### 👤 User Management Module (`/api/v1/users`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users` | List system users with pagination & search | `ADMIN` |
| `GET` | `/api/v1/users/:id` | Fetch specific user details | `ADMIN` |
| `PATCH` | `/api/v1/users/:id` | Update user status or role | `ADMIN` |

---

### 🏥 Patient Management Module (`/api/v1/patients`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/patients` | List/search patient records | Staff Roles (`ADMIN`, `DOCTOR`, `RECEPTIONIST`, etc.) |
| `GET` | `/api/v1/patients/me` | Fetch logged-in patient's own profile | `PATIENT` |
| `GET` | `/api/v1/patients/:id` | Fetch detailed medical profile | Staff or Owner Patient |
| `PATCH` | `/api/v1/patients/:id` | Update patient profile fields | Staff or Owner Patient |

---

### 👨‍⚕️ Doctor & Schedule Module (`/api/v1/doctors`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/doctors` | List doctors & specialties | Authenticated |
| `GET` | `/api/v1/doctors/:id` | Get doctor details | Authenticated |
| `PATCH` | `/api/v1/doctors/:id` | Update doctor profile details | `ADMIN` / Doctor Owner |
| `GET` | `/api/v1/doctors/:id/availability` | Fetch doctor availability schedule | Authenticated |
| `PUT` | `/api/v1/doctors/:id/availability` | Update working hours/availability | Doctor Owner / `ADMIN` |

---

### 📅 Appointment Module (`/api/v1/appointments`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/appointments` | Book a new appointment slot | Authenticated |
| `GET` | `/api/v1/appointments` | List/filter appointments | Authenticated |
| `GET` | `/api/v1/appointments/:id` | Fetch specific appointment | Authenticated |
| `PATCH` | `/api/v1/appointments/:id/cancel` | Cancel an appointment slot | Authenticated |
| `PATCH` | `/api/v1/appointments/:id/confirm`| Confirm scheduled appointment | Staff / Doctor |
| `PATCH` | `/api/v1/appointments/:id/complete`| Mark appointment completed | Doctor |

---

### 💳 Billing & Invoice Module (`/api/v1/billing`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/billing` | Create new patient invoice | `ADMIN`, `RECEPTIONIST` |
| `GET` | `/api/v1/billing` | List/filter invoices | Authenticated |
| `GET` | `/api/v1/billing/:id` | Fetch invoice & line items | Authenticated |
| `POST` | `/api/v1/billing/:id/payments` | Record payment against invoice | `ADMIN`, `RECEPTIONIST` |
| `PATCH` | `/api/v1/billing/:id/cancel` | Cancel invoice | `ADMIN`, `RECEPTIONIST` |

---

### 💊 Pharmacy Module (`/api/v1/pharmacy`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/pharmacy/medications` | Add new drug to inventory | `ADMIN`, `PHARMACIST` |
| `GET` | `/api/v1/pharmacy/medications` | List medication stock | Authenticated |
| `GET` | `/api/v1/pharmacy/medications/:id` | Get medication details | Authenticated |
| `PATCH` | `/api/v1/pharmacy/medications/:id` | Update medication details | `ADMIN`, `PHARMACIST` |
| `PATCH` | `/api/v1/pharmacy/medications/:id/stock` | Adjust stock quantities | `ADMIN`, `PHARMACIST` |
| `POST` | `/api/v1/pharmacy/prescriptions` | Issue prescription | `DOCTOR` |
| `GET` | `/api/v1/pharmacy/prescriptions` | List prescriptions | Authenticated |
| `PATCH` | `/api/v1/pharmacy/prescriptions/:id/dispense` | Mark prescription dispensed | `ADMIN`, `PHARMACIST` |

---

### 🔬 Laboratory Module (`/api/v1/laboratory`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/laboratory/tests` | Create lab test type | `ADMIN`, `LAB_TECHNICIAN` |
| `GET` | `/api/v1/laboratory/tests` | List available lab tests | Authenticated |
| `POST` | `/api/v1/laboratory/orders` | Order lab test for patient | `DOCTOR` |
| `GET` | `/api/v1/laboratory/orders` | List lab orders | Authenticated |
| `PATCH` | `/api/v1/laboratory/orders/:id/result` | Record test results | `ADMIN`, `LAB_TECHNICIAN` |

---

### 📱 Payment Requests Module (`/api/v1/payment-requests`)

| Method | Endpoint Path | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/payment-requests` | Create digital payment request | `ADMIN`, `RECEPTIONIST` |
| `GET` | `/api/v1/payment-requests/pending` | Fetch pending requests for patient | `PATIENT` |
| `GET` | `/api/v1/payment-requests/:id` | View one payment request | `ADMIN`, `RECEPTIONIST`, own `PATIENT` |
| `POST` | `/api/v1/payment-requests/:id/confirm` | Patient approves (PIN) or cancels in the app | `PATIENT` |
| `POST` | `/api/v1/payment-requests/:id/resolve` | Settle a stuck pending request by hand | `ADMIN` |

---

## 2. Payload Format & Data Validation

All requests sending data (`POST`, `PUT`, `PATCH`) require JSON body payload format:
- **Header**: `Content-Type: application/json`
- **Validation**: Enforced using **Zod** schemas in middleware prior to database operations.

---

## 3. JWT Authentication & Security Deep Dive

### Dual-Token Architecture

```
Client               Server                     Database
  |                     |                          |
  |--- POST /login ---->|                          |
  |<-- Access Token ----|-- Store Hashed Refresh ->| (refresh_tokens table)
  |    + Cookie --------|                          |
  |                     |                          |
  |--- Bearer Token --->|-- Validate Access JWT -->|
  |    (Protected API)  |                          |
```

#### A. JSON Web Token (Access Token)
- **Token Format**: Standard JSON Web Token (JWT) consisting of `Header.Payload.Signature`.
- **Transmission**: Sent via HTTP Authorization header:
  ```http
  Authorization: Bearer <your_access_token>
  ```
- **Expiration**: `15 minutes` (configured in `.env` via `JWT_ACCESS_EXPIRES_IN`).
- **Signature Secret**: `JWT_ACCESS_SECRET`.
- **Payload Structure**:
  ```json
  {
    "sub": "usr_9a8b7c6d5e4f",
    "email": "doctor.smith@hospital.com",
    "role": "DOCTOR",
    "iat": 1758370000,
    "exp": 1758370900
  }
  ```

#### B. Refresh Token
- **Format**: Cryptographically secure 48-byte random hexadecimal string (`crypto.randomBytes(48)`).
- **Expiration**: `7 days` (configured in `.env` via `JWT_REFRESH_EXPIRES_IN`).
- **Storage & Security**:
  - The server **never** stores raw refresh tokens in the database.
  - Only a **SHA-256 hash** of the token is saved in the `refresh_tokens` database table.
  - If the database is compromised, an attacker cannot construct raw refresh tokens to impersonate users.
- **Transport**: Transmitted via HTTP-only, Secure `SameSite` cookies to prevent client-side JavaScript access (mitigating XSS vulnerability vectors).

---

## 4. Postman Quickstart Guide

### Step 1: Start Database & Server
```powershell
# Run database migrations
npm run db:migrate

# Start local server
npm run dev
```

### Step 2: Set up Postman Environment
- Set Base URL variable: `http://localhost:4000`

### Step 3: Login Example (`POST /api/v1/auth/login`)
- **Headers**: `Content-Type: application/json`
- **Body**:
  ```json
  {
    "email": "john.doe@example.com",
    "password": "Password123!"
  }
  ```
- **Response**:
  ```json
  {
    "user": {
      "id": "usr_123",
      "email": "john.doe@example.com",
      "role": "PATIENT"
    },
    "accessToken": "eyJhbGciOiJIUzI1Ni..."
  }
  ```

### Step 4: Making Authenticated Requests
- In Postman, open the **Authorization** tab.
- Select Type: **Bearer Token**.
- Paste the `accessToken`.
- Perform GET/POST/PATCH requests to endpoints such as `/api/v1/patients/me`.
