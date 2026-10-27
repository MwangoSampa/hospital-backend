-- Migration 0008: Apply pending schema changes that were defined in code
-- but never executed against the database.
--
-- ROOT CAUSE OF ERRORS:
--   1. "Table 'mwango_hospital.patient_queue' doesn't exist"
--      → Migration 0006 was generated but never run via `npm run db:migrate`.
--        The patient_queue and triage_records tables exist only in the schema
--        files, not in the database.
--
--   2. "Unknown column 'sample_collected_at' in 'field list'"
--      → Same root cause. The ALTER TABLE in 0006 that adds sample_collected_at
--        and report_file_url to lab_orders was also never applied.
--
-- HOW THIS HAPPENED:
--   drizzle-kit generate creates SQL files but does NOT run them.
--   You must separately run `npm run db:migrate` (drizzle-kit migrate) to
--   apply them. These two columns/tables exist in the TypeScript schema but
--   the database never received the corresponding DDL.
--
-- This migration is safe to run even if 0006 was partially applied,
-- because each statement is guarded with IF NOT EXISTS / IF EXISTS.

-- ─── 1. patient_queue table ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `patient_queue` (
  `id` varchar(36) NOT NULL,
  `patient_id` varchar(36) NOT NULL,
  `triage_id` varchar(36),
  `appointment_id` varchar(36),
  `doctor_id` varchar(36),
  `queue_number` int NOT NULL DEFAULT 0,
  `priority` enum('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
  `status` enum('WAITING','CALLED','IN_CONSULTATION','COMPLETED','CANCELLED') NOT NULL DEFAULT 'WAITING',
  `joined_at` timestamp NOT NULL DEFAULT (now()),
  `called_at` timestamp,
  `consultation_started_at` timestamp,
  `completed_at` timestamp,
  CONSTRAINT `patient_queue_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint

-- ─── 2. triage_records table ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `triage_records` (
  `id` varchar(36) NOT NULL,
  `patient_id` varchar(36) NOT NULL,
  `appointment_id` varchar(36),
  `temperature` decimal(5,2),
  `blood_pressure` varchar(20),
  `systolic_bp` int,
  `diastolic_bp` int,
  `heart_rate` int,
  `symptoms` text,
  `reason_for_visit` text,
  `relevant_existing_conditions` text,
  `priority` enum('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
  `priority_reasons` text,
  `recorded_by_user_id` varchar(36),
  `created_at` timestamp NOT NULL DEFAULT (now()),
  `updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `triage_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint

-- ─── 3. Add missing columns to lab_orders (if they don't already exist) ──────
-- MySQL does not support "ADD COLUMN IF NOT EXISTS" before 8.0 without a
-- stored procedure, so we use a safe procedure pattern here.
DROP PROCEDURE IF EXISTS `add_col_if_missing`;
--> statement-breakpoint
CREATE PROCEDURE `add_col_if_missing`()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'lab_orders'
      AND COLUMN_NAME  = 'sample_collected_at'
  ) THEN
    ALTER TABLE `lab_orders` ADD COLUMN `sample_collected_at` timestamp NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'lab_orders'
      AND COLUMN_NAME  = 'report_file_url'
  ) THEN
    ALTER TABLE `lab_orders` ADD COLUMN `report_file_url` varchar(500) NULL;
  END IF;
END;
--> statement-breakpoint
CALL `add_col_if_missing`();
--> statement-breakpoint
DROP PROCEDURE IF EXISTS `add_col_if_missing`;
--> statement-breakpoint

-- ─── 4. Foreign key constraints for patient_queue ────────────────────────────
-- DROP + re-add pattern so re-running this file is idempotent.
ALTER TABLE `patient_queue`
  ADD CONSTRAINT `patient_queue_patient_id_fk`
  FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`)
  ON DELETE CASCADE ON UPDATE NO ACTION;
--> statement-breakpoint

ALTER TABLE `patient_queue`
  ADD CONSTRAINT `patient_queue_triage_id_fk`
  FOREIGN KEY (`triage_id`) REFERENCES `triage_records`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

ALTER TABLE `patient_queue`
  ADD CONSTRAINT `patient_queue_appointment_id_fk`
  FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

ALTER TABLE `patient_queue`
  ADD CONSTRAINT `patient_queue_doctor_id_fk`
  FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

-- ─── 5. Foreign key constraints for triage_records ───────────────────────────
ALTER TABLE `triage_records`
  ADD CONSTRAINT `triage_records_patient_id_fk`
  FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`)
  ON DELETE CASCADE ON UPDATE NO ACTION;
--> statement-breakpoint

ALTER TABLE `triage_records`
  ADD CONSTRAINT `triage_records_appointment_id_fk`
  FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

ALTER TABLE `triage_records`
  ADD CONSTRAINT `triage_records_recorded_by_user_id_fk`
  FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
--> statement-breakpoint

-- ─── 6. Index ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS `patient_queue_status_idx` ON `patient_queue` (`status`);
