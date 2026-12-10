import { useMutation, useQuery } from "@tanstack/solid-query";
import { Link, createFileRoute } from "@tanstack/solid-router";
import { For, Show, createSignal } from "solid-js";

import { Boundary } from "../components/Boundary";
import { Field } from "../components/Field";
import { ClothingFields, ItemFields } from "../components/ItemFields";
import { RequireUser } from "../components/RequireUser";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { compact, text } from "../lib/forms";
import { addCategory, addItem, addLocation } from "../lib/inventory";
import type { ItemFilter } from "../lib/inventory";
import { readItem } from "../lib/item-form";
import { STATUS_LABELS, pathLabel } from "../lib/labels";
import {
  categoriesQuery,
  itemsQuery,
  locationsQuery,
  prefetch,
  wearStatsQuery,
} from "../lib/queries";

// The loader is a prefetch hint (see src/routes/index.tsx): signed out, these
// fail quietly and the page asks for a sign-in instead.
export const Route = createFileRoute("/items/")({
  loader: ({ context }) => {
    prefetch(context.queryClient, itemsQuery());
    prefetch(context.queryClient, locationsQuery());
    prefetch(context.queryClient, categoriesQuery());
    prefetch(context.queryClient, wearStatsQuery());
  },
  head: () => ({ meta: [{ title: "持ち物 - Solid App" }] }),
  component: ItemsPage,
});

function ItemsPage() {
  return (
    <main class="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">持ち物</h1>
      <RequireUser>
        <Boundary>
          <ItemList />
        </Boundary>
        <Boundary>
          <AddItem />
        </Boundary>
        <Boundary>
          <Places />
        </Boundary>
      </RequireUser>
    </main>
  );
}

