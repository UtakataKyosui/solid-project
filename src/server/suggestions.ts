// Suggestions (提案): changes an agent proposes and the person accepts or
// dismisses. Server-only, every operation an Effect scoped by `userId`.
//
// An agent (the in-app chat, or a remote MCP client) can only read and
// propose. A proposal lands here as `pending` and changes nothing. When the
// person accepts it, the change runs through the same server functions the
// app's own forms use, so it is validated and scoped exactly like a change
// they typed themselves.
//
// Accepting first claims the row (`pending` → `accepted`, conditional on it
// still being pending), then applies the change, then records the row it
// created or changed. Two presses therefore apply it once. If the change
// fails (an item deleted meanwhile, input the form would also refuse) the row
// goes back to `pending` and the error is returned — unless the change had in
// fact landed (the write committed and only the read after it failed), in
// which case it stays accepted. A row the suggestion creates takes the
// suggestion's own id, so that check can find it and a retry can't add a
// second copy.
import "server-only";
import { items, outfits, routines, suggestions, users } from "@schema";
import { DisposalReasonSchema } from "@utakatakyosui/huku";
import { Effect, Schema } from "effect";
import { and, count, db, desc, eq, inArray, lt, sql } from "void/db";
import { createItem, disposeItem, requireItems, updateItem } from "./inventory";
import { createRoutine } from "./routines";
import { createOutfit } from "./wardrobe";
import {
  DateOnly,
  ID_LIST_CHUNK,
  InvalidInput,
  chunk,
  decode,
  firstOrNotFound,
  newId,
  query,
  timestamp,
} from "./query";

type Row = typeof suggestions.$inferSelect;
export type SuggestionKind = Row["kind"];
export type SuggestionStatus = Row["status"];

/** A suggestion as the app and agents see it: the payload parsed, the target named. */
export type Suggestion = Omit<Row, "payload"> & {
  payload: unknown;
  /** The name of the item it acts on, when it acts on one. */
  targetName: string | null;
};

/** The suggestion was already accepted or dismissed. */
export class SuggestionResolved extends Schema.TaggedError<SuggestionResolved>()(
  "SuggestionResolved",
  { status: Schema.String },
) {
  override get message() {
    return `This suggestion was already ${this.status}`;
  }
}

/** Who is proposing: "chat" or an MCP client's id, and a name to show. */
export interface SuggestionSource {
  id: string;
  name?: string | null;
}

/** Caps that keep one agent from flooding the inbox. */
export const MAX_PENDING = 50;
const MAX_REASON = 500;
const MAX_PAYLOAD = 4000;

const nullable = <S extends Schema.Constraint>(schema: S) => Schema.optional(Schema.NullOr(schema));
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/**
 * What each kind needs at proposal time. The full input is checked again by
 * the server function when the suggestion is accepted; this check catches a
 * malformed proposal before it reaches the person.
 */
const Payloads = {
  add_item: Schema.Struct({ name: Schema.NonEmptyString }),
  restock: Schema.Struct({ quantity: Count }),
  discard: Schema.Struct({
    reason: Schema.optional(Schema.Literals(DisposalReasonSchema.options)),
    date: Schema.optional(DateOnly),
  }),
  add_outfit: Schema.Struct({
    name: Schema.NonEmptyString,
    itemIds: Schema.optional(Schema.Array(Schema.String)),
  }),
  add_routine: Schema.Struct({ title: Schema.NonEmptyString, schedule: Schema.Unknown }),
} as const satisfies Record<SuggestionKind, Schema.Constraint>;

/** The kinds that act on an existing item, named by `targetId`. */
const TARGETS_ITEM: ReadonlySet<SuggestionKind> = new Set(["restock", "discard"]);

const NewSuggestion = Schema.Struct({
  kind: Schema.Literals(["add_item", "restock", "discard", "add_outfit", "add_routine"]),
  targetId: nullable(Schema.String),
  payload: Schema.Unknown,
  reason: Schema.NonEmptyString.check(Schema.isMaxLength(MAX_REASON)),
});

const SuggestionFilter = Schema.Struct({
  status: Schema.optional(Schema.Literals(["pending", "accepted", "dismissed"])),
  source: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
});
export type SuggestionFilter = typeof SuggestionFilter.Type;

const decodeNewSuggestion = decode(NewSuggestion);
const decodeFilter = decode(SuggestionFilter);

const ownedRow = (userId: string, id: string) =>
  query(() =>
    db
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.userId, userId), eq(suggestions.id, id)))
      .limit(1),
  ).pipe(Effect.flatMap(firstOrNotFound("suggestion", id)));

const parsePayload = (row: Row): unknown => {
  try {
    return JSON.parse(row.payload);
  } catch {
    return null;
  }
};

