// The RPC layer for routines (定期タスク): recurring tasks and the record of
// each occurrence done or skipped; see src/lib/inventory.ts for how these
// server functions are built and scoped.
//
// A schedule crosses the wire as kurashi's Schedule (ISO dates, an IANA zone,
// ISO weekdays with Monday = 1). Completing or skipping sends the occurrence
// the person saw, so a second press on a stale screen records nothing.
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import { runForUser } from "../server/auth";
import {
  createRoutine,
  deleteRoutine,
  dueRoutines,
  getRoutine as findRoutine,
  listRoutines,
  resolveRoutine,
  setRoutineStatus,
  updateRoutine,
  upcomingRoutines,
  type Outcome,
  type RoutineFilter,
  type Schedule,
  type StatusChange,
} from "../server/routines";

export type {
  DueRoutine,
  Outcome,
  Routine,
  RoutineDetail,
  RoutineFilter,
  RoutineRecord,
  RoutineStatus,
  Schedule,
  StatusChange,
} from "../server/routines";

export interface NewRoutineInput {
  title: string;
  notes?: string | null;
  schedule: Schedule;
  itemId?: string | null;
}

export type RoutinePatchInput = Partial<Pick<NewRoutineInput, "title" | "notes" | "itemId">>;

export const getRoutines = GET(async (filter?: RoutineFilter) => {
  "use server";
  return runForUser((userId) => listRoutines(userId, filter));
});

export const getRoutine = GET(async (id: string) => {
  "use server";
  return runForUser((userId) => findRoutine(userId, id));
});

/** Active routines due by now, overdue ones included. */
export const getDueRoutines = GET(async () => {
  "use server";
  return runForUser((userId) => dueRoutines(userId));
});

/** Every open occurrence scheduled in [from, to), in time order. */
export const getUpcomingRoutines = GET(async (range: { from: string; to: string }) => {
  "use server";
  return runForUser((userId) => upcomingRoutines(userId, range));
});

export async function addRoutine(input: NewRoutineInput) {
  "use server";
  await runForUser((userId) => createRoutine(userId, input));
  return reload({ revalidate: ["routines"] });
}

export async function editRoutine(input: { id: string; patch: RoutinePatchInput }) {
  "use server";
  await runForUser((userId) => updateRoutine(userId, input.id, input.patch));
  return reload({ revalidate: ["routines"] });
}

/** Marks the occurrence on `dueDate` done or skipped and moves to the next one. */
export async function resolveOccurrence(input: { id: string; outcome: Outcome; dueDate: string }) {
  "use server";
  await runForUser((userId) => resolveRoutine(userId, input.id, input.outcome, input.dueDate));
  return reload({ revalidate: ["routines"] });
}

export async function changeRoutineStatus(input: { id: string; change: StatusChange }) {
  "use server";
  await runForUser((userId) => setRoutineStatus(userId, input.id, input.change));
  return reload({ revalidate: ["routines"] });
}

export async function removeRoutine(id: string) {
  "use server";
  await runForUser((userId) => deleteRoutine(userId, id));
  return reload({ revalidate: ["routines"] });
}
