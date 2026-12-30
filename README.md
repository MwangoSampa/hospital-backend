# Smart Mobile Hospital Management App – Backend

REST API for a mobile hospital management app, built as my final-year BSc Information Systems project at NIPA (2026). It brings reception, doctors, pharmacy, laboratory, billing and administration onto one system.

## Tech stack
- Node.js, Express, TypeScript
- MySQL with Drizzle ORM (schema, migrations, type-safe queries)
- JWT authentication, bcrypt password hashing
- Vitest for unit tests
- Brevo HTTP API for email
- Deployed on Render with continuous deployment from GitHub

## Features
- REST API under `/api/v1` with modules for auth, patients, appointments, triage and queue, clinical records, pharmacy, laboratory, billing, payments, reports and notifications
- Role-based access control: the server checks each user's role before any action
- Triage that sets queue priority from vital signs and explains why
- Smart Pay: a simulated payment gateway for Airtel Money, MTN MoMo, bank and insurance, where the patient approves with a PIN
- Appointment emails (booked, confirmed, moved, cancelled), with each delivery status logged
- Money stored as decimals so totals are exact

## Security
- Passwords hashed with bcrypt, never stored in plain text
- JWT sessions that expire after one day
- All input validated before it reaches the business logic
- Security headers and an audit log of important actions

## Running locally
1. Clone the repo and run `npm install`
2. Copy `.env.example` to `.env` and fill in the database URL and secrets
3. Run the migrations, then `npm run dev`

## Testing
`npm test` runs the Vitest unit tests for the payment service.
