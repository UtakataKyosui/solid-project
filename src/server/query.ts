// Shared plumbing for the query modules (db.ts, inventory.ts, wardrobe.ts,
// schedule.ts): the tagged errors they fail with, the Promise → Effect bridge,
// atomic batches, ids/timestamps, ownership checks and input decoding.
//
// Everything is scoped by `userId`. D1 enforces foreign keys but not who owns
// the referenced row, so any id that arrives from a caller and points at
// another table goes through `requireOwned` before it is written.
import "server-only";
import { DateTime, Effect, Option, Schema } from "effect";
import { db, type BatchItem } from "void/db";

/** A D1 query failed. */
export class DbError extends Schema.TaggedError<DbError>()("DbError", {
  cause: Schema.Unknown,
}) {
  override get message() {
    return `db: query failed — ${String(this.cause)}`;
  }
}

/** The row does not exist, or belongs to another user. */
export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", {
  entity: Schema.String,
  id: Schema.String,
}) {
  override get message() {
    return `No ${this.entity} "${this.id}"`;
  }
}

/** The input did not match its schema. */
export class InvalidInput extends Schema.TaggedError<InvalidInput>()("InvalidInput", {
  reason: Schema.String,
}) {
  override get message() {
    return `Invalid input: ${this.reason}`;
  }
}

export const query = <A>(run: () => PromiseLike<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new DbError({ cause }) });

/** Several writes as one atomic D1 batch (D1 has no interactive transactions). */
export type Statement = BatchItem<"sqlite">;
export const batch = (statements: readonly [Statement, ...Statement[]]) =>
  query(() => db.batch(statements as [Statement, ...Statement[]]));

export const newId = () => crypto.randomUUID();

/** The current instant as a UTC ISO-8601 string, from Effect's Clock. */
export const timestamp = Effect.map(DateTime.now, DateTime.formatIso);

/** The first row of a select, or `NotFound`. */
export const firstOrNotFound =
  (entity: string, id: string) =>
  <A>(rows: readonly A[]): Effect.Effect<A, NotFound> => {
    const [row] = rows;
    return row === undefined ? Effect.fail(new NotFound({ entity, id })) : Effect.succeed(row);
  };

/** D1 rejects a statement with more than 100 bound parameters (batching doesn't lift it). */
export const D1_MAX_BOUND_PARAMETERS = 100;

export const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const parts: T[][] = [];
  for (let at = 0; at < items.length; at += size) parts.push(items.slice(at, at + size));
  return parts;
};

/**
 * One INSERT statement per bounded slice of `rows`, for a table of `columns`
 * columns (counted in full, since drizzle may bind a default for any omitted
 * one). Spread the result into a `batch` so the slices stay atomic.
 */
export const insertChunks = <Row, S extends Statement>(
  rows: readonly Row[],
  columns: number,
  insert: (part: Row[]) => S,
): S[] => chunk(rows, Math.max(1, Math.floor(D1_MAX_BOUND_PARAMETERS / columns))).map(insert);

/** Ids per `IN (...)` list, leaving room for the other bound values (user, event, ...). */
export const ID_LIST_CHUNK = D1_MAX_BOUND_PARAMETERS - 10;

/**
 * Fails with `NotFound` for the first id that `find` does not return. `find`
 * must select only rows the user owns, e.g.
 * `(ids) => db.select({ id: items.id }).from(items).where(and(eq(items.userId, u), inArray(items.id, ids)))`.
 * It is called once per `ID_LIST_CHUNK` ids to stay under D1's parameter cap.
 */
export const requireOwned = (
  entity: string,
  ids: readonly (string | null | undefined)[],
  find: (ids: string[]) => PromiseLike<{ id: string }[]>,
): Effect.Effect<void, DbError | NotFound> => {
  const wanted = [...new Set(ids.filter((id): id is string => id != null))];
  if (wanted.length === 0) return Effect.void;
  return Effect.forEach(chunk(wanted, ID_LIST_CHUNK), (part) => query(() => find(part))).pipe(
    Effect.flatMap((found) => {
      const owned = new Set(found.flat().map((row) => row.id));
      const missing = wanted.find((id) => !owned.has(id));
      return missing === undefined
        ? Effect.void
        : Effect.fail(new NotFound({ entity, id: missing }));
    }),
  );
};

/** Decodes untrusted input with a Schema, failing with `InvalidInput`. */
export const decode = <S extends Schema.Constraint>(schema: S) => {
  const parse = Schema.decodeUnknownEffect(schema);
  return (input: unknown) =>
    parse(input).pipe(Effect.mapError((error) => new InvalidInput({ reason: error.message })));
};

const isCalendarDay = (value: string): boolean => {
  const parsed = DateTime.make(value);
  // Impossible days (2026-02-30) roll over to the next month, so a day that
  // doesn't survive the round trip isn't a real one.
  return (
    Option.isSome(parsed) && DateTime.formatIso(DateTime.toUtc(parsed.value)).startsWith(value)
  );
};

/** `YYYY-MM-DD`, and a day that exists. */
export const DateOnly = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/)).check(
  Schema.makeFilter((value: string) => isCalendarDay(value) || "not a calendar day"),
);
