// Events (予定), the outfits planned for them and their packing checklist.
// Server-only, every operation is an Effect scoped by `userId`; see query.ts
// for the shared errors and helpers.
//
// Timestamps are stored as UTC ISO-8601 strings (`2026-12-13T03:00:00.000Z`).
// Input is normalized to that form on the way in, which is what makes the
// range filters in `listEvents` correct as plain string comparisons.
import "server-only";
import { eventItems, eventOutfits, events } from "@schema";
import { DateTime, Effect, Option, Schema } from "effect";
import { and, asc, db, eq, gte, inArray, lt } from "void/db";
import { requireItems } from "./inventory";
import {
  batch,
  decode,
  firstOrNotFound,
  ID_LIST_CHUNK,
  InvalidInput,
  chunk,
  insertChunks,
  newId,
  query,
  type Statement,
} from "./query";
import { requireOutfits } from "./wardrobe";

export type Event = typeof events.$inferSelect;
export type PackingEntry = { itemId: string; packed: boolean };
export type EventDetail = Event & { outfitIds: string[]; packing: PackingEntry[] };

const nullable = <S extends Schema.Constraint>(schema: S) => Schema.optional(Schema.NullOr(schema));

const NewEvent = Schema.Struct({
  title: Schema.NonEmptyString,
  startsAt: Schema.String,
  endsAt: nullable(Schema.String),
  allDay: Schema.optional(Schema.Boolean),
  place: nullable(Schema.String),
  notes: nullable(Schema.String),
  rrule: nullable(Schema.String),
  remindBeforeMin: nullable(Schema.Int),
  outfitIds: Schema.optional(Schema.Array(Schema.String)),
  itemIds: Schema.optional(Schema.Array(Schema.String)),
});

const EventPatch = Schema.Struct({
  title: Schema.optional(Schema.NonEmptyString),
  startsAt: Schema.optional(Schema.String),
  endsAt: nullable(Schema.String),
  allDay: Schema.optional(Schema.Boolean),
  place: nullable(Schema.String),
  notes: nullable(Schema.String),
  rrule: nullable(Schema.String),
  remindBeforeMin: nullable(Schema.Int),
});

const decodeNewEvent = decode(NewEvent);
const decodeEventPatch = decode(EventPatch);

/** Parses any ISO-8601 date-time (with or without an offset) into canonical UTC. */
export const toUtcIso = (value: string): Effect.Effect<string, InvalidInput> => {
  const parsed = DateTime.make(value);
  return Option.isSome(parsed)
    ? Effect.succeed(DateTime.formatIso(DateTime.toUtc(parsed.value)))
    : Effect.fail(new InvalidInput({ reason: `not a date-time: "${value}"` }));
};

const normalizeOptional = (value: string | null | undefined) =>
  value == null ? Effect.succeed(value) : toUtcIso(value);

const requireOrdered = (startsAt: string, endsAt: string | null | undefined) =>
  endsAt != null && endsAt < startsAt
    ? Effect.fail(new InvalidInput({ reason: "endsAt is before startsAt" }))
    : Effect.void;

export interface EventRange {
  /** Inclusive. */
  from?: string;
  /** Exclusive. */
  to?: string;
}

export const listEvents = Effect.fn("listEvents")(function* (
  userId: string,
  range: EventRange = {},
) {
  const from = range.from === undefined ? undefined : yield* toUtcIso(range.from);
  const to = range.to === undefined ? undefined : yield* toUtcIso(range.to);
  return yield* query(() =>
    db
      .select()
      .from(events)
      .where(
        and(
          eq(events.userId, userId),
          from ? gte(events.startsAt, from) : undefined,
          to ? lt(events.startsAt, to) : undefined,
        ),
      )
      .orderBy(asc(events.startsAt)),
  );
});

export const getEvent = Effect.fn("getEvent")(function* (userId: string, id: string) {
  const event = yield* query(() =>
    db
      .select()
      .from(events)
      .where(and(eq(events.userId, userId), eq(events.id, id)))
      .limit(1),
  ).pipe(Effect.flatMap(firstOrNotFound("event", id)));
  const outfits = yield* query(() =>
    db
      .select({ outfitId: eventOutfits.outfitId })
      .from(eventOutfits)
      .where(eq(eventOutfits.eventId, id)),
  );
  const packing = yield* query(() =>
    db
      .select({ itemId: eventItems.itemId, packed: eventItems.packed })
      .from(eventItems)
      .where(eq(eventItems.eventId, id)),
  );
  return {
    ...event,
    outfitIds: outfits.map((row) => row.outfitId),
    packing,
  } satisfies EventDetail;
});

