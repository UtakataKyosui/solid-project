-- Item statuses move to @utakatakyosui/btsu's vocabulary (ITEM_STATUSES):
-- in_use and stored both mean "active" (where it is kept is the location's job),
-- discarded is "disposed". `lent` is unchanged.
-- Data only: the column default stays 'in_use' (see db/schema.ts), because
-- changing it would make drizzle rebuild `items`, and dropping the table on D1
-- cascades into clothes, item_tags and wear_logs.
UPDATE `items` SET `status` = 'active' WHERE `status` IN ('in_use', 'stored');--> statement-breakpoint
UPDATE `items` SET `status` = 'disposed' WHERE `status` = 'discarded';
