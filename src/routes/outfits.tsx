import { useMutation, useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show } from "solid-js";

import { Boundary } from "../components/Boundary";
import { Field } from "../components/Field";
import { RequireUser } from "../components/RequireUser";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { today } from "../lib/format";
import { compact, text } from "../lib/forms";
import { clothesQuery, outfitsQuery, prefetch } from "../lib/queries";
import { addOutfit, removeOutfit, wearOutfit } from "../lib/wardrobe";

export const Route = createFileRoute("/outfits")({
  loader: ({ context }) => {
    prefetch(context.queryClient, outfitsQuery());
    prefetch(context.queryClient, clothesQuery());
  },
  head: () => ({ meta: [{ title: "コーディネート - Solid App" }] }),
  component: OutfitsPage,
});

function OutfitsPage() {
  return (
    <main class="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">コーディネート</h1>
      <RequireUser>
        <Boundary>
          <OutfitList />
        </Boundary>
        <Boundary>
          <AddOutfit />
        </Boundary>
      </RequireUser>
    </main>
  );
}

function OutfitList() {
  const outfits = useQuery(outfitsQuery);
  const clothes = useQuery(clothesQuery);
  const wear = useMutation(() => ({
    mutationFn: (input: Parameters<typeof wearOutfit>[0]) => wearOutfit(input),
  }));
  const remove = useMutation(() => ({ mutationFn: (id: string) => removeOutfit(id) }));

  const names = (itemIds: string[]) =>
    itemIds.map((id) => clothes.data.find((item) => item.id === id)?.name ?? "（処分済み）");

  return (
    <Card>
      <CardHeader>
        <CardTitle>一覧</CardTitle>
        <CardDescription>
          「今日着る」で、含まれる服すべての着用を今日の日付で記録します
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3">
        <Show
          when={outfits.data.length > 0}
          fallback={<p class="text-sm text-muted-foreground">まだコーディネートがありません。</p>}
        >
          <ul class="divide-y">
            <For each={outfits.data}>
              {(outfit) => (
                <li class="flex items-center justify-between gap-3 py-2">
                  <div class="min-w-0">
                    <p class="font-medium">{outfit.name}</p>
                    <p class="truncate text-xs text-muted-foreground">
                      {names(outfit.itemIds).join("、") || "服が登録されていません"}
                    </p>
                  </div>
                  <div class="flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      disabled={wear.isPending}
                      onClick={() => wear.mutate({ outfitId: outfit.id, wornOn: today() })}
                    >
                      今日着る
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(outfit.id)}
                    >
                      削除
                    </Button>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={wear.error ?? remove.error}>
          {(error) => (
            <p role="alert" class="text-sm text-destructive">
              {error().message}
            </p>
          )}
        </Show>
      </CardContent>
    </Card>
  );
}

function AddOutfit() {
  const clothes = useQuery(clothesQuery);
  const add = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addOutfit>[0]) => addOutfit(input),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>コーディネートを作る</CardTitle>
        <CardDescription>登録済みの服から組み合わせを選びます</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            try {
              await add.mutate(
                compact({
                  name: text(data, "name") ?? "",
                  notes: text(data, "notes"),
                  itemIds: data.getAll("itemId").map(String),
                }),
              );
              form.reset();
            } catch {
              // Shown through `add.error`; the form keeps what was typed.
            }
          }}
        >
          <Field label="名前">
            <Input name="name" required />
          </Field>
          <Field label="メモ">
            <Input name="notes" />
          </Field>
          <fieldset class="grid gap-1.5 text-sm">
            <legend class="font-medium">服</legend>
            <For
              each={clothes.data}
              fallback={
                <p class="text-muted-foreground">
                  服がまだありません。持ち物の追加で「服として登録する」を選んでください。
                </p>
              }
            >
              {(item) => (
                <label class="flex items-center gap-2">
                  <input type="checkbox" name="itemId" value={item.id} />
                  {item.name}
                </label>
              )}
            </For>
          </fieldset>
          <Show when={add.error}>
            {(error) => (
              <p role="alert" class="text-sm text-destructive">
                {error().message}
              </p>
            )}
          </Show>
          <Button type="submit" disabled={add.isPending}>
            作成
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
