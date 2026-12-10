import { useMutation, useQuery } from "@tanstack/solid-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/solid-router";
import { For, Show, isPending } from "solid-js";

import { Boundary } from "../components/Boundary";
import { Field } from "../components/Field";
import { RequireUser } from "../components/RequireUser";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { formatDateTime, fromDateTimeInput, toDateTimeInput } from "../lib/format";
import { text, textOrNull } from "../lib/forms";
import { eventQuery, itemsQuery, outfitsQuery, prefetch } from "../lib/queries";
import { editEvent, markPacked, planOutfits, planPacking, removeEvent } from "../lib/schedule";

export const Route = createFileRoute("/events/$id")({
  loader: ({ context, params }) => {
    prefetch(context.queryClient, eventQuery(params.id));
    prefetch(context.queryClient, outfitsQuery());
    prefetch(context.queryClient, itemsQuery());
  },
  head: () => ({ meta: [{ title: "予定 - Solid App" }] }),
  component: EventPage,
});

function EventPage() {
  return (
    <main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <Link to="/events" class="text-sm underline-offset-4 hover:underline">
        ← 予定の一覧
      </Link>
      <RequireUser>
        <Boundary>
          <EventDetail />
        </Boundary>
      </RequireUser>
    </main>
  );
}

function ErrorLine(props: { error: Error | null | undefined }) {
  return (
    <Show when={props.error}>
      {(error) => (
        <p role="alert" class="text-sm text-destructive">
          {error().message}
        </p>
      )}
    </Show>
  );
}

function EventDetail() {
  const params = Route.useParams();
  const navigate = useNavigate();
  const event = useQuery(() => eventQuery(params().id));
  const outfits = useQuery(outfitsQuery);
  const items = useQuery(() => itemsQuery());

  const edit = useMutation(() => ({
    mutationFn: (input: Parameters<typeof editEvent>[0]) => editEvent(input),
  }));
  const remove = useMutation(() => ({ mutationFn: (id: string) => removeEvent(id) }));
  const outfitPlan = useMutation(() => ({
    mutationFn: (input: Parameters<typeof planOutfits>[0]) => planOutfits(input),
  }));
  const packing = useMutation(() => ({
    mutationFn: (input: Parameters<typeof planPacking>[0]) => planPacking(input),
  }));
  const packed = useMutation(() => ({
    mutationFn: (input: Parameters<typeof markPacked>[0]) => markPacked(input),
  }));

  const itemName = (id: string) => items.data.find((item) => item.id === id)?.name ?? "（不明）";

  return (
    <section class="flex flex-col gap-4" style={{ opacity: isPending(() => event.data) ? 0.5 : 1 }}>
      <header>
        <h1 class="text-2xl font-semibold">{event.data.title}</h1>
        <p class="text-sm text-muted-foreground">
          {formatDateTime(event.data.startsAt, event.data.allDay)}
          {event.data.place ? ` ・ ${event.data.place}` : ""}
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>着ていくコーディネート</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            class="flex flex-col gap-3"
            onSubmit={async (submit) => {
              submit.preventDefault();
              try {
                await outfitPlan.mutate({
                  eventId: params().id,
                  outfitIds: new FormData(submit.currentTarget).getAll("outfitId").map(String),
                });
              } catch {
                // Shown through `outfitPlan.error`.
              }
            }}
          >
            <For
              each={outfits.data}
              fallback={<p class="text-sm text-muted-foreground">コーディネートがありません。</p>}
            >
              {(outfit) => (
                <label class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="outfitId"
                    value={outfit.id}
                    checked={event.data.outfitIds.includes(outfit.id)}
                  />
                  {outfit.name}
                </label>
              )}
            </For>
            <ErrorLine error={outfitPlan.error} />
            <Button type="submit" variant="outline" disabled={outfitPlan.isPending}>
              保存
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>持ち物リスト</CardTitle>
          <CardDescription>準備ができたらチェックします</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-4">
          <ul class="flex flex-col gap-1">
            <For
              each={event.data.packing}
              fallback={<li class="text-sm text-muted-foreground">まだ登録されていません。</li>}
            >
              {(entry) => (
                <li>
                  <label class="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={entry.packed}
                      disabled={packed.isPending}
                      onChange={(change) =>
                        packed.mutate({
                          eventId: params().id,
                          itemId: entry.itemId,
                          packed: change.currentTarget.checked,
                        })
                      }
                    />
                    {itemName(entry.itemId)}
                  </label>
                </li>
              )}
            </For>
          </ul>
          <form
            class="flex flex-col gap-2 border-t pt-3"
            onSubmit={async (submit) => {
              submit.preventDefault();
              try {
                await packing.mutate({
                  eventId: params().id,
                  itemIds: new FormData(submit.currentTarget).getAll("itemId").map(String),
                });
              } catch {
                // Shown through `packing.error`.
              }
            }}
          >
            <p class="text-sm font-medium">リストに入れる物</p>
            <div class="grid gap-1 sm:grid-cols-2">
              <For each={items.data}>
                {(item) => (
                  <label class="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="itemId"
                      value={item.id}
                      checked={event.data.packing.some((entry) => entry.itemId === item.id)}
                    />
                    {item.name}
                  </label>
                )}
              </For>
            </div>
            <ErrorLine error={packing.error ?? packed.error} />
            <Button type="submit" variant="outline" disabled={packing.isPending}>
              リストを更新
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>編集</CardTitle>
          <CardDescription>終了と場所、メモは空欄にすると未設定に戻ります</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            class="flex flex-col gap-3"
            onSubmit={async (submit) => {
              submit.preventDefault();
              const data = new FormData(submit.currentTarget);
              const startsAt = text(data, "startsAt");
              const endsAt = text(data, "endsAt");
              try {
                await edit.mutate({
                  id: params().id,
                  patch: {
                    title: text(data, "title") ?? "",
                    ...(startsAt ? { startsAt: fromDateTimeInput(startsAt) } : {}),
                    endsAt: endsAt ? fromDateTimeInput(endsAt) : null,
                    place: textOrNull(data, "place"),
                    notes: textOrNull(data, "notes"),
                  },
                });
              } catch {
                // Shown through `edit.error`.
              }
            }}
          >
            <Field label="タイトル">
              <Input name="title" required defaultValue={event.data.title} />
            </Field>
            <div class="grid grid-cols-2 gap-3">
              <Field label="開始">
                <Input
                  name="startsAt"
                  type="datetime-local"
                  required
                  defaultValue={toDateTimeInput(event.data.startsAt)}
                />
              </Field>
              <Field label="終了">
                <Input
                  name="endsAt"
                  type="datetime-local"
                  defaultValue={event.data.endsAt ? toDateTimeInput(event.data.endsAt) : ""}
                />
              </Field>
            </div>
            <Field label="場所">
              <Input name="place" defaultValue={event.data.place ?? ""} />
            </Field>
            <Field label="メモ">
              <Input name="notes" defaultValue={event.data.notes ?? ""} />
            </Field>
            <ErrorLine error={edit.error ?? remove.error} />
            <div class="flex gap-2">
              <Button type="submit" disabled={edit.isPending}>
                保存
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={remove.isPending}
                onClick={async () => {
                  try {
                    await remove.mutate(params().id);
                    await navigate({ to: "/events" });
                  } catch {
                    // Shown through `remove.error`.
                  }
                }}
              >
                削除
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
