import { useMutation, useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show, createMemo } from "solid-js";

import { Boundary } from "../components/Boundary";
import { Field } from "../components/Field";
import { RequireUser } from "../components/RequireUser";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { APP_TIME_ZONE, today } from "../lib/format";
import { checked, integer, text } from "../lib/forms";
import { dueRoutinesQuery, prefetch, routinesQuery } from "../lib/queries";
import {
  addRoutine,
  changeRoutineStatus,
  resolveOccurrence,
  type Outcome,
  type Routine,
  type Schedule,
  type StatusChange,
} from "../lib/routines";

export const Route = createFileRoute("/routines")({
  loader: ({ context }) => {
    prefetch(context.queryClient, routinesQuery());
    prefetch(context.queryClient, dueRoutinesQuery());
  },
  head: () => ({ meta: [{ title: "定期タスク - Solid App" }] }),
  component: RoutinesPage,
});

function RoutinesPage() {
  return (
    <main class="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">定期タスク</h1>
      <RequireUser>
        <Boundary>
          <RoutineList />
        </Boundary>
        <Boundary>
          <AddRoutine />
        </Boundary>
      </RequireUser>
    </main>
  );
}

/** ISO weekdays, Monday = 1. */
const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"] as const;

function describeSchedule(schedule: Schedule): string {
  const { recurrence: r } = schedule;
  const every = (unit: string) => (r.interval === 1 ? `毎${unit}` : `${r.interval}${unit}ごと`);
  const base =
    r.frequency === "daily"
      ? every("日")
      : r.frequency === "weekly"
        ? `${r.interval === 1 ? "毎週" : `${r.interval}週ごと`} ${r.weekdays.map((d) => WEEKDAYS[d - 1]).join("・")}`
        : r.frequency === "monthly"
          ? every("月")
          : every("年");
  return `${base} ${schedule.time}${schedule.until ? `（${schedule.until}まで）` : ""}`;
}

function RoutineList() {
  const routines = useQuery(() => routinesQuery());
  const due = useQuery(() => dueRoutinesQuery());
  const dueIds = createMemo(() => new Set(due.data.map((routine) => routine.id)));

  const resolve = useMutation(() => ({
    mutationFn: (input: { id: string; outcome: Outcome; dueDate: string }) =>
      resolveOccurrence(input),
  }));
  const status = useMutation(() => ({
    mutationFn: (input: { id: string; change: StatusChange }) => changeRoutineStatus(input),
  }));
  const busy = () => resolve.isPending || status.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>一覧</CardTitle>
        <CardDescription>次の予定日の順に表示しています</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3">
        <Show when={resolve.error ?? status.error}>
          {(error) => (
            <p role="alert" class="text-sm text-destructive">
              {error().message}
            </p>
          )}
        </Show>
        <Show
          when={routines.data.length > 0}
          fallback={<p class="text-sm text-muted-foreground">定期タスクはありません。</p>}
        >
          <ul class="divide-y">
            <For each={routines.data}>
              {(routine: Routine) => (
                <li class="flex flex-wrap items-center justify-between gap-3 py-2">
                  <div class="min-w-0">
                    <p class="flex items-center gap-2 font-medium">
                      {routine.title}
                      <Show when={dueIds().has(routine.id)}>
                        <Badge>やる日</Badge>
                      </Show>
                      <Show when={routine.status === "paused"}>
                        <Badge variant="outline">一時停止中</Badge>
                      </Show>
                    </p>
                    <p class="truncate text-xs text-muted-foreground">
                      {describeSchedule(routine.schedule)}
                      {routine.nextDueDate ? ` ・ 次は ${routine.nextDueDate}` : " ・ 終了"}
                      {routine.notes ? ` ・ ${routine.notes}` : ""}
                    </p>
                  </div>
                  <div class="flex gap-2">
                    <Show when={routine.status === "active" && routine.nextDueDate}>
                      {(dueDate) => (
                        <>
                          <Button
                            size="sm"
                            disabled={busy()}
                            onClick={() =>
                              resolve
                                .mutate({
                                  id: routine.id,
                                  outcome: "completed",
                                  dueDate: dueDate(),
                                })
                                .catch(() => {})
                            }
                          >
                            完了
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy()}
                            onClick={() =>
                              resolve
                                .mutate({ id: routine.id, outcome: "skipped", dueDate: dueDate() })
                                .catch(() => {})
                            }
                          >
                            スキップ
                          </Button>
                        </>
                      )}
                    </Show>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy()}
                      onClick={() =>
                        status
                          .mutate({
                            id: routine.id,
                            change: routine.status === "paused" ? "resume" : "pause",
                          })
                          .catch(() => {})
                      }
                    >
                      {routine.status === "paused" ? "再開" : "一時停止"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy()}
                      onClick={() =>
                        status.mutate({ id: routine.id, change: "archive" }).catch(() => {})
                      }
                    >
                      アーカイブ
                    </Button>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </CardContent>
    </Card>
  );
}

function scheduleFrom(data: FormData): Schedule {
  const interval = integer(data, "interval") ?? 1;
  const frequency = text(data, "frequency") ?? "daily";
  const recurrence =
    frequency === "weekly"
      ? { frequency, interval, weekdays: checked(data, "weekdays").map(Number) }
      : { frequency, interval };
  const until = text(data, "until");
  return {
    startDate: text(data, "startDate") ?? today(),
    time: text(data, "time") ?? "09:00",
    timeZone: APP_TIME_ZONE,
    recurrence,
    ...(until ? { until } : {}),
  } as Schedule;
}

function AddRoutine() {
  const add = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addRoutine>[0]) => addRoutine(input),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>定期タスクを追加</CardTitle>
        <CardDescription>
          繰り返しは作成後に変えられません。変えるときはアーカイブして作り直してください
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            try {
              await add.mutate({
                title: text(data, "title") ?? "",
                notes: text(data, "notes") ?? null,
                schedule: scheduleFrom(data),
              });
              form.reset();
            } catch {
              // Shown through `add.error`; the form keeps what was typed.
            }
          }}
        >
          <Field label="タイトル">
            <Input name="title" required />
          </Field>
          <div class="grid grid-cols-2 gap-3">
            <Field label="繰り返し">
              <Select name="frequency">
                <option value="daily">日ごと</option>
                <option value="weekly">週ごと</option>
                <option value="monthly">月ごと</option>
                <option value="yearly">年ごと</option>
              </Select>
            </Field>
            <Field label="間隔">
              <Input name="interval" type="number" min="1" value="1" />
            </Field>
          </div>
          <fieldset class="flex flex-wrap gap-3 text-sm">
            <legend class="mb-1 text-sm">曜日（週ごとのとき）</legend>
            <For each={WEEKDAYS}>
              {(label, index) => (
                <label class="flex items-center gap-1">
                  <input type="checkbox" name="weekdays" value={String(index() + 1)} />
                  {label}
                </label>
              )}
            </For>
          </fieldset>
          <div class="grid grid-cols-3 gap-3">
            <Field label="開始日（空なら今日）">
              <Input name="startDate" type="date" />
            </Field>
            <Field label="時刻">
              <Input name="time" type="time" value="09:00" />
            </Field>
            <Field label="終了日（任意）">
              <Input name="until" type="date" />
            </Field>
          </div>
          <Field label="メモ">
            <Input name="notes" />
          </Field>
          <Show when={add.error}>
            {(error) => (
              <p role="alert" class="text-sm text-destructive">
                {error().message}
              </p>
            )}
          </Show>
          <Button type="submit" disabled={add.isPending}>
            追加
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
