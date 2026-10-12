CREATE TABLE `patient_queue` (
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
CREATE TABLE `triage_records` (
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
CREATE TABLE `clinical_records` (
	`id` varchar(36) NOT NULL,
	`patient_id` varchar(36) NOT NULL,
	`doctor_id` varchar(36) NOT NULL,
	`appointment_id` varchar(36),
	`consultation_notes` text,
	`symptoms` text,
	`diagnosis` text,
	`treatment_plan` text,
	`allergies` text,
	`relevant_medical_history` text,
	`internal_note` text,
	`follow_up_date` date,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `clinical_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `notifications` MODIFY COLUMN `type` enum('APPOINTMENT_REMINDER','APPOINTMENT_CONFIRMED','APPOINTMENT_CANCELLED','LAB_RESULT','PRESCRIPTION_READY','LOW_STOCK','WORKFLOW_UPDATE','FOLLOW_UP_REMINDER','GENERAL') NOT NULL;--> statement-breakpoint
ALTER TABLE `prescriptions` MODIFY COLUMN `status` enum('PENDING','PROCESSING','DISPENSED','PARTIALLY_DISPENSED','UNAVAILABLE','CANCELLED') NOT NULL DEFAULT 'PENDING';--> statement-breakpoint
-- Lab order status 'ORDERED' was renamed to 'REQUESTED'. Widen the enum first,
-- move existing rows across, then narrow it - so no existing order is lost.
ALTER TABLE `lab_orders` MODIFY COLUMN `status` enum('ORDERED','REQUESTED','SAMPLE_COLLECTED','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'REQUESTED';--> statement-breakpoint
UPDATE `lab_orders` SET `status` = 'REQUESTED' WHERE `status` = 'ORDERED';--> statement-breakpoint
ALTER TABLE `lab_orders` MODIFY COLUMN `status` enum('REQUESTED','SAMPLE_COLLECTED','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'REQUESTED';--> statement-breakpoint
ALTER TABLE `medications` ADD `category` varchar(100);--> statement-breakpoint
ALTER TABLE `medications` ADD `batch_number` varchar(100);--> statement-breakpoint
ALTER TABLE `medications` ADD `expiry_date` timestamp;--> statement-breakpoint
ALTER TABLE `prescription_items` ADD `dispensed_quantity` int DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `prescription_items` pi JOIN `prescriptions` p ON p.`id` = pi.`prescription_id` SET pi.`dispensed_quantity` = pi.`quantity` WHERE p.`status` = 'DISPENSED';--> statement-breakpoint
ALTER TABLE `lab_orders` ADD `sample_collected_at` timestamp;--> statement-breakpoint
ALTER TABLE `lab_orders` ADD `report_file_url` varchar(500);--> statement-breakpoint
ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_triage_id_triage_records_id_fk` FOREIGN KEY (`triage_id`) REFERENCES `triage_records`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `patient_queue` ADD CONSTRAINT `patient_queue_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `triage_records` ADD CONSTRAINT `triage_records_recorded_by_user_id_users_id_fk` FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clinical_records` ADD CONSTRAINT `clinical_records_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clinical_records` ADD CONSTRAINT `clinical_records_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clinical_records` ADD CONSTRAINT `clinical_records_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `patient_queue_status_idx` ON `patient_queue` (`status`);