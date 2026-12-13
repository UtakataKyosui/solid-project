// Routines (定期タスク): recurring household tasks and the record of each
// occurrence that was done or skipped. Server-only, every operation is an
// Effect scoped by `userId`; see query.ts for the shared errors and helpers.
//
// The scheduling rules live in @utakatakyosui/kurashi: it validates a
// schedule, finds the next occurrence and turns "done" / "skipped" into the
// advanced task plus a record. This module only loads rows into kurashi's
// Task shape and writes its results back. kurashi needs `globalThis.Temporal`
// (the Worker enables it with the `temporal` compatibility flag).
//
// Completing or skipping writes the record and the advanced task in one D1
// batch. The record's (routine_id, occurrence_date) is unique, so a second
// press on the same occurrence fails the whole batch instead of recording it
// twice, and the task update only applies while `next_due_date` still holds
// the value the change was computed from.
import "server-only";
import { routineRecords, routines } from "@schema";
import {
  createTask,
  parseTask,
  updateTask,
  type CreateTaskInput,
  type DomainError,
  type OpContext,
  type Result,
  type Schedule,
  type Task,
} from "@utakatakyosui/kurashi";
import {
  archiveTask,
  completeTask,
  dueTasks,
  pauseTask,
  resumeTask,
  skipTask,
  upcomingOccurrences,
  type TaskChange,
  type UpcomingOccurrence,
} from "@utakatakyosui/kurashi/core";
import { DateTime, Effect, Option, Schema } from "effect";
import { and, asc, db, desc, eq, isNull, ne } from "void/db";
import { requireItems } from "./inventory";
import {
  DateOnly,
  DbError,
  InvalidInput,
  NotFound,
  batch,
  decode,
  firstOrNotFound,
  newId,
  query,
  timestamp,
} from "./query";

type Row = typeof routines.$inferSelect;
export type RoutineRecord = typeof routineRecords.$inferSelect;
export type RoutineStatus = Row["status"];
export type { Schedule } from "@utakatakyosui/kurashi";

/** A routine as the app sees it: the row with its schedule parsed. */
export type Routine = Omit<Row, "schedule"> & { schedule: Schedule };
export type RoutineDetail = Routine & { records: RoutineRecord[] };
export type DueRoutine = UpcomingOccurrence & { routine: Routine };

/**
 * The occurrence was already done or skipped (a second press, or a retry that
 * reached an advanced routine), or the routine is paused, archived or over.
 */
export class RoutineConflict extends Schema.TaggedError<RoutineConflict>()("RoutineConflict", {
  reason: Schema.String,
}) {
  override get message() {
    return this.reason;
  }
}

/** How many past records `getRoutine` returns. */
const RECENT_RECORDS = 20;

const nullable = <S extends Schema.Constraint>(schema: S) => Schema.optional(Schema.NullOr(schema));

const NewRoutine = Schema.Struct({
  title: Schema.NonEmptyString,
  notes: nullable(Schema.String),
  // kurashi owns the schedule's rules; it is checked by createTask.
  schedule: Schema.Unknown,
  itemId: nullable(Schema.String),
});

const RoutinePatch = Schema.Struct({
  title: Schema.optional(Schema.NonEmptyString),
  notes: nullable(Schema.String),
  itemId: nullable(Schema.String),
});

const decodeNewRoutine = decode(NewRoutine);
const decodeRoutinePatch = decode(RoutinePatch);
const decodeDay = decode(DateOnly);

/** kurashi's Result as an Effect; a broken transition is a conflict, the rest bad input. */
const fromResult = <A>(result: Result<A>): Effect.Effect<A, InvalidInput | RoutineConflict> =>
  result.ok ? Effect.succeed(result.value) : Effect.fail(toError(result.error));

const toError = (error: DomainError) =>
  error.code === "INVALID_TRANSITION"
    ? new RoutineConflict({ reason: error.message })
    : new InvalidInput({ reason: error.message });

