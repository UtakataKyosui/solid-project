CREATE TABLE `suggestions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_id` text,
	`payload` text NOT NULL,
	`reason` text NOT NULL,
	`source` text NOT NULL,
	`source_name` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`result_id` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `suggestions_user_status_idx` ON `suggestions` (`user_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `suggestions_user_source_idx` ON `suggestions` (`user_id`,`source`,`created_at`);