/** Rows with their payload parsed and their target item named. */
const present = Effect.fnUntraced(function* (userId: string, rows: readonly Row[]) {
  const targetIds = [
    ...new Set(
      rows.flatMap((row) => (row.targetId && TARGETS_ITEM.has(row.kind) ? [row.targetId] : [])),
    ),
  ];
  // In chunks: a page can name up to 100 items, past D1's parameter cap.
  const named = yield* Effect.forEach(chunk(targetIds, ID_LIST_CHUNK), (part) =>
    query(() =>
      db
        .select({ id: items.id, name: items.name })
        .from(items)
        .where(and(eq(items.userId, userId), inArray(items.id, part))),
    ),
  );
  const names = new Map(named.flat().map((item) => [item.id, item.name]));
  return rows.map((row): Suggestion => ({
    ...row,
    payload: parsePayload(row),
    targetName: row.targetId ? (names.get(row.targetId) ?? null) : null,
  }));
});

/** Newest first. Without a status, every suggestion; `source` narrows to one agent's. */
export const listSuggestions = Effect.fn("listSuggestions")(function* (
  userId: string,
  input: unknown = {},
) {
  const filter = yield* decodeFilter(input);
  const rows = yield* query(() =>
    db
      .select()
      .from(suggestions)
      .where(
        and(
          eq(suggestions.userId, userId),
          filter.status ? eq(suggestions.status, filter.status) : undefined,
          filter.source ? eq(suggestions.source, filter.source) : undefined,
        ),
      )
      .orderBy(desc(suggestions.createdAt))
      .limit(filter.limit ?? 50),
  );
  return yield* present(userId, rows);
});

export const getSuggestion = Effect.fn("getSuggestion")(function* (userId: string, id: string) {
  const row = yield* ownedRow(userId, id);
  const [shown] = yield* present(userId, [row]);
  return shown!;
});

/** Puts one proposal in the person's inbox. Changes nothing else. */
export const createSuggestion = Effect.fn("createSuggestion")(function* (
  userId: string,
  source: SuggestionSource,
  input: unknown,
) {
  const data = yield* decodeNewSuggestion(input);
  yield* decode(Payloads[data.kind])(data.payload);

  const payload = JSON.stringify(data.payload ?? {});
  if (payload.length > MAX_PAYLOAD) {
    return yield* new InvalidInput({ reason: `payload: longer than ${MAX_PAYLOAD} characters` });
  }
  if (TARGETS_ITEM.has(data.kind)) {
    if (!data.targetId) {
      return yield* new InvalidInput({ reason: `targetId: ${data.kind} needs the item's id` });
    }
    yield* requireItems(userId, [data.targetId]);
  }

  const id = newId();
  const createdAt = yield* timestamp;
  const value = <T>(v: T, name: string) => sql<T>`${v}`.as(name);
  // One statement: the row goes in only while the inbox holds fewer than
  // MAX_PENDING pending suggestions, so concurrent proposals can't both slip
  // past a separate count. It selects from the person's own `users` row.
  const pendingCount = db
    .select({ n: count() })
    .from(suggestions)
    .where(and(eq(suggestions.userId, userId), eq(suggestions.status, "pending")));
  const inserted = yield* query(() =>
    db
      .insert(suggestions)
      .select(
        db
          .select({
            id: value(id, "id"),
            userId: value(userId, "user_id"),
            kind: value(data.kind, "kind"),
            targetId: value(
              TARGETS_ITEM.has(data.kind) ? (data.targetId ?? null) : null,
              "target_id",
            ),
            payload: value(payload, "payload"),
            reason: value(data.reason, "reason"),
            source: value(source.id, "source"),
            sourceName: value(source.name ?? null, "source_name"),
            status: value("pending" as const, "status"),
            resultId: value(null, "result_id"),
            createdAt: value(createdAt, "created_at"),
            resolvedAt: value(null, "resolved_at"),
          })
          .from(users)
          .where(and(eq(users.id, userId), lt(pendingCount, MAX_PENDING))),
      )
      .returning({ id: suggestions.id }),
  );
  if (inserted.length === 0) {
    return yield* new InvalidInput({
      reason: `the inbox already holds ${MAX_PENDING} pending suggestions; wait for some to be resolved`,
    });
  }
  return yield* getSuggestion(userId, id);
});

/** Runs the proposed change through the app's own server functions. */
const apply = (userId: string, row: Row) => {
  const payload = parsePayload(row);
  switch (row.kind) {
    case "add_item":
      return Effect.map(createItem(userId, payload, row.id), (item) => item.id);
    case "restock":
      return Effect.map(
        updateItem(userId, row.targetId ?? "", {
          quantity: (payload as { quantity?: unknown } | null)?.quantity,
        }),
        (item) => item.id,
      );
    case "discard": {
      const { reason, date } = (payload ?? {}) as { reason?: string; date?: string };
      return Effect.map(
        disposeItem(userId, row.targetId ?? "", { reason, date }),
        (item) => item.id,
      );
    }
    case "add_outfit":
      return Effect.map(createOutfit(userId, payload, row.id), (outfit) => outfit.id);
    case "add_routine":
      return Effect.map(createRoutine(userId, payload, row.id), (routine) => routine.id);
  }
};

