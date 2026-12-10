-- void:allow-destructive
-- Only RENAME COLUMN (data-preserving) trips the destructive check here.
ALTER TABLE `clothes` RENAME COLUMN "care_note" TO "notes";--> statement-breakpoint
ALTER TABLE `items` RENAME COLUMN "notes" TO "description";--> statement-breakpoint
ALTER TABLE `items` ADD `unit` text;--> statement-breakpoint
ALTER TABLE `items` ADD `min_quantity` integer;--> statement-breakpoint
ALTER TABLE `items` ADD `price_currency` text DEFAULT 'JPY' NOT NULL;--> statement-breakpoint
ALTER TABLE `items` ADD `purchase_store` text;--> statement-breakpoint
ALTER TABLE `items` ADD `disposal_reason` text;--> statement-breakpoint
ALTER TABLE `items` ADD `disposal_date` text;--> statement-breakpoint
-- Items disposed before the disposal record existed were all "discarded".
UPDATE `items` SET `disposal_reason` = 'discarded', `disposal_date` = substr(`updated_at`, 1, 10) WHERE `status` = 'disposed';