/** kurashi's clock and id source, from Effect's Clock and the app's ids. */
const opContext = Effect.map(timestamp, (now): OpContext => ({
  clock: { now: () => now },
  ids: { generate: newId },
}));

const parseSchedule = (row: Row) =>
  Effect.try({
    try: () => JSON.parse(row.schedule) as unknown,
    catch: () => new InvalidInput({ reason: `routine "${row.id}" has a broken schedule` }),
  });

/** A stored row as kurashi's Task (validated, so a bad row fails loudly). */
const toTask = Effect.fnUntraced(function* (row: Row) {
  const schedule = yield* parseSchedule(row);
  return yield* fromResult(
    parseTask({
      id: row.id,
      title: row.title,
      ...(row.notes == null ? {} : { notes: row.notes }),
      schedule,
      status: row.status,
      nextDueDate: row.nextDueDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }),
  );
});

const toRoutine = (row: Row, task: Task): Routine => ({ ...row, schedule: task.schedule });

const loadRow = (userId: string, id: string) =>
  query(() =>
    db
      .select()
      .from(routines)
      .where(and(eq(routines.userId, userId), eq(routines.id, id)))
      .limit(1),
  ).pipe(Effect.flatMap(firstOrNotFound("routine", id)));

export interface RoutineFilter {
  /** Only this status. Without it, every routine that is not archived. */
  status?: RoutineStatus;
}

/** Routines by next due date (ended ones last), then title. */
export const listRoutines = Effect.fn("listRoutines")(function* (
  userId: string,
  filter: RoutineFilter = {},
) {
  const rows = yield* query(() =>
    db
      .select()
      .from(routines)
      .where(
        and(
          eq(routines.userId, userId),
          filter.status ? eq(routines.status, filter.status) : ne(routines.status, "archived"),
        ),
      )
      .orderBy(asc(routines.title)),
  );
  const listed = yield* Effect.forEach(rows, (row) =>
    Effect.map(toTask(row), (task) => toRoutine(row, task)),
  );
  // SQLite sorts NULL first; an ended routine belongs at the end.
  return listed.sort((a, b) =>
    a.nextDueDate === b.nextDueDate
      ? 0
      : a.nextDueDate === null
        ? 1
        : b.nextDueDate === null
          ? -1
          : a.nextDueDate < b.nextDueDate
            ? -1
            : 1,
  );
});

export const getRoutine = Effect.fn("getRoutine")(function* (userId: string, id: string) {
  const row = yield* loadRow(userId, id);
  const task = yield* toTask(row);
  const records = yield* query(() =>
    db
      .select()
      .from(routineRecords)
      .where(eq(routineRecords.routineId, id))
      .orderBy(desc(routineRecords.occurrenceDate))
      .limit(RECENT_RECORDS),
  );
  return { ...toRoutine(row, task), records } satisfies RoutineDetail;
});

/** `id` lets a caller fix the new routine's id ahead of time (see suggestions.ts). */
export const createRoutine = Effect.fn("createRoutine")(function* (
  userId: string,
  input: unknown,
  id?: string,
) {
  const data = yield* decodeNewRoutine(input);
  yield* requireItems(userId, data.itemId ? [data.itemId] : []);
  const base = yield* opContext;
  const ctx: OpContext = id === undefined ? base : { ...base, ids: { generate: () => id } };
  const task = yield* fromResult(
    createTask(
      {
        title: data.title,
        ...(data.notes == null ? {} : { notes: data.notes }),
        schedule: data.schedule as CreateTaskInput["schedule"],
      },
      ctx,
    ),
  );
  yield* query(() =>
    db.insert(routines).values({
      id: task.id,
      userId,
      title: task.title,
      notes: task.notes ?? null,
      schedule: JSON.stringify(task.schedule),
      status: task.status,
      nextDueDate: task.nextDueDate,
      itemId: data.itemId ?? null,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    }),
  );
  return yield* getRoutine(userId, task.id);
});

