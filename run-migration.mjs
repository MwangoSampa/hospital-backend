/**
 * run-migration.mjs
 * Applies the pending schema changes directly to the database using mysql2.
 * Run with: node run-migration.mjs
 */
import mysql from 'mysql2/promise';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { config } from 'dotenv';

config(); // load .env

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('❌  DATABASE_URL is not set in .env');
  process.exit(1);
}

const conn = await mysql.createConnection(DATABASE_URL);
console.log('✅  Connected to database\n');

// ── 1. patient_queue ──────────────────────────────────────────────────────────
try {
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS \`patient_queue\` (
      \`id\` varchar(36) NOT NULL,
      \`patient_id\` varchar(36) NOT NULL,
      \`triage_id\` varchar(36),
      \`appointment_id\` varchar(36),
      \`doctor_id\` varchar(36),
      \`queue_number\` int NOT NULL DEFAULT 0,
      \`priority\` enum('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
      \`status\` enum('WAITING','CALLED','IN_CONSULTATION','COMPLETED','CANCELLED') NOT NULL DEFAULT 'WAITING',
      \`joined_at\` timestamp NOT NULL DEFAULT (now()),
      \`called_at\` timestamp NULL,
      \`consultation_started_at\` timestamp NULL,
      \`completed_at\` timestamp NULL,
      CONSTRAINT \`patient_queue_id\` PRIMARY KEY(\`id\`)
    )
  `);
  console.log('✅  patient_queue table — OK');
} catch (e) {
  console.error('❌  patient_queue:', e.message);
}

// ── 2. triage_records ─────────────────────────────────────────────────────────
try {
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS \`triage_records\` (
      \`id\` varchar(36) NOT NULL,
      \`patient_id\` varchar(36) NOT NULL,
      \`appointment_id\` varchar(36),
      \`temperature\` decimal(5,2),
      \`blood_pressure\` varchar(20),
      \`systolic_bp\` int,
      \`diastolic_bp\` int,
      \`heart_rate\` int,
      \`symptoms\` text,
      \`reason_for_visit\` text,
      \`relevant_existing_conditions\` text,
      \`priority\` enum('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
      \`priority_reasons\` text,
      \`recorded_by_user_id\` varchar(36),
      \`created_at\` timestamp NOT NULL DEFAULT (now()),
      \`updated_at\` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT \`triage_records_id\` PRIMARY KEY(\`id\`)
    )
  `);
  console.log('✅  triage_records table — OK');
} catch (e) {
  console.error('❌  triage_records:', e.message);
}

// ── 3. lab_orders.sample_collected_at ────────────────────────────────────────
try {
  const [rows] = await conn.execute(`
    SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'lab_orders'
      AND COLUMN_NAME  = 'sample_collected_at'
  `);
  if (rows[0].cnt === 0) {
    await conn.execute(`ALTER TABLE \`lab_orders\` ADD COLUMN \`sample_collected_at\` timestamp NULL`);
    console.log('✅  lab_orders.sample_collected_at — ADDED');
  } else {
    console.log('✅  lab_orders.sample_collected_at — already exists');
  }
} catch (e) {
  console.error('❌  lab_orders.sample_collected_at:', e.message);
}

// ── 4. lab_orders.report_file_url ─────────────────────────────────────────────
try {
  const [rows] = await conn.execute(`
    SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'lab_orders'
      AND COLUMN_NAME  = 'report_file_url'
  `);
  if (rows[0].cnt === 0) {
    await conn.execute(`ALTER TABLE \`lab_orders\` ADD COLUMN \`report_file_url\` varchar(500) NULL`);
    console.log('✅  lab_orders.report_file_url — ADDED');
  } else {
    console.log('✅  lab_orders.report_file_url — already exists');
  }
} catch (e) {
  console.error('❌  lab_orders.report_file_url:', e.message);
}

// ── 5. FK constraints for patient_queue ──────────────────────────────────────
const fkConstraints = [
  {
    name: 'patient_queue_patient_id_fk',
    sql: 'ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_patient_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE CASCADE',
  },
  {
    name: 'patient_queue_triage_id_fk',
    sql: 'ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_triage_id_fk` FOREIGN KEY (`triage_id`) REFERENCES `triage_records`(`id`) ON DELETE SET NULL',
  },
  {
    name: 'patient_queue_appointment_id_fk',
    sql: 'ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_appointment_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE SET NULL',
  },
  {
    name: 'patient_queue_doctor_id_fk',
    sql: 'ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_doctor_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles`(`id`) ON DELETE SET NULL',
  },
  {
    name: 'triage_records_patient_id_fk',
    sql: 'ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_patient_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE CASCADE',
  },
  {
    name: 'triage_records_appointment_id_fk',
    sql: 'ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_appointment_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE SET NULL',
  },
  {
    name: 'triage_records_recorded_by_user_id_fk',
    sql: 'ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_recorded_by_user_id_fk` FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL',
  },
];

for (const fk of fkConstraints) {
  try {
    const [existing] = await conn.execute(`
      SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE()
        AND CONSTRAINT_NAME = '${fk.name}'
    `);
    if (existing[0].cnt === 0) {
      await conn.execute(fk.sql);
      console.log(`✅  FK ${fk.name} — ADDED`);
    } else {
      console.log(`✅  FK ${fk.name} — already exists`);
    }
  } catch (e) {
    console.error(`❌  FK ${fk.name}:`, e.message);
  }
}

// ── 6. Index ──────────────────────────────────────────────────────────────────
try {
  const [existing] = await conn.execute(`
    SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME  = 'patient_queue'
      AND INDEX_NAME  = 'patient_queue_status_idx'
  `);
  if (existing[0].cnt === 0) {
    await conn.execute(`CREATE INDEX \`patient_queue_status_idx\` ON \`patient_queue\` (\`status\`)`);
    console.log('✅  Index patient_queue_status_idx — ADDED');
  } else {
    console.log('✅  Index patient_queue_status_idx — already exists');
  }
} catch (e) {
  console.error('❌  Index:', e.message);
}

await conn.end();
console.log('\n🎉  Migration complete. You can delete this file now.');
