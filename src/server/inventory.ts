// Things (物) and clothes (服): locations, categories, tags, items and the
// clothing details attached to an item. Server-only, every operation is an
// Effect scoped by `userId`; see query.ts for the shared errors and helpers.
//
// Writes that touch several tables (an item and its clothing row, an item's
// tags) go through one D1 batch, so they apply atomically. Statuses are
// @utakatakyosui/btsu's (ITEM_STATUSES, canTransition); `status:
// "disposed"` is the soft delete: the row stays, so wear logs and history
// remain readable, and `listItems` hides it unless asked for.
import "server-only";
import { canTransition } from "@utakatakyosui/btsu/core";
import { ITEM_STATUSES } from "@utakatakyosui/btsu/models";
import { categories, clothes, itemTags, items, locations, tags } from "@schema";
import { Effect, Schema } from "effect";
import { and, db, desc, eq, inArray, ne } from "void/db";
import {
  batch,
  decode,
  DateOnly,
  firstOrNotFound,
  insertChunks,
  InvalidInput,
  newId,
  query,
  requireOwned,
  timestamp,
  type Statement,
} from "./query";

export type Item = typeof items.$inferSelect;
export type Clothing = Omit<typeof clothes.$inferSelect, "itemId">;
export type ItemDetail = Item & { clothing: Clothing | null; tagIds: string[] };
export type Location = typeof locations.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Tag = typeof tags.$inferSelect;

// --- Input schemas ----------------------------------------------------------

const ItemStatus = Schema.Literals(ITEM_STATUSES);
const Season = Schema.Literals(["spring_autumn", "summer", "winter", "all"]);
const nullable = <S extends Schema.Constraint>(schema: S) => Schema.optional(Schema.NullOr(schema));

const ClothingInput = Schema.Struct({
  season: nullable(Season),
  color: nullable(Schema.String),
  size: nullable(Schema.String),
  brand: nullable(Schema.String),
  material: nullable(Schema.String),
  careNote: nullable(Schema.String),
});

const NewItem = Schema.Struct({
  name: Schema.NonEmptyString,
  categoryId: nullable(Schema.String),
  locationId: nullable(Schema.String),
  quantity: Schema.optional(Schema.Int),
  status: Schema.optional(ItemStatus),
  price: nullable(Schema.Int),
  purchasedAt: nullable(DateOnly),
  photoKey: nullable(Schema.String),
  notes: nullable(Schema.String),
  clothing: Schema.optional(ClothingInput),
});

const ItemPatch = Schema.Struct({
  name: Schema.optional(Schema.NonEmptyString),
  categoryId: nullable(Schema.String),
  locationId: nullable(Schema.String),
  quantity: Schema.optional(Schema.Int),
  status: Schema.optional(ItemStatus),
  price: nullable(Schema.Int),
  purchasedAt: nullable(DateOnly),
  photoKey: nullable(Schema.String),
  notes: nullable(Schema.String),
  clothing: Schema.optional(ClothingInput),
});

const NewPlace = Schema.Struct({
  name: Schema.NonEmptyString,
  parentId: nullable(Schema.String),
});

const NewCategory = Schema.Struct({
  name: Schema.NonEmptyString,
  parentId: nullable(Schema.String),
  kind: Schema.Literals(["item", "clothing"]),
});

const NewTag = Schema.Struct({ name: Schema.NonEmptyString });

const decodeNewItem = decode(NewItem);
const decodeItemPatch = decode(ItemPatch);
const decodeNewPlace = decode(NewPlace);
const decodeNewCategory = decode(NewCategory);
const decodeNewTag = decode(NewTag);

// --- Ownership checks -------------------------------------------------------

const ownedCategory = (userId: string, ids: readonly (string | null | undefined)[]) =>
  requireOwned("category", ids, (found) =>
    db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.userId, userId), inArray(categories.id, found))),
  );

const ownedLocation = (userId: string, ids: readonly (string | null | undefined)[]) =>
  requireOwned("location", ids, (found) =>
    db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.userId, userId), inArray(locations.id, found))),
  );

