import { useMutation, useQuery } from "@tanstack/solid-query";
import { Link, createFileRoute } from "@tanstack/solid-router";
import { For, Show } from "solid-js";

import { Boundary } from "../components/Boundary";
import { Field } from "../components/Field";
import { RequireUser } from "../components/RequireUser";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { formatDateTime, fromDateTimeInput } from "../lib/format";
import { compact, text } from "../lib/forms";
import { eventsQuery, prefetch } from "../lib/queries";
import { addEvent } from "../lib/schedule";

export const Route = createFileRoute("/events/")({
  loader: ({ context }) => {
    prefetch(context.queryClient, eventsQuery());
  },
  head: () => ({ meta: [{ title: "予定 - Solid App" }] }),
  component: EventsPage,
});

function EventsPage() {
  return (
    <main class="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">予定</h1>
      <RequireUser>
        <Boundary>
          <EventList />
        </Boundary>
        <Boundary>
          <AddEvent />
        </Boundary>
      </RequireUser>
    </main>
  );
}

function EventList() {
  const events = useQuery(() => eventsQuery());

  return (
    <Card>
      <CardHeader>
        <CardTitle>一覧</CardTitle>
        <CardDescription>開始日時の順に表示しています（日本時間）</CardDescription>
      </CardHeader>
      <CardContent>
        <Show
          when={events.data.length > 0}
          fallback={<p class="text-sm text-muted-foreground">予定はありません。</p>}
        >
          <ul class="divide-y">
            <For each={events.data}>
              {(event) => (
                <li class="flex items-center justify-between gap-3 py-2">
                  <div class="min-w-0">
                    <Link
                      to="/events/$id"
                      params={{ id: event.id }}
                      class="font-medium underline-offset-4 hover:underline"
                    >
                      {event.title}
                    </Link>
                    <p class="truncate text-xs text-muted-foreground">
                      {formatDateTime(event.startsAt, event.allDay)}
                      {event.place ? ` ・ ${event.place}` : ""}
                    </p>
                  </div>
                  <Show when={event.allDay}>
                    <Badge variant="outline">終日</Badge>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </CardContent>
    </Card>
  );
}

function AddEvent() {
  const add = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addEvent>[0]) => addEvent(input),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>予定を追加</CardTitle>
        <CardDescription>コーディネートや持ち物は、追加後の詳細ページで選べます</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const startsAt = text(data, "startsAt");
            const endsAt = text(data, "endsAt");
            try {
              await add.mutate(
                compact({
                  title: text(data, "title") ?? "",
                  startsAt: startsAt ? fromDateTimeInput(startsAt) : "",
                  endsAt: endsAt ? fromDateTimeInput(endsAt) : undefined,
                  place: text(data, "place"),
                  notes: text(data, "notes"),
                }),
              );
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
            <Field label="開始">
              <Input name="startsAt" type="datetime-local" required />
            </Field>
            <Field label="終了（任意）">
              <Input name="endsAt" type="datetime-local" />
            </Field>
          </div>
          <Field label="場所">
            <Input name="place" />
          </Field>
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
