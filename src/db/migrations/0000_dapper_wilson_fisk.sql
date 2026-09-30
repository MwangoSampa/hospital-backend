CREATE TABLE `users` (
    `id` varchar(36) NOT NULL,
    `email` varchar(255) NOT NULL,
    `password_hash` varchar(255) NOT NULL,
    `first_name` varchar(100) NOT NULL,
    `last_name` varchar(100) NOT NULL,
    `phone` varchar(30),
    `role` enum(
        'PATIENT',
        'DOCTOR',
        'ADMIN',
        'RECEPTIONIST',
        'PHARMACIST',
        'LAB_TECHNICIAN'
    ) NOT NULL,
    `is_active` boolean NOT NULL DEFAULT true,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `users_id` PRIMARY KEY (`id`),
    CONSTRAINT `users_email_unique` UNIQUE (`email`)
);
--> statement-breakpoint
CREATE TABLE `refresh_tokens` (
    `id` varchar(36) NOT NULL,
    `user_id` varchar(36) NOT NULL,
    `token_hash` varchar(255) NOT NULL,
    `expires_at` timestamp NOT NULL,
    `revoked_at` timestamp,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    CONSTRAINT `refresh_tokens_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `patient_profiles` (
    `id` varchar(36) NOT NULL,
    `user_id` varchar(36) NOT NULL,
    `date_of_birth` date NOT NULL,
    `gender` enum('MALE', 'FEMALE', 'OTHER') NOT NULL,
    `address` varchar(255),
    `emergency_contact_name` varchar(150),
    `emergency_contact_phone` varchar(30),
    `blood_group` varchar(5),
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `patient_profiles_id` PRIMARY KEY (`id`),
    CONSTRAINT `patient_profiles_user_id_unique` UNIQUE (`user_id`)
);
--> statement-breakpoint
CREATE TABLE `doctor_availability` (
    `id` varchar(36) NOT NULL,
    `doctor_id` varchar(36) NOT NULL,
    `day_of_week` int NOT NULL,
    `start_time` varchar(5) NOT NULL,
    `end_time` varchar(5) NOT NULL,
    `slot_duration_minutes` int NOT NULL DEFAULT 30,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    CONSTRAINT `doctor_availability_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `doctor_profiles` (
    `id` varchar(36) NOT NULL,
    `user_id` varchar(36) NOT NULL,
    `specialty` varchar(150) NOT NULL,
    `license_number` varchar(100) NOT NULL,
    `bio` varchar(1000),
    `consultation_fee` decimal(10, 2),
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `doctor_profiles_id` PRIMARY KEY (`id`),
    CONSTRAINT `doctor_profiles_user_id_unique` UNIQUE (`user_id`),
    CONSTRAINT `doctor_profiles_license_number_unique` UNIQUE (`license_number`)
);
--> statement-breakpoint
CREATE TABLE `appointments` (
    `id` varchar(36) NOT NULL,
    `patient_id` varchar(36) NOT NULL,
    `doctor_id` varchar(36) NOT NULL,
    `scheduled_at` timestamp NOT NULL,
    `duration_minutes` int NOT NULL DEFAULT 30,
    `status` enum(
        'SCHEDULED',
        'CONFIRMED',
        'COMPLETED',
        'CANCELLED',
        'NO_SHOW'
    ) NOT NULL DEFAULT 'SCHEDULED',
    `reason` varchar(500),
    `notes` text,
    `cancelled_at` timestamp,
    `cancelled_by_role` enum(
        'PATIENT',
        'DOCTOR',
        'ADMIN',
        'RECEPTIONIST',
        'PHARMACIST',
        'LAB_TECHNICIAN'
    ),
    `cancellation_reason` varchar(500),
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `appointments_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `notification_deliveries` (
    `id` varchar(36) NOT NULL,
    `notification_id` varchar(36) NOT NULL,
    `channel` enum('IN_APP', 'EMAIL') NOT NULL,
    `status` enum('PENDING', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `error_message` varchar(500),
    `sent_at` timestamp,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    CONSTRAINT `notification_deliveries_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
    `id` varchar(36) NOT NULL,
    `user_id` varchar(36) NOT NULL,
    `type` enum(
        'APPOINTMENT_REMINDER',
        'APPOINTMENT_CONFIRMED',
        'APPOINTMENT_CANCELLED',
        'GENERAL'
    ) NOT NULL,
    `title` varchar(200) NOT NULL,
    `message` text NOT NULL,
    `is_read` boolean NOT NULL DEFAULT false,
    `read_at` timestamp,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    CONSTRAINT `notifications_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_items` (
    `id` varchar(36) NOT NULL,
    `invoice_id` varchar(36) NOT NULL,
    `description` varchar(300) NOT NULL,
    `quantity` int NOT NULL DEFAULT 1,
    `unit_price` decimal(10, 2) NOT NULL,
    `amount` decimal(10, 2) NOT NULL,
    CONSTRAINT `invoice_items_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
    `id` varchar(36) NOT NULL,
    `patient_id` varchar(36) NOT NULL,
    `appointment_id` varchar(36),
    `total_amount` decimal(10, 2) NOT NULL,
    `amount_paid` decimal(10, 2) NOT NULL DEFAULT '0.00',
    `status` enum(
        'UNPAID',
        'PARTIALLY_PAID',
        'PAID',
        'CANCELLED'
    ) NOT NULL DEFAULT 'UNPAID',
    `issued_by_user_id` varchar(36) NOT NULL,
    `notes` varchar(500),
    `due_date` timestamp,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `invoices_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
    `id` varchar(36) NOT NULL,
    `invoice_id` varchar(36) NOT NULL,
    `amount` decimal(10, 2) NOT NULL,
    `method` enum(
        'CASH',
        'CARD',
        'MOBILE_MONEY',
        'INSURANCE'
    ) NOT NULL,
    `reference` varchar(150),
    `received_by_user_id` varchar(36) NOT NULL,
    `paid_at` timestamp NOT NULL DEFAULT(now()),
    CONSTRAINT `payments_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `medications` (
    `id` varchar(36) NOT NULL,
    `name` varchar(200) NOT NULL,
    `generic_name` varchar(200),
    `dosage_form` varchar(100),
    `strength` varchar(100),
    `unit_price` decimal(10, 2) NOT NULL,
    `stock_quantity` int NOT NULL DEFAULT 0,
    `reorder_level` int NOT NULL DEFAULT 10,
    `is_active` boolean NOT NULL DEFAULT true,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `medications_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `prescription_items` (
    `id` varchar(36) NOT NULL,
    `prescription_id` varchar(36) NOT NULL,
    `medication_id` varchar(36) NOT NULL,
    `quantity` int NOT NULL,
    `dosage_instructions` varchar(300),
    CONSTRAINT `prescription_items_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `prescriptions` (
    `id` varchar(36) NOT NULL,
    `patient_id` varchar(36) NOT NULL,
    `doctor_id` varchar(36) NOT NULL,
    `appointment_id` varchar(36),
    `status` enum(
        'PENDING',
        'DISPENSED',
        'CANCELLED'
    ) NOT NULL DEFAULT 'PENDING',
    `notes` varchar(500),
    `dispensed_by_user_id` varchar(36),
    `dispensed_at` timestamp,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `prescriptions_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `lab_order_items` (
    `id` varchar(36) NOT NULL,
    `lab_order_id` varchar(36) NOT NULL,
    `lab_test_id` varchar(36) NOT NULL,
    `result_value` varchar(500),
    `result_notes` varchar(500),
    CONSTRAINT `lab_order_items_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `lab_orders` (
    `id` varchar(36) NOT NULL,
    `patient_id` varchar(36) NOT NULL,
    `doctor_id` varchar(36) NOT NULL,
    `appointment_id` varchar(36),
    `status` enum(
        'ORDERED',
        'IN_PROGRESS',
        'COMPLETED',
        'CANCELLED'
    ) NOT NULL DEFAULT 'ORDERED',
    `ordered_at` timestamp NOT NULL DEFAULT(now()),
    `completed_at` timestamp,
    `recorded_by_user_id` varchar(36),
    `notes` varchar(500),
    CONSTRAINT `lab_orders_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
CREATE TABLE `lab_tests` (
    `id` varchar(36) NOT NULL,
    `name` varchar(200) NOT NULL,
    `description` varchar(500),
    `price` decimal(10, 2) NOT NULL,
    `turnaround_hours` int NOT NULL DEFAULT 24,
    `is_active` boolean NOT NULL DEFAULT true,
    `created_at` timestamp NOT NULL DEFAULT(now()),
    `updated_at` timestamp NOT NULL DEFAULT(now()) ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `lab_tests_id` PRIMARY KEY (`id`)
);
--> statement-breakpoint
ALTER TABLE `refresh_tokens`
ADD CONSTRAINT `refresh_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `patient_profiles`
ADD CONSTRAINT `patient_profiles_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `doctor_availability`
ADD CONSTRAINT `doctor_availability_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `doctor_profiles`
ADD CONSTRAINT `doctor_profiles_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `appointments`
ADD CONSTRAINT `appointments_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `appointments`
ADD CONSTRAINT `appointments_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `notification_deliveries`
ADD CONSTRAINT `notification_deliveries_notification_id_notifications_id_fk` FOREIGN KEY (`notification_id`) REFERENCES `notifications` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `notifications`
ADD CONSTRAINT `notifications_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `invoice_items`
ADD CONSTRAINT `invoice_items_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `invoices`
ADD CONSTRAINT `invoices_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `invoices`
ADD CONSTRAINT `invoices_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `invoices`
ADD CONSTRAINT `invoices_issued_by_user_id_users_id_fk` FOREIGN KEY (`issued_by_user_id`) REFERENCES `users` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `payments`
ADD CONSTRAINT `payments_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `payments`
ADD CONSTRAINT `payments_received_by_user_id_users_id_fk` FOREIGN KEY (`received_by_user_id`) REFERENCES `users` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescription_items`
ADD CONSTRAINT `prescription_items_prescription_id_prescriptions_id_fk` FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescription_items`
ADD CONSTRAINT `prescription_items_medication_id_medications_id_fk` FOREIGN KEY (`medication_id`) REFERENCES `medications` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescriptions`
ADD CONSTRAINT `prescriptions_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescriptions`
ADD CONSTRAINT `prescriptions_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescriptions`
ADD CONSTRAINT `prescriptions_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `prescriptions`
ADD CONSTRAINT `prescriptions_dispensed_by_user_id_users_id_fk` FOREIGN KEY (`dispensed_by_user_id`) REFERENCES `users` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_order_items`
ADD CONSTRAINT `lab_order_items_lab_order_id_lab_orders_id_fk` FOREIGN KEY (`lab_order_id`) REFERENCES `lab_orders` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_order_items`
ADD CONSTRAINT `lab_order_items_lab_test_id_lab_tests_id_fk` FOREIGN KEY (`lab_test_id`) REFERENCES `lab_tests` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_orders`
ADD CONSTRAINT `lab_orders_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles` (`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_orders`
ADD CONSTRAINT `lab_orders_doctor_id_doctor_profiles_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctor_profiles` (`id`) ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_orders`
ADD CONSTRAINT `lab_orders_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `lab_orders`
ADD CONSTRAINT `lab_orders_recorded_by_user_id_users_id_fk` FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users` (`id`) ON DELETE no action ON UPDATE no action;