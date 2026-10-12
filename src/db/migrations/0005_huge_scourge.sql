-- Reassign any existing rows from the old simulated-approval statuses
-- to their real-checkout equivalents BEFORE narrowing the enum below,
-- so this migration doesn't fail (or silently corrupt data) on a
-- database that already has PAID/DECLINED payment_requests rows.
UPDATE `payment_requests` SET `status` = 'SUCCESS' WHERE `status` = 'APPROVED';--> statement-breakpoint
UPDATE `payment_requests` SET `status` = 'FAILED' WHERE `status` = 'DECLINED';--> statement-breakpoint
ALTER TABLE `payment_requests` MODIFY COLUMN `status` enum('PENDING','SUCCESS','FAILED') NOT NULL DEFAULT 'PENDING';--> statement-breakpoint
ALTER TABLE `payment_requests` ADD `checkout_request_id` varchar(100);--> statement-breakpoint
ALTER TABLE `payment_requests` ADD `failure_reason` varchar(255);--> statement-breakpoint
CREATE INDEX `payment_requests_checkout_request_id_idx` ON `payment_requests` (`checkout_request_id`);