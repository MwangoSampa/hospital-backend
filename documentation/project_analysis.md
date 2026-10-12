# Project Architecture & Security Analysis Report

## Executive Summary
This document provides a technical analysis of the **Smart Hospital Information Management System (Backend API)** codebase. The application is built using **TypeScript**, **Express 5**, **MySQL2**, **Drizzle ORM**, **Zod**, and **JSON Web Tokens (JWT)**.

---

## 1. Database Architecture & Connectivity

### Database Stack
- **DBMS**: MySQL 8.x
- **Driver**: `mysql2/promise` (v3.23.4)
- **ORM**: Drizzle ORM (`drizzle-orm/mysql2` v0.45.2)

### Connection Management
Database connection management is defined in [`src/db/client.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/db/client.ts):

1. **Connection Pooling**:
   ```typescript
   export const pool = mysql.createPool({
     uri: env.DATABASE_URL,
     connectionLimit: 10,
     waitForConnections: true,
   });
   ```
   - Utilizes a pooled MySQL connection (`mysql.createPool`) with a maximum of 10 concurrent connections.
   - Connections wait in queue when all 10 pool connections are occupied.

2. **Fail-Fast Health Verification**:
   ```typescript
   export async function checkDatabaseConnection(): Promise<void> {
     const connection = await pool.getConnection();
     try {
       await connection.ping();
     } finally {
       connection.release();
     }
   }
   ```
   - Executes during application startup in [`src/server.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/server.ts).
   - Ensures the database connection is verified via `.ping()` before accepting HTTP traffic. If MySQL is down, startup fails fast.

---

## 2. Controller Endpoints & API Routes

The backend uses Express 5 routing organized under the `/api/v1` namespace in [`src/app.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/app.ts).

### Endpoint Inventory & Operations

| Module | Route Endpoint | HTTP Methods | Core Operations |
| :--- | :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | `POST`, `GET` | Login, Registration, Token Refresh, Logout, Password Reset, Profile (`/me`) |
| **Users** | `/api/v1/users` | `GET`, `POST`, `PATCH` | User management, role updates, status modifications |
| **Patients** | `/api/v1/patients` | `GET`, `PATCH` | Patient search, profile retrieval, medical profile updates |
| **Doctors** | `/api/v1/doctors` | `GET`, `POST`, `PATCH` | Doctor profile listing, availability scheduling, department updates |
| **Appointments** | `/api/v1/appointments` | `GET`, `POST`, `PATCH` | Booking, rescheduling, status updates (COMPLETED/CANCELLED) |
| **Billing** | `/api/v1/billing` | `GET`, `POST`, `PATCH` | Invoice generation, line item additions, payment tracking |
| **Pharmacy** | `/api/v1/pharmacy` | `GET`, `POST`, `PATCH` | Prescription issuance, inventory updates, dispensation |
| **Laboratory** | `/api/v1/laboratory` | `GET`, `POST`, `PATCH` | Test request creation, result input, status tracking |
| **Notifications** | `/api/v1/notifications` | `GET`, `PATCH` | Reading alerts, marking notifications as read |
| **Reports** | `/api/v1/reports` | `GET` | System analytics and summary metrics |
| **Payment Requests** | `/api/v1/payment-requests` | `GET`, `POST`, `PATCH` | Generating digital payment requests & processing webhooks |

---

## 3. Data Validation & Database Insertion Flow

### Input Validation Middleware
Data validation is decoupled from controllers using **Zod** and a dedicated middleware in [`src/middleware/validate.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/middleware/validate.ts):

```typescript
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (schemas.body) req.body = schemas.body.parse(req.body);
    if (schemas.params) req.params = schemas.params.parse(req.params);
    if (schemas.query) {
      const parsedQuery = schemas.query.parse(req.query);
      Object.defineProperty(req, 'query', { value: parsedQuery, ... });
    }
    next();
  };
}
```

- **Runtime Schema Enforcement**: Incoming payloads (`req.body`, `req.params`, `req.query`) are validated and transformed before hitting controller handlers.
- **Strict Typing**: Invalid data immediately triggers a structured `ZodError` handled by [`src/middleware/errorHandler.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/middleware/errorHandler.ts), preventing invalid input from entering database insertion layers.

### Database Insertion & Mutation Pipeline
Data operations bypass direct SQL string concatenation, relying entirely on **Drizzle ORM** parameterized queries:
1. **Schema Definition**: Table definitions located in `src/db/schema/`.
2. **Type Safe Inserters**: Service files execute typed Drizzle queries (e.g., `db.insert(table).values(...)`).
3. **SQL Injection Prevention**: Parameterized queries guarantee protection against SQL injection attacks.

---

## 4. Security, Authentication & Authorization Architecture

### Authentication Mechanism (Dual-Token Pattern)

The authentication system implemented in [`src/modules/auth/token.service.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/modules/auth/token.service.ts) utilizes a **dual-token architecture**:

1. **Short-Lived Access Tokens**:
   - **Type**: JSON Web Token (JWT).
   - **Expiration**: `15m` (configurable via `JWT_ACCESS_EXPIRES_IN`).
   - **Payload**: User ID (`sub`), email (`email`), role (`role`).
   - **Transport**: `Authorization: Bearer <token>` header.
   - **Verification**: Verified using `JWT_ACCESS_SECRET` via `authenticate` middleware.

2. **Long-Lived Refresh Tokens**:
   - **Type**: Cryptographically secure opaque hex strings generated via `crypto.randomBytes(48)`.
   - **Expiration**: `7d` (configurable via `JWT_REFRESH_EXPIRES_IN`).
   - **Storage & Hashing**: Only **SHA-256 hashes** of refresh tokens are stored in the database (`refresh_tokens` table). In the event of a database compromise, raw tokens cannot be recovered.
   - **Transport**: Stored in client HTTP-only, secure, `SameSite` cookies to mitigate XSS exposure.

### Authorization & RBAC
Authorization is enforced at two levels in [`src/middleware/auth.ts`](file:///c:/Learning%20code/GitHub%20Projects/Mwango%27s%20Hospital/hospital-backend/src/middleware/auth.ts):

1. **Role-Based Access Control Middleware (`authorize`)**:
   ```typescript
   export function authorize(...allowedRoles: UserRole[]) {
     return (req: Request, _res: Response, next: NextFunction): void => {
       if (!allowedRoles.includes(req.user.role)) {
         next(new ForbiddenError('You do not have permission to perform this action'));
         return;
       }
       next();
     };
   }
   ```
   - System Roles: `ADMIN`, `DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `LAB_TECHNICIAN`, `PATIENT`.

2. **Resource-Level Authorization**:
   - Service layers verify ownership or relationships (e.g., a patient can only view/update their own profile unless accessed by authorized staff members).

### Additional Security Controls
- **Password Security**: Passwords hashed using `bcryptjs` before storage.
- **HTTP Hardening**:
  - `helmet()` for standard security header enforcement.
  - Restricted CORS configured via `env.CLIENT_URL`.
  - Rate limiting via `express-rate-limit` (default: 100 requests per 15 minutes).
  - Payload size limits set to `1mb`.
