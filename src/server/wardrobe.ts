// Outfits (コーディネート) and wear logs (着用記録). Server-only, every
// operation is an Effect scoped by `userId`; see query.ts for the shared
// errors and helpers.
//
// A wear count is an aggregate over `wear_logs` (`wearStats`), never a counter
// column: deleting or fixing a log can't leave it out of step.
import "server-only";
import { outfitItems, outfits, wearLogs } from "@schema";
import { Effect, Schema } from "effect";
import { and, asc, count, db, desc, eq, inArray, max } from "void/db";
import { requireItems } from "./inventory";
import {
  batch,
  DateOnly,
  decode,
  firstOrNotFound,
  insertChunks,
  newId,
  query,
  requireOwned,
  type Statement,
} from "./query";

export type Outfit = typeof outfits.$inferSelect;
export type OutfitDetail = Outfit & { itemIds: string[] };
export type WearLog = typeof wearLogs.$inferSelect;

const NewOutfit = Schema.Struct({
  name: Schema.NonEmptyString,
  notes: Schema.optional(Schema.NullOr(Schema.String)),
  itemIds: Schema.optional(Schema.Array(Schema.String)),
});
const NewWear = Schema.Struct({ itemId: Schema.String, wornOn: DateOnly });

const decodeNewOutfit = decode(NewOutfit);
const decodeNewWear = decode(NewWear);

/** Fails with `NotFound` unless the user owns every outfit. */
export const requireOutfits = (userId: string, ids: readonly string[]) =>
  requireOwned("outfit", ids, (found) =>
    db
      .select({ id: outfits.id })
      .from(outfits)
      .where(and(eq(outfits.userId, userId), inArray(outfits.id, found))),
  );

// --- Outfits ----------------------------------------------------------------

export const listOutfits = Effect.fn("listOutfits")(function* (userId: string) {
  const rows = yield* query(() =>
    db.select().from(outfits).where(eq(outfits.userId, userId)).orderBy(asc(outfits.name)),
  );
  // One join, not `inArray(outfitIds)`: D1 caps a statement at 100 bound values.
  const links = yield* query(() =>
    db
      .select({ outfitId: outfitItems.outfitId, itemId: outfitItems.itemId })
      .from(outfitItems)
      .innerJoin(outfits, eq(outfits.id, outfitItems.outfitId))
      .where(eq(outfits.userId, userId)),
  );
  return rows.map((outfit): OutfitDetail => ({
    ...outfit,
    itemIds: links.filter((link) => link.outfitId === outfit.id).map((link) => link.itemId),
  }));
});

export const getOutfit = Effect.fn("getOutfit")(function* (userId: string, id: string) {
  const outfit = yield* query(() =>
    db
      .select()
      .from(outfits)
      .where(and(eq(outfits.userId, userId), eq(outfits.id, id)))
      .limit(1),
  ).pipe(Effect.flatMap(firstOrNotFound("outfit", id)));
  const links = yield* query(() =>
    db.select({ itemId: outfitItems.itemId }).from(outfitItems).where(eq(outfitItems.outfitId, id)),
  );
  return { ...outfit, itemIds: links.map((link) => link.itemId) } satisfies OutfitDetail;
});

/** `id` lets a caller fix the new outfit's id ahead of time (see suggestions.ts). */
export const createOutfit = Effect.fn("createOutfit")(function* (
  userId: string,
  input: unknown,
  id: string = newId(),
) {
  const data = yield* decodeNewOutfit(input);
  const itemIds = [...new Set(data.itemIds ?? [])];
  yield* requireItems(userId, itemIds);

  const writes: [Statement, ...Statement[]] = [
    db.insert(outfits).values({ id, userId, name: data.name, notes: data.notes ?? null }),
  ];
  if (itemIds.length > 0) {
    writes.push(
      ...insertChunks(itemIds, 2, (part) =>
        db.insert(outfitItems).values(part.map((itemId) => ({ outfitId: id, itemId }))),
      ),
    );
  }
  yield* batch(writes);
  return yield* getOutfit(userId, id);
});

/** Replaces the outfit's items with exactly `itemIds`. */
export const setOutfitItems = Effect.fn("setOutfitItems")(function* (
  userId: string,
  outfitId: string,
  itemIds: readonly string[],
) {
  const wanted = [...new Set(itemIds)];
  yield* requireOutfits(userId, [outfitId]);
  yield* requireItems(userId, wanted);
  const writes: [Statement, ...Statement[]] = [
    db.delete(outfitItems).where(eq(outfitItems.outfitId, outfitId)),
  ];
  if (wanted.length > 0) {
    writes.push(
      ...insertChunks(wanted, 2, (part) =>
        db.insert(outfitItems).values(part.map((itemId) => ({ outfitId, itemId }))),
      ),
    );
  }
  yield* batch(writes);
  return yield* getOutfit(userId, outfitId);
});

/** Deletes the outfit; its item links and event plans go with it (cascade). */
export const deleteOutfit = Effect.fn("deleteOutfit")(function* (userId: string, id: string) {
  yield* requireOutfits(userId, [id]);
  yield* query(() => db.delete(outfits).where(and(eq(outfits.userId, userId), eq(outfits.id, id))));
});

// --- Wear logs --------------------------------------------------------------

export const logWear = Effect.fn("logWear")(function* (userId: string, input: unknown) {
  const data = yield* decodeNewWear(input);
  yield* requireItems(userId, [data.itemId]);
  const row = { id: newId(), userId, itemId: data.itemId, wornOn: data.wornOn };
  yield* query(() => db.insert(wearLogs).values(row));
  return row satisfies WearLog;
});

/** Logs every item of the outfit as worn on `wornOn`. */
export const logOutfitWear = Effect.fn("logOutfitWear")(function* (
  userId: string,
  outfitId: string,
  wornOn: string,
) {
  const day = yield* decode(DateOnly)(wornOn);
  const outfit = yield* getOutfit(userId, outfitId);
  if (outfit.itemIds.length === 0) return [] satisfies WearLog[];
  const rows = outfit.itemIds.map((itemId) => ({ id: newId(), userId, itemId, wornOn: day }));
  const [first, ...rest] = insertChunks(rows, 4, (part) => db.insert(wearLogs).values(part));
  // `outfit.itemIds` is non-empty here, so there is always a first statement.
  yield* batch([first!, ...rest]);
  return rows satisfies WearLog[];
});

export const listWearLogs = (userId: string, itemId?: string) =>
  query(() =>
    db
      .select()
      .from(wearLogs)
      .where(and(eq(wearLogs.userId, userId), itemId ? eq(wearLogs.itemId, itemId) : undefined))
      .orderBy(desc(wearLogs.wornOn)),
  );

export const removeWearLog = Effect.fn("removeWearLog")(function* (userId: string, id: string) {
  yield* query(() =>
    db
      .delete(wearLogs)
      .where(and(eq(wearLogs.userId, userId), eq(wearLogs.id, id)))
      .returning({ id: wearLogs.id }),
  ).pipe(Effect.flatMap(firstOrNotFound("wear log", id)));
});

/** Wear count and last worn day per item (only items that have been worn). */
export const wearStats = (userId: string) =>
  query(() =>
    db
      .select({
        itemId: wearLogs.itemId,
        wearCount: count(),
        lastWornOn: max(wearLogs.wornOn),
      })
      .from(wearLogs)
      .where(eq(wearLogs.userId, userId))
      .groupBy(wearLogs.itemId),
  );
