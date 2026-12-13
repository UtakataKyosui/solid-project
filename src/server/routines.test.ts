/**
 * Routines against the real SQLite stand-in (see test-db.ts). The clock is
 * pinned so due dates are predictable; kurashi needs Temporal, which the
 * server test project turns on with `--harmony-temporal`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Effect } from "effect";

vi.mock("void/db", async () => (await import("./test-db")).queryModule());
vi.mock("@schema", async () => (await import("./test-db")).queryModule());

import { createItem } from "./inventory";
import {
  createRoutine,
  deleteRoutine,
  dueRoutines,
  getRoutine,
  listRoutines,
  resolveRoutine,
  setRoutineStatus,
  upcomingRoutines,
  updateRoutine,
} from "./routines";
import { beforeNextStatement, execRaw, resetDb } from "./test-db";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);
const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect));

const weekly = (startDate: string, weekdays: number[]) => ({
  startDate,
  time: "09:00",
  timeZone: "Asia/Tokyo",
  recurrence: { frequency: "weekly", interval: 1, weekdays },
});

beforeEach(() => {
  resetDb();
  // Monday 2026-12-14, 08:00 in Tokyo.
  vi.useFakeTimers({ now: new Date("2026-12-13T23:00:00Z"), toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("routines", () => {
  it("creates a routine with its first due date and reads it back", async () => {
    const routine = await run(
      createRoutine("u1", {
        title: "ゴミ出し",
        notes: "燃えるゴミ",
        schedule: weekly("2026-12-14", [1, 4]),
      }),
    );

    expect(routine).toMatchObject({
      title: "ゴミ出し",
      notes: "燃えるゴミ",
      userId: "u1",
      status: "active",
      nextDueDate: "2026-12-14",
      itemId: null,
      records: [],
    });
    expect(routine.schedule.recurrence).toMatchObject({ frequency: "weekly", weekdays: [1, 4] });
    expect(await run(getRoutine("u1", routine.id))).toEqual(routine);
  });

  it("refuses a schedule kurashi rejects", async () => {
    const error = await failure(
      createRoutine("u1", {
        title: "変な予定",
        schedule: { ...weekly("2026-12-14", [1]), timeZone: "Not/AZone" },
      }),
    );
    expect(error._tag).toBe("InvalidInput");
  });

  it("links an owned item and refuses someone else's", async () => {
    const filter = await run(createItem("u1", { name: "浄水器カートリッジ" }));
    const routine = await run(
      createRoutine("u1", {
        title: "カートリッジ交換",
        schedule: {
          startDate: "2027-01-01",
          timeZone: "Asia/Tokyo",
          recurrence: { frequency: "monthly", interval: 3 },
        },
        itemId: filter.id,
      }),
    );
    expect(routine.itemId).toBe(filter.id);

    const error = await failure(
      createRoutine("u2", { title: "x", schedule: weekly("2026-12-14", [1]), itemId: filter.id }),
    );
    expect(error._tag).toBe("NotFound");
  });

  it("completes the occurrence once and advances to the next one", async () => {
    const routine = await run(
      createRoutine("u1", { title: "ゴミ出し", schedule: weekly("2026-12-14", [1, 4]) }),
    );

    const done = await run(resolveRoutine("u1", routine.id, "completed", "2026-12-14"));
    expect(done.nextDueDate).toBe("2026-12-17");
    expect(done.records).toMatchObject([
      { occurrenceDate: "2026-12-14", outcome: "completed", userId: "u1" },
    ]);

    // A second press for the same occurrence changes nothing.
    const again = await failure(resolveRoutine("u1", routine.id, "completed", "2026-12-14"));
    expect(again._tag).toBe("RoutineConflict");
    expect((await run(getRoutine("u1", routine.id))).records).toHaveLength(1);

    const skipped = await run(resolveRoutine("u1", routine.id, "skipped"));
    expect(skipped.nextDueDate).toBe("2026-12-21");
    expect(skipped.records.map((r) => [r.occurrenceDate, r.outcome])).toEqual([
      ["2026-12-17", "skipped"],
      ["2026-12-14", "completed"],
    ]);
  });

  it("pauses, resumes and archives", async () => {
    const routine = await run(
      createRoutine("u1", { title: "植木の水やり", schedule: weekly("2026-12-14", [3]) }),
    );

    const paused = await run(setRoutineStatus("u1", routine.id, "pause"));
    expect(paused.status).toBe("paused");
    expect((await failure(resolveRoutine("u1", routine.id, "completed")))._tag).toBe(
      "RoutineConflict",
    );

    expect((await run(setRoutineStatus("u1", routine.id, "resume"))).status).toBe("active");
    await run(setRoutineStatus("u1", routine.id, "archive"));
    expect(await run(listRoutines("u1"))).toEqual([]);
    expect(await run(listRoutines("u1", { status: "archived" }))).toHaveLength(1);
  });

  it("refuses a status change when the routine moved underneath it", async () => {
    const routine = await run(
      createRoutine("u1", { title: "植木の水やり", schedule: weekly("2026-12-14", [1]) }),
    );
    // Another device completes the 12-14 occurrence after the pause read the row.
    beforeNextStatement(/^update "routines" set "status"/, () =>
      execRaw(
        `INSERT INTO routine_records (id, user_id, routine_id, occurrence_date, outcome, recorded_at)
         VALUES ('r-other', 'u1', '${routine.id}', '2026-12-14', 'completed', 0);
         UPDATE routines SET next_due_date = '2026-12-21' WHERE id = '${routine.id}';`,
      ),
    );

    const conflict = await failure(setRoutineStatus("u1", routine.id, "pause"));
    expect(conflict._tag).toBe("RoutineConflict");

    // The other device's advance stands, and a retry works from it.
    expect(await run(getRoutine("u1", routine.id))).toMatchObject({
      status: "active",
      nextDueDate: "2026-12-21",
    });
    expect((await run(setRoutineStatus("u1", routine.id, "pause"))).status).toBe("paused");
    const resumed = await run(setRoutineStatus("u1", routine.id, "resume"));
    expect(resumed.status).toBe("active");
    expect((await run(resolveRoutine("u1", resumed.id, "completed"))).records).toHaveLength(2);
  });

  it("edits title, notes and item but keeps the schedule", async () => {
    const routine = await run(
      createRoutine("u1", { title: "掃除", notes: "風呂", schedule: weekly("2026-12-14", [6]) }),
    );
    const edited = await run(updateRoutine("u1", routine.id, { title: "風呂掃除", notes: null }));
    expect(edited).toMatchObject({ title: "風呂掃除", notes: null, nextDueDate: "2026-12-19" });
  });

  it("lists due and upcoming occurrences", async () => {
    const trash = await run(
      createRoutine("u1", { title: "ゴミ出し", schedule: weekly("2026-12-07", [1]) }),
    );
    await run(createRoutine("u1", { title: "シーツ洗濯", schedule: weekly("2026-12-19", [6]) }));
    await run(createRoutine("u2", { title: "他人のタスク", schedule: weekly("2026-12-07", [1]) }));

    // Created after its start, so the overdue Monday 2026-12-07 is due now.
    const due = await run(dueRoutines("u1"));
    expect(due.map((r) => r.id)).toEqual([trash.id]);

    const upcoming = await run(
      upcomingRoutines("u1", {
        from: "2026-12-14T00:00:00+09:00",
        to: "2026-12-21T00:00:00+09:00",
      }),
    );
    expect(upcoming.map((o) => [o.routine.title, o.occurrenceDate])).toEqual([
      ["ゴミ出し", "2026-12-14"],
      ["シーツ洗濯", "2026-12-19"],
    ]);
  });

  it("keeps routines per user and deletes with records", async () => {
    const routine = await run(
      createRoutine("u1", { title: "ゴミ出し", schedule: weekly("2026-12-14", [1]) }),
    );
    expect((await failure(getRoutine("u2", routine.id)))._tag).toBe("NotFound");
    expect((await failure(deleteRoutine("u2", routine.id)))._tag).toBe("NotFound");

    await run(resolveRoutine("u1", routine.id, "completed"));
    await run(deleteRoutine("u1", routine.id));
    expect((await failure(getRoutine("u1", routine.id)))._tag).toBe("NotFound");
  });
});