/** The id `apply` records: the row it created (the suggestion's own id) or the item it changed. */
const resultIdOf = (row: Row) => (TARGETS_ITEM.has(row.kind) ? (row.targetId ?? "") : row.id);

/**
 * Whether the suggestion's change is already in place, for when `apply`
 * failed: the write may have committed before a later read failed.
 */
const alreadyApplied = (userId: string, row: Row) => {
  const exists = (rows: readonly unknown[]) => rows.length > 0;
  switch (row.kind) {
    case "add_item":
      return Effect.map(
        query(() =>
          db
            .select({ id: items.id })
            .from(items)
            .where(and(eq(items.userId, userId), eq(items.id, row.id)))
            .limit(1),
        ),
        exists,
      );
    case "add_outfit":
      return Effect.map(
        query(() =>
          db
            .select({ id: outfits.id })
            .from(outfits)
            .where(and(eq(outfits.userId, userId), eq(outfits.id, row.id)))
            .limit(1),
        ),
        exists,
      );
    case "add_routine":
      return Effect.map(
        query(() =>
          db
            .select({ id: routines.id })
            .from(routines)
            .where(and(eq(routines.userId, userId), eq(routines.id, row.id)))
            .limit(1),
        ),
        exists,
      );
    case "restock":
    case "discard": {
      const payload = (parsePayload(row) ?? {}) as {
        quantity?: unknown;
        reason?: unknown;
        date?: unknown;
      };
      return Effect.map(
        query(() =>
          db
            .select({
              quantity: items.quantity,
              status: items.status,
              disposalReason: items.disposalReason,
              disposalDate: items.disposalDate,
            })
            .from(items)
            .where(and(eq(items.userId, userId), eq(items.id, row.targetId ?? "")))
            .limit(1),
        ),
        ([item]) => {
          if (item === undefined) return false;
          if (row.kind === "restock") return item.quantity === payload.quantity;
          // An already-disposed item is disposed before and after, so only the
          // proposed reason and date show whether the change landed.
          return (
            item.status === "disposed" &&
            (payload.reason === undefined || item.disposalReason === payload.reason) &&
            (payload.date === undefined || item.disposalDate === payload.date)
          );
        },
      );
    }
  }
};

/** Explains why a claim found nothing: no such suggestion, or already resolved. */
const claimMissed = (userId: string, id: string) =>
  Effect.flatMap(ownedRow(userId, id), (row) =>
    Effect.fail(new SuggestionResolved({ status: row.status })),
  );

/** Applies the suggestion's change and marks it accepted. */
export const acceptSuggestion = Effect.fn("acceptSuggestion")(function* (
  userId: string,
  id: string,
) {
  const now = yield* timestamp;
  const [claimed] = yield* query(() =>
    db
      .update(suggestions)
      .set({ status: "accepted", resolvedAt: now })
      .where(
        and(
          eq(suggestions.userId, userId),
          eq(suggestions.id, id),
          eq(suggestions.status, "pending"),
        ),
      )
      .returning(),
  );
  if (!claimed) return yield* claimMissed(userId, id);

  const release = query(() =>
    db
      .update(suggestions)
      .set({ status: "pending", resolvedAt: null })
      .where(and(eq(suggestions.userId, userId), eq(suggestions.id, id))),
  ).pipe(Effect.ignore);
  const resultId = yield* apply(userId, claimed).pipe(
    Effect.catch((error) =>
      alreadyApplied(userId, claimed).pipe(
        // When even this check fails, release it: a retry can't duplicate a
        // created row (its id is taken) and re-applies an edit to the same value.
        Effect.orElseSucceed(() => false),
        Effect.flatMap((applied) =>
          applied
            ? Effect.succeed(resultIdOf(claimed))
            : Effect.andThen(release, Effect.fail(error)),
        ),
      ),
    ),
    Effect.onInterrupt(() => release),
  );
  yield* query(() =>
    db
      .update(suggestions)
      .set({ resultId })
      .where(and(eq(suggestions.userId, userId), eq(suggestions.id, id))),
  );
  return yield* getSuggestion(userId, id);
});

/** Marks the suggestion dismissed. Nothing else changes. */
export const dismissSuggestion = Effect.fn("dismissSuggestion")(function* (
  userId: string,
  id: string,
) {
  const now = yield* timestamp;
  const [dismissed] = yield* query(() =>
    db
      .update(suggestions)
      .set({ status: "dismissed", resolvedAt: now })
      .where(
        and(
          eq(suggestions.userId, userId),
          eq(suggestions.id, id),
          eq(suggestions.status, "pending"),
        ),
      )
      .returning({ id: suggestions.id }),
  );
  if (!dismissed) return yield* claimMissed(userId, id);
  return yield* getSuggestion(userId, id);
});