/**
 * Edits the title, notes and linked item; `null` clears notes or the item.
 * The schedule is fixed once created (kurashi's rule, so past records keep
 * their meaning): to change it, archive the routine and create another.
 */
export const updateRoutine = Effect.fn("updateRoutine")(function* (
  userId: string,
  id: string,
  input: unknown,
) {
  const patch = yield* decodeRoutinePatch(input);
  const row = yield* loadRow(userId, id);
  if (patch.itemId) yield* requireItems(userId, [patch.itemId]);
  const ctx = yield* opContext;
  const task = yield* toTask(row);
  const edited = yield* fromResult(
    updateTask(
      task,
      {
        ...(patch.title === undefined ? {} : { title: patch.title }),
        ...(patch.notes === undefined ? {} : { notes: patch.notes }),
      },
      ctx,
    ),
  );
  yield* query(() =>
    db
      .update(routines)
      .set({
        title: edited.title,
        notes: edited.notes ?? null,
        itemId: patch.itemId === undefined ? row.itemId : patch.itemId,
        updatedAt: edited.updatedAt,
      })
      .where(and(eq(routines.userId, userId), eq(routines.id, id))),
  );
  return yield* getRoutine(userId, id);
});

export type Outcome = RoutineRecord["outcome"];

/**
 * Marks the routine's next occurrence done or skipped and advances it.
 * `expectedDueDate` is the occurrence the person saw: when the routine has
 * moved on since (a second press, another device), nothing is written and
 * the call fails with `RoutineConflict`.
 */
export const resolveRoutine = Effect.fn("resolveRoutine")(function* (
  userId: string,
  id: string,
  outcome: Outcome,
  expectedDueDate?: string,
) {
  const expected = expectedDueDate === undefined ? undefined : yield* decodeDay(expectedDueDate);
  const row = yield* loadRow(userId, id);
  const task = yield* toTask(row);
  const ctx = yield* opContext;
  const options = expected === undefined ? {} : { expectedDueDate: expected };
  const change: TaskChange = yield* fromResult(
    outcome === "completed" ? completeTask(task, ctx, options) : skipTask(task, ctx, options),
  );
  // kurashi only resolves the routine's current occurrence, so the update
  // applies only while the row still points at it.
  const occurrence = change.record.occurrenceDate;
  yield* batch([
    db.insert(routineRecords).values({
      id: change.record.id,
      userId,
      routineId: id,
      occurrenceDate: occurrence,
      outcome: change.record.outcome,
      recordedAt: change.record.recordedAt,
    }),
    db
      .update(routines)
      .set({ nextDueDate: change.task.nextDueDate, updatedAt: change.task.updatedAt })
      .where(
        and(eq(routines.userId, userId), eq(routines.id, id), eq(routines.nextDueDate, occurrence)),
      ),
  ]).pipe(Effect.catchTag("DbError", (error) => explainRace(userId, id, occurrence, error)));
  return yield* getRoutine(userId, id);
});

/**
 * A failed resolve batch. When the routine has moved past `occurrence` since
 * it was read, the unique (routine, occurrence) index refused a second record
 * for a press that raced another: report that as a conflict, not a DB fault.
 */
const explainRace = (
  userId: string,
  id: string,
  occurrence: string,
  error: DbError,
): Effect.Effect<never, DbError | NotFound | RoutineConflict> =>
  Effect.flatMap(loadRow(userId, id), (now): Effect.Effect<never, DbError | RoutineConflict> =>
    now.nextDueDate === occurrence
      ? Effect.fail(error)
      : Effect.fail(
          new RoutineConflict({ reason: `The occurrence on ${occurrence} was already recorded` }),
        ),
  );

export type StatusChange = "pause" | "resume" | "archive";

const transitions = { pause: pauseTask, resume: resumeTask, archive: archiveTask } as const;

