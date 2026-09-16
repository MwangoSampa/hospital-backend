CREATE TABLE `payment_requests` (
	`id` varchar(36) NOT NULL,
	`invoice_id` varchar(36) NOT NULL,
	`patient_id` varchar(36) NOT NULL,
	`initiated_by_user_id` varchar(36) NOT NULL,
	`phone` varchar(20) NOT NULL,
	`provider` enum('AIRTEL_MONEY','MTN_MONEY') NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`status` enum('PENDING','APPROVED','DECLINED') NOT NULL DEFAULT 'PENDING',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`responded_at` timestamp,
	CONSTRAINT `payment_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `payment_requests` ADD CONSTRAINT `payment_requests_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payment_requests` ADD CONSTRAINT `payment_requests_patient_id_patient_profiles_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patient_profiles`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payment_requests` ADD CONSTRAINT `payment_requests_initiated_by_user_id_users_id_fk` FOREIGN KEY (`initiated_by_user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;