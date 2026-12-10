INSERT INTO users (id, name, title) VALUES
  ('1', 'Ada Lovelace', 'Wrote the first program'),
  ('2', 'Grace Hopper', 'Invented the compiler'),
  ('3', 'Margaret Hamilton', 'Took Apollo to the moon');

-- Things, clothes and schedule for the first demo user.
INSERT INTO locations (id, user_id, parent_id, name) VALUES
  ('loc-bedroom', '1', NULL, '寝室'),
  ('loc-closet', '1', 'loc-bedroom', 'クローゼット'),
  ('loc-living', '1', NULL, 'リビング');

INSERT INTO categories (id, user_id, parent_id, kind, name) VALUES
  ('cat-tops', '1', NULL, 'clothing', 'トップス'),
  ('cat-bottoms', '1', NULL, 'clothing', 'ボトムス'),
  ('cat-gadget', '1', NULL, 'item', 'ガジェット');

INSERT INTO items (id, user_id, name, category_id, location_id, quantity, status, price, purchased_at, created_at, updated_at) VALUES
  ('item-shirt', '1', '白いオックスフォードシャツ', 'cat-tops', 'loc-closet', 1, 'in_use', 5900, '2026-04-01', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
  ('item-chinos', '1', 'ベージュのチノパン', 'cat-bottoms', 'loc-closet', 1, 'in_use', 7900, '2026-04-01', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
  ('item-charger', '1', 'モバイルバッテリー', 'cat-gadget', 'loc-living', 1, 'stored', 3980, '2026-06-15', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');

INSERT INTO clothes (item_id, season, color, size, brand) VALUES
  ('item-shirt', 'spring_autumn', '白', 'M', NULL),
  ('item-chinos', 'all', 'ベージュ', '30', NULL);

INSERT INTO outfits (id, user_id, name) VALUES ('outfit-casual', '1', '休日カジュアル');
INSERT INTO outfit_items (outfit_id, item_id) VALUES ('outfit-casual', 'item-shirt'), ('outfit-casual', 'item-chinos');

INSERT INTO wear_logs (id, user_id, item_id, worn_on) VALUES
  ('wear-1', '1', 'item-shirt', '2026-12-06'),
  ('wear-2', '1', 'item-chinos', '2026-12-06');

INSERT INTO events (id, user_id, title, starts_at, ends_at, all_day, place, remind_before_min) VALUES
  ('event-meetup', '1', '友人とランチ', '2026-12-13T03:00:00Z', '2026-12-13T05:00:00Z', 0, '渋谷', 60);
INSERT INTO event_outfits (event_id, outfit_id) VALUES ('event-meetup', 'outfit-casual');
INSERT INTO event_items (event_id, item_id, packed) VALUES ('event-meetup', 'item-charger', 0);