/** Pauses, resumes or archives a routine (its records stay). */
export const setRoutineStatus = Effect.fn("setRoutineStatus")(function* (
  userId: string,
  id: string,
  change: StatusChange,
) {
  const row = yield* loadRow(userId, id);
  const task = yield* toTask(row);
  const ctx = yield* opContext;
  const next = yield* fromResult(transitions[change](task, ctx));
  // The change was computed from `row`, so it applies only while the routine
  // still has that status and occurrence. Otherwise another device moved it
  // (completed it, say) and writing this stale due date would point the
  // routine back at an occurrence that is already recorded.
  const [updated] = yield* query(() =>
    db
      .update(routines)
      .set({ status: next.status, nextDueDate: next.nextDueDate, updatedAt: next.updatedAt })
      .where(
        and(
          eq(routines.userId, userId),
          eq(routines.id, id),
          eq(routines.status, row.status),
          row.nextDueDate === null
            ? isNull(routines.nextDueDate)
            : eq(routines.nextDueDate, row.nextDueDate),
        ),
      )
      .returning({ id: routines.id }),
  );
  if (!updated) {
    return yield* Effect.fail(
      new RoutineConflict({ reason: "The routine changed while it was being updated" }),
    );
  }
  return yield* getRoutine(userId, id);
});

/** Deletes the routine and its records. Archiving keeps them; prefer it. */
export const deleteRoutine = Effect.fn("deleteRoutine")(function* (userId: string, id: string) {
  yield* query(() =>
    db
      .delete(routines)
      .where(and(eq(routines.userId, userId), eq(routines.id, id)))
      .returning({ id: routines.id }),
  ).pipe(Effect.flatMap(firstOrNotFound("routine", id)));
});

const activeTasks = Effect.fnUntraced(function* (userId: string) {
  const rows = yield* query(() =>
    db
      .select()
      .from(routines)
      .where(and(eq(routines.userId, userId), eq(routines.status, "active"))),
  );
  const tasks = yield* Effect.forEach(rows, toTask);
  return { rows: new Map(rows.map((row) => [row.id, row])), tasks };
});

/** An ISO date-time (any offset) as a UTC instant, as kurashi compares them. */
const toIso = (value: string) =>
  Option.match(DateTime.make(value), {
    onNone: () => Effect.fail(new InvalidInput({ reason: `not a date-time: "${value}"` })),
    onSome: (parsed) => Effect.succeed(DateTime.formatIso(DateTime.toUtc(parsed))),
  });

/**
 * Active routines whose next occurrence is scheduled at or before `at`
 * (default: now), overdue ones included, earliest first.
 */
export const dueRoutines = Effect.fn("dueRoutines")(function* (userId: string, at?: string) {
  const instant = at === undefined ? yield* timestamp : yield* toIso(at);
  const { rows, tasks } = yield* activeTasks(userId);
  const due = yield* fromResult(dueTasks(tasks, instant));
  return due.flatMap((task) => {
    const row = rows.get(task.id);
    return row ? [toRoutine(row, task)] : [];
  });
});

/**
 * Every unprocessed occurrence of the active routines scheduled in
 * [`from`, `to`), in time order. Overdue occurrences inside the range are
 * listed; ones already done or skipped are not.
 */
export const upcomingRoutines = Effect.fn("upcomingRoutines")(function* (
  userId: string,
  range: { from: string; to: string },
) {
  const from = yield* toIso(range.from);
  const to = yield* toIso(range.to);
  const { rows, tasks } = yield* activeTasks(userId);
  const upcoming = yield* fromResult(upcomingOccurrences(tasks, from, to));
  return upcoming.flatMap((occurrence): DueRoutine[] => {
    const row = rows.get(occurrence.taskId);
    const task = tasks.find((t) => t.id === occurrence.taskId);
    return row && task ? [{ ...occurrence, routine: toRoutine(row, task) }] : [];
  });
});