function ItemList() {
  const [locationId, setLocationId] = createSignal("");
  const [categoryId, setCategoryId] = createSignal("");
  const [discarded, setDiscarded] = createSignal(false);

  const filter = (): ItemFilter =>
    compact({
      locationId: locationId() || undefined,
      categoryId: categoryId() || undefined,
      status: discarded() ? ("discarded" as const) : undefined,
    });
  const items = useQuery(() => itemsQuery(filter()));
  const locations = useQuery(locationsQuery);
  const categories = useQuery(categoriesQuery);
  const stats = useQuery(wearStatsQuery);

  return (
    <Card>
      <CardHeader>
        <CardTitle>一覧</CardTitle>
        <CardDescription>
          <Show when={discarded()} fallback="処分済みを除いて表示しています">
            処分済みの物だけを表示しています
          </Show>
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <div class="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
          <Field label="置き場所">
            <Select onChange={(event) => setLocationId(event.currentTarget.value)}>
              <option value="">すべて</option>
              <For each={locations.data}>
                {(location) => (
                  <option value={location.id}>{pathLabel(locations.data, location.id)}</option>
                )}
              </For>
            </Select>
          </Field>
          <Field label="カテゴリ">
            <Select onChange={(event) => setCategoryId(event.currentTarget.value)}>
              <option value="">すべて</option>
              <For each={categories.data}>
                {(category) => (
                  <option value={category.id}>{pathLabel(categories.data, category.id)}</option>
                )}
              </For>
            </Select>
          </Field>
          <label class="flex h-8 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={discarded()}
              onChange={(event) => setDiscarded(event.currentTarget.checked)}
            />
            処分済み
          </label>
        </div>

        <Show
          when={items.data.length > 0}
          fallback={<p class="text-sm text-muted-foreground">該当する物はありません。</p>}
        >
          <ul class="divide-y">
            <For each={items.data}>
              {(item) => (
                <li class="flex items-center justify-between gap-3 py-2">
                  <div class="min-w-0">
                    <Link
                      to="/items/$id"
                      params={{ id: item.id }}
                      class="font-medium underline-offset-4 hover:underline"
                    >
                      {item.name}
                    </Link>
                    <p class="truncate text-xs text-muted-foreground">
                      {[
                        pathLabel(locations.data, item.locationId),
                        pathLabel(categories.data, item.categoryId),
                      ]
                        .filter(Boolean)
                        .join(" ・ ") || "場所・カテゴリ未設定"}
                    </p>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <Show when={stats.data.find((stat) => stat.itemId === item.id)}>
                      {(stat) => <Badge variant="outline">着用 {stat().wearCount}回</Badge>}
                    </Show>
                    <Show when={item.quantity !== 1}>
                      <Badge variant="outline">×{item.quantity}</Badge>
                    </Show>
                    <Show when={item.status !== "in_use"}>
                      <Badge variant="secondary">{STATUS_LABELS[item.status]}</Badge>
                    </Show>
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

function AddItem() {
  const locations = useQuery(locationsQuery);
  const categories = useQuery(categoriesQuery);
  const [isClothing, setIsClothing] = createSignal(false);
  const add = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addItem>[0]) => addItem(input),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>物を追加</CardTitle>
        <CardDescription>服の場合は、チェックすると季節やサイズも登録できます</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            try {
              await add.mutate(readItem(new FormData(form), "add"));
              form.reset();
              setIsClothing(false);
            } catch {
              // Shown through `add.error`; the form keeps what was typed.
            }
          }}
        >
          <ItemFields locations={locations.data} categories={categories.data} />
          <label class="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              name="isClothing"
              checked={isClothing()}
              onChange={(event) => setIsClothing(event.currentTarget.checked)}
            />
            服として登録する
          </label>
          <Show when={isClothing()}>
            <ClothingFields />
          </Show>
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

function Places() {
  const locations = useQuery(locationsQuery);
  const categories = useQuery(categoriesQuery);
  const newLocation = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addLocation>[0]) => addLocation(input),
  }));
  const newCategory = useMutation(() => ({
    mutationFn: (input: Parameters<typeof addCategory>[0]) => addCategory(input),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>置き場所とカテゴリ</CardTitle>
        <CardDescription>親を選ぶと、部屋 › 収納 › 箱のように入れ子にできます</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-6 sm:grid-cols-2">
        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            try {
              await newLocation.mutate(
                compact({ name: text(data, "name") ?? "", parentId: text(data, "parentId") }),
              );
              form.reset();
            } catch {
              // Shown through `newLocation.error`.
            }
          }}
        >
          <h3 class="font-medium">置き場所</h3>
          <ul class="text-sm text-muted-foreground">
            <For each={locations.data} fallback={<li>まだありません</li>}>
              {(location) => <li>{pathLabel(locations.data, location.id)}</li>}
            </For>
          </ul>
          <Field label="名前">
            <Input name="name" required />
          </Field>
          <Field label="親">
            <Select name="parentId">
              <option value="">なし</option>
              <For each={locations.data}>
                {(location) => (
                  <option value={location.id}>{pathLabel(locations.data, location.id)}</option>
                )}
              </For>
            </Select>
          </Field>
          <Show when={newLocation.error}>
            {(error) => (
              <p role="alert" class="text-sm text-destructive">
                {error().message}
              </p>
            )}
          </Show>
          <Button type="submit" variant="outline" disabled={newLocation.isPending}>
            置き場所を追加
          </Button>
        </form>

        <form
          class="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            try {
              await newCategory.mutate(
                compact({
                  name: text(data, "name") ?? "",
                  kind:
                    text(data, "kind") === "clothing" ? ("clothing" as const) : ("item" as const),
                  parentId: text(data, "parentId"),
                }),
              );
              form.reset();
            } catch {
              // Shown through `newCategory.error`.
            }
          }}
        >
          <h3 class="font-medium">カテゴリ</h3>
          <ul class="text-sm text-muted-foreground">
            <For each={categories.data} fallback={<li>まだありません</li>}>
              {(category) => (
                <li>
                  {pathLabel(categories.data, category.id)}
                  {category.kind === "clothing" ? "（服）" : ""}
                </li>
              )}
            </For>
          </ul>
          <Field label="名前">
            <Input name="name" required />
          </Field>
          <div class="grid grid-cols-2 gap-3">
            <Field label="種類">
              <Select name="kind">
                <option value="item">物</option>
                <option value="clothing">服</option>
              </Select>
            </Field>
            <Field label="親">
              <Select name="parentId">
                <option value="">なし</option>
                <For each={categories.data}>
                  {(category) => (
                    <option value={category.id}>{pathLabel(categories.data, category.id)}</option>
                  )}
                </For>
              </Select>
            </Field>
          </div>
          <Show when={newCategory.error}>
            {(error) => (
              <p role="alert" class="text-sm text-destructive">
                {error().message}
              </p>
            )}
          </Show>
          <Button type="submit" variant="outline" disabled={newCategory.isPending}>
            カテゴリを追加
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
