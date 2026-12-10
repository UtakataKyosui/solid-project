# Query layer

Server-only modules in `src/server/` that read and write the D1 tables in
`db/schema.ts`. Every operation is an Effect scoped by `userId`; expected
failures are tagged errors (`NotFound`, `InvalidInput`, `DbError`), handled with
`Effect.catchTag`.

| Module         | Covers                                                                            |
| -------------- | --------------------------------------------------------------------------------- |
| `query.ts`     | shared errors, `query`/`batch`, ids, timestamps, ownership checks, input decoding |
| `db.ts`        | users                                                                             |
| `inventory.ts` | locations, categories, tags, items (with clothing details), item tags             |
| `wardrobe.ts`  | outfits, wear logs, wear statistics                                               |
| `schedule.ts`  | events, outfits planned for an event, packing checklist                           |

## Rules the modules follow

- **Ownership.** D1 enforces foreign keys but not whose row an id points at. Any
  id from a caller that references another table is checked with
  `requireOwned` first, so a user can't attach someone else's location, tag,
  item or outfit.
- **Input** arrives as `unknown` and is decoded with an Effect `Schema`
  (`InvalidInput` on failure). In updates, an absent field is left alone and
  `null` clears a nullable one.
- **Atomic writes.** Operations that touch several tables use one D1 batch
  (`batch` in `query.ts`); D1 has no interactive transactions.
- **Status** uses `@utakatakyosui/btsu`'s vocabulary (`active`, `lent`, `lost`,
  `disposed`, `archived`) and its `canTransition` rules; `lent` needs a loan
  record, which the app does not keep yet, so it is not set by a plain edit.
- **Field rules** are the packages' own: names, descriptions, units, stores,
  currency codes and garment labels are checked with btsu's and huku's zod
  schemas (`fromZod` in `inventory.ts`). `price` is in the currency's minor
  units (JPY 1500 is 1500); `priceCurrency` defaults to `JPY`.
- **Garments (服)** are an item plus its `clothes` row; huku's `Garment` fields
  are `name` (the item's), `brand`, `size`, `color`, `material` and `notes`.
  `season` is this app's own. huku's free-form `category` label is the item's
  category here (a tree in the `categories` table).
- **Soft delete.** Items are disposed with `status: "disposed"` (hidden from
  `listItems` by default; terminal in btsu) and keep huku's disposal record
  (`disposalReason`: `given` / `sold` / `discarded` / `other`, `disposalDate`). Outfits and events are deleted for real; their links
  go with them (cascade).
- **Time.** Timestamps are UTC ISO-8601 strings; `schedule.ts` normalizes input
  (offsets included) so range filters are plain string comparisons. Days are
  `YYYY-MM-DD`.
- **Wear counts** are aggregates over `wear_logs` (`wearStats`), not a column.

## Tests

`src/server/queries.test.ts` runs the real migrations on an in-memory
`node:sqlite` database (foreign keys on, atomic batches) through a Drizzle
client, with `void/db` and `@schema` mocked by `src/server/test-db.ts`. It needs
Node 24, like Void.