const ownedTags = (userId: string, ids: readonly string[]) =>
  requireOwned("tag", ids, (found) =>
    db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.userId, userId), inArray(tags.id, found))),
  );

/** Fails with `NotFound` unless the user owns the item. */
export const requireItems = (userId: string, ids: readonly string[]) =>
  requireOwned("item", ids, (found) =>
    db
      .select({ id: items.id })
      .from(items)
      .where(and(eq(items.userId, userId), inArray(items.id, found))),
  );

// --- Locations, categories, tags -------------------------------------------

export const listLocations = (userId: string) =>
  query(() => db.select().from(locations).where(eq(locations.userId, userId)));

export const createLocation = Effect.fn("createLocation")(function* (
  userId: string,
  input: unknown,
) {
  const data = yield* decodeNewPlace(input);
  yield* ownedLocation(userId, [data.parentId]);
  const row = { id: newId(), userId, parentId: data.parentId ?? null, name: data.name };
  yield* query(() => db.insert(locations).values(row));
  return row satisfies Location;
});

export const listCategories = (userId: string, kind?: "item" | "clothing") =>
  query(() =>
    db
      .select()
      .from(categories)
      .where(and(eq(categories.userId, userId), kind ? eq(categories.kind, kind) : undefined)),
  );

export const createCategory = Effect.fn("createCategory")(function* (
  userId: string,
  input: unknown,
) {
  const data = yield* decodeNewCategory(input);
  yield* ownedCategory(userId, [data.parentId]);
  const row = {
    id: newId(),
    userId,
    parentId: data.parentId ?? null,
    kind: data.kind,
    name: data.name,
  };
  yield* query(() => db.insert(categories).values(row));
  return row satisfies Category;
});

export const listTags = (userId: string) =>
  query(() => db.select().from(tags).where(eq(tags.userId, userId)));

export const createTag = Effect.fn("createTag")(function* (userId: string, input: unknown) {
  const data = yield* decodeNewTag(input);
  const row = { id: newId(), userId, name: data.name };
  yield* query(() => db.insert(tags).values(row));
  return row satisfies Tag;
});

// --- Items ------------------------------------------------------------------

export interface ItemFilter {
  /** Defaults to everything except `disposed`. */
  status?: Item["status"];
  categoryId?: string;
  locationId?: string;
}

export const listItems = (userId: string, filter: ItemFilter = {}) =>
  query(() =>
    db
      .select()
      .from(items)
      .where(
        and(
          eq(items.userId, userId),
          filter.status ? eq(items.status, filter.status) : ne(items.status, "disposed"),
          filter.categoryId ? eq(items.categoryId, filter.categoryId) : undefined,
          filter.locationId ? eq(items.locationId, filter.locationId) : undefined,
        ),
      )
      .orderBy(desc(items.updatedAt)),
  );

/** The items that have clothing details (服), with them; disposed ones are left out. */
export const listClothes = (userId: string) =>
  query(() =>
    db
      .select({ item: items, clothing: clothes })
      .from(items)
      .innerJoin(clothes, eq(clothes.itemId, items.id))
      .where(and(eq(items.userId, userId), ne(items.status, "disposed")))
      .orderBy(desc(items.updatedAt)),
  ).pipe(
    Effect.map((rows) =>
      rows.map(({ item, clothing }): Item & { clothing: Clothing } => ({
        ...item,
        clothing: withoutItemId(clothing),
      })),
    ),
  );

export const getItem = Effect.fn("getItem")(function* (userId: string, id: string) {
  const { item, clothing } = yield* query(() =>
    db
      .select({ item: items, clothing: clothes })
      .from(items)
      .leftJoin(clothes, eq(clothes.itemId, items.id))
      .where(and(eq(items.userId, userId), eq(items.id, id)))
      .limit(1),
  ).pipe(Effect.flatMap(firstOrNotFound("item", id)));
  const tagRows = yield* query(() =>
    db.select({ tagId: itemTags.tagId }).from(itemTags).where(eq(itemTags.itemId, id)),
  );
  const detail: ItemDetail = {
    ...item,
    clothing: clothing ? withoutItemId(clothing) : null,
    tagIds: tagRows.map((row) => row.tagId),
  };
  return detail;
});