export const createEvent = Effect.fn("createEvent")(function* (userId: string, input: unknown) {
  const { outfitIds: outfitInput, itemIds: itemInput, ...data } = yield* decodeNewEvent(input);
  const startsAt = yield* toUtcIso(data.startsAt);
  const endsAt = yield* normalizeOptional(data.endsAt);
  yield* requireOrdered(startsAt, endsAt);
  const outfitIds = [...new Set(outfitInput ?? [])];
  const itemIds = [...new Set(itemInput ?? [])];
  yield* requireOutfits(userId, outfitIds);
  yield* requireItems(userId, itemIds);

  const id = newId();
  const writes: [Statement, ...Statement[]] = [
    db.insert(events).values({
      id,
      userId,
      title: data.title,
      startsAt,
      endsAt: endsAt ?? null,
      allDay: data.allDay ?? false,
      place: data.place ?? null,
      notes: data.notes ?? null,
      rrule: data.rrule ?? null,
      remindBeforeMin: data.remindBeforeMin ?? null,
    }),
  ];
  if (outfitIds.length > 0) {
    writes.push(
      ...insertChunks(outfitIds, 2, (part) =>
        db.insert(eventOutfits).values(part.map((outfitId) => ({ eventId: id, outfitId }))),
      ),
    );
  }
  if (itemIds.length > 0) {
    writes.push(
      ...insertChunks(itemIds, 3, (part) =>
        db.insert(eventItems).values(part.map((itemId) => ({ eventId: id, itemId }))),
      ),
    );
  }
  yield* batch(writes);
  return yield* getEvent(userId, id);
});

/** Applies the fields that are present; `null` clears a nullable field. */
export const updateEvent = Effect.fn("updateEvent")(function* (
  userId: string,
  id: string,
  input: unknown,
) {
  const patch = yield* decodeEventPatch(input);
  const current = yield* getEvent(userId, id);
  const startsAt = patch.startsAt === undefined ? undefined : yield* toUtcIso(patch.startsAt);
  const endsAt = yield* normalizeOptional(patch.endsAt);
  // Compare the resulting range, not just the fields that changed.
  yield* requireOrdered(
    startsAt ?? current.startsAt,
    endsAt === undefined ? current.endsAt : endsAt,
  );

  const changes = { ...patch, startsAt, endsAt };
  // drizzle rejects an update with nothing to set.
  if (Object.values(changes).some((value) => value !== undefined)) {
    yield* query(() =>
      db
        .update(events)
        .set(changes)
        .where(and(eq(events.userId, userId), eq(events.id, id))),
    );
  }
  return yield* getEvent(userId, id);
});

/** Deletes the event; its outfit plan and packing list go with it (cascade). */
export const deleteEvent = Effect.fn("deleteEvent")(function* (userId: string, id: string) {
  yield* query(() =>
    db
      .delete(events)
      .where(and(eq(events.userId, userId), eq(events.id, id)))
      .returning({ id: events.id }),
  ).pipe(Effect.flatMap(firstOrNotFound("event", id)));
});

/** Replaces the outfits planned for the event with exactly `outfitIds`. */
export const setEventOutfits = Effect.fn("setEventOutfits")(function* (
  userId: string,
  eventId: string,
  outfitIds: readonly string[],
) {
  const wanted = [...new Set(outfitIds)];
  yield* getEvent(userId, eventId);
  yield* requireOutfits(userId, wanted);
  const writes: [Statement, ...Statement[]] = [
    db.delete(eventOutfits).where(eq(eventOutfits.eventId, eventId)),
  ];
  if (wanted.length > 0) {
    writes.push(
      ...insertChunks(wanted, 2, (part) =>
        db.insert(eventOutfits).values(part.map((outfitId) => ({ eventId, outfitId }))),
      ),
    );
  }
  yield* batch(writes);
  return yield* getEvent(userId, eventId);
});

/**
 * Makes the packing list exactly `itemIds`. Items that stay keep their
 * `packed` flag; new ones start unpacked.
 */
export const setPackingList = Effect.fn("setPackingList")(function* (
  userId: string,
  eventId: string,
  itemIds: readonly string[],
) {
  const wanted = [...new Set(itemIds)];
  yield* getEvent(userId, eventId);
  yield* requireItems(userId, wanted);
  // Delete what is no longer listed by id, in bounded `IN` lists (a `NOT IN`
  // over the whole list would hit D1's parameter cap).
  const current = yield* query(() =>
    db
      .select({ itemId: eventItems.itemId })
      .from(eventItems)
      .where(eq(eventItems.eventId, eventId)),
  );
  const keep = new Set(wanted);
  const dropped = current.map((row) => row.itemId).filter((itemId) => !keep.has(itemId));
  const writes: Statement[] = [
    ...chunk(dropped, ID_LIST_CHUNK).map((part) =>
      db
        .delete(eventItems)
        .where(and(eq(eventItems.eventId, eventId), inArray(eventItems.itemId, part))),
    ),
    ...insertChunks(wanted, 3, (part) =>
      db
        .insert(eventItems)
        .values(part.map((itemId) => ({ eventId, itemId })))
        .onConflictDoNothing(),
    ),
  ];
  const [first, ...rest] = writes;
  if (first) yield* batch([first, ...rest]);
  return yield* getEvent(userId, eventId);
});

export const setPacked = Effect.fn("setPacked")(function* (
  userId: string,
  eventId: string,
  itemId: string,
  packed: boolean,
) {
  yield* getEvent(userId, eventId);
  yield* query(() =>
    db
      .update(eventItems)
      .set({ packed })
      .where(and(eq(eventItems.eventId, eventId), eq(eventItems.itemId, itemId)))
      .returning({ itemId: eventItems.itemId }),
  ).pipe(Effect.flatMap(firstOrNotFound("packing entry", itemId)));
  return yield* getEvent(userId, eventId);
});
