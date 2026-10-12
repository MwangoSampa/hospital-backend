import { sql } from 'drizzle-orm';
import { db, pool } from '../../src/db/client';

const TABLES = [
  'patient_queue',
  'triage_records',
  'clinical_records',
  'audit_logs',
  'payment_requests',
  'notification_deliveries',
  'notifications',
  'lab_order_items',
  'lab_orders',
  'lab_tests',
  'prescription_items',
  'prescriptions',
  'medications',
  'payments',
  'invoice_items',
  'invoices',
  'appointments',
  'doctor_availability',
  'doctor_profiles',
  'patient_profiles',
  'refresh_tokens',
  'users',
];

/**
 * Wipes every table between tests so each test starts from a clean slate.
 * MySQL has no single `TRUNCATE ... CASCADE` like Postgres - foreign key
 * checks have to be turned off for the duration of the sweep instead, since
 * these tables reference each other and TRUNCATE order would otherwise
 * matter.
 */
export async function resetDatabase(): Promise<void> {
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
  for (const table of TABLES) {
    await db.execute(sql.raw(`TRUNCATE TABLE ${table}`));
  }
  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}