const withoutItemId = ({ itemId: _itemId, ...rest }: typeof clothes.$inferSelect): Clothing => rest;

export const createItem = Effect.fn("createItem")(function* (userId: string, input: unknown) {
  const data = yield* decodeNewItem(input);
  // Lending is its own operation in btsu (it needs a loan record); not here.
  if (data.status === "lent") {
    return yield* new InvalidInput({ reason: "status: a new item cannot be lent" });
  }
  yield* ownedCategory(userId, [data.categoryId]);
  yield* ownedLocation(userId, [data.locationId]);

  const id = newId();
  const now = yield* timestamp;
  const writes: [Statement, ...Statement[]] = [
    db.insert(items).values({
      id,
      userId,
      name: data.name,
      categoryId: data.categoryId ?? null,
      locationId: data.locationId ?? null,
      quantity: data.quantity ?? 1,
      status: data.status ?? "active",
      price: data.price ?? null,
      purchasedAt: data.purchasedAt ?? null,
      photoKey: data.photoKey ?? null,
      notes: data.notes ?? null,
      createdAt: now,
      updatedAt: now,
    }),
  ];
  if (data.clothing) writes.push(db.insert(clothes).values({ itemId: id, ...data.clothing }));
  yield* batch(writes);
  return yield* getItem(userId, id);
});

/**
 * Status changes follow btsu's ALLOWED_TRANSITIONS (`disposed` is terminal).
 * Lending needs a loan record, which this app does not keep yet, so `lent` is
 * neither entered nor left through a plain edit.
 */
const requireTransition = Effect.fn("requireTransition")(function* (
  userId: string,
  id: string,
  to: Item["status"],
) {
  const [row] = yield* query(() =>
    db
      .select({ status: items.status })
      .from(items)
      .where(and(eq(items.userId, userId), eq(items.id, id)))
      .limit(1),
  );
  const from = row?.status;
  if (from === undefined || from === to) return;
  if (to === "lent" || from === "lent" || !canTransition(from, to)) {
    return yield* new InvalidInput({ reason: `status: cannot change from ${from} to ${to}` });
  }
});

/** Applies the fields that are present; `null` clears a nullable field. */
export const updateItem = Effect.fn("updateItem")(function* (
  userId: string,
  id: string,
  input: unknown,
) {
  const { clothing, ...patch } = yield* decodeItemPatch(input);
  yield* requireItems(userId, [id]);
  if (patch.status !== undefined) yield* requireTransition(userId, id, patch.status);
  yield* ownedCategory(userId, [patch.categoryId]);
  yield* ownedLocation(userId, [patch.locationId]);

  const now = yield* timestamp;
  const writes: [Statement, ...Statement[]] = [
    db
      .update(items)
      .set({ ...patch, updatedAt: now })
      .where(and(eq(items.userId, userId), eq(items.id, id))),
  ];
  if (clothing && Object.keys(clothing).length > 0) {
    writes.push(
      db
        .insert(clothes)
        .values({ itemId: id, ...clothing })
        .onConflictDoUpdate({ target: clothes.itemId, set: clothing }),
    );
  }
  yield* batch(writes);
  return yield* getItem(userId, id);
});

/** The soft delete: the item stays for history but leaves the default lists. */
export const discardItem = (userId: string, id: string) =>
  updateItem(userId, id, { status: "disposed" });

/** Replaces the item's tags with exactly `tagIds`. */
export const setItemTags = Effect.fn("setItemTags")(function* (
  userId: string,
  itemId: string,
  tagIds: readonly string[],
) {
  const wanted = [...new Set(tagIds)];
  yield* requireItems(userId, [itemId]);
  yield* ownedTags(userId, wanted);
  const writes: [Statement, ...Statement[]] = [
    db.delete(itemTags).where(eq(itemTags.itemId, itemId)),
  ];
  if (wanted.length > 0) {
    writes.push(
      ...insertChunks(wanted, 2, (part) =>
        db.insert(itemTags).values(part.map((tagId) => ({ itemId, tagId }))),
      ),
    );
  }
  yield* batch(writes);
  return wanted;
});
