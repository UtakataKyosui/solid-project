import { useMutation, useQuery } from "@tanstack/solid-query";
import { Link, createFileRoute } from "@tanstack/solid-router";
import { Show, isPending } from "solid-js";

import { Boundary } from "../components/Boundary";
import { ClothingFields, ItemFields } from "../components/ItemFields";
import { RequireUser } from "../components/RequireUser";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { dayOf, today } from "../lib/format";
import { discardItemById, editItem } from "../lib/inventory";
import { readItem } from "../lib/item-form";
import { STATUS_LABELS, pathLabel } from "../lib/labels";
import {
  categoriesQuery,
  itemQuery,
  locationsQuery,
  prefetch,
  wearStatsQuery,
} from "../lib/queries";
import { wearItem } from "../lib/wardrobe";

export const Route = createFileRoute("/items/$id")({
  loader: ({ context, params }) => {
    prefetch(context.queryClient, itemQuery(params.id));
    prefetch(context.queryClient, locationsQuery());
    prefetch(context.queryClient, categoriesQuery());
    prefetch(context.queryClient, wearStatsQuery());
  },
  head: () => ({ meta: [{ title: "持ち物 - Solid App" }] }),
  component: ItemPage,
});

function ItemPage() {
  return (
    <main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <Link to="/items" class="text-sm underline-offset-4 hover:underline">
        ← 持ち物の一覧
      </Link>
      <RequireUser>
        <Boundary>
          <ItemDetail />
        </Boundary>
      </RequireUser>
    </main>
  );
}

function ItemDetail() {
  const params = Route.useParams();
  const item = useQuery(() => itemQuery(params().id));
  const locations = useQuery(locationsQuery);
  const categories = useQuery(categoriesQuery);
  const stats = useQuery(wearStatsQuery);

  const edit = useMutation(() => ({
    mutationFn: (input: Parameters<typeof editItem>[0]) => editItem(input),
  }));
  const discard = useMutation(() => ({ mutationFn: (id: string) => discardItemById(id) }));
  const wear = useMutation(() => ({
    mutationFn: (input: Parameters<typeof wearItem>[0]) => wearItem(input),
  }));

  return (
    <section class="flex flex-col gap-4" style={{ opacity: isPending(() => item.data) ? 0.5 : 1 }}>
      <header class="flex items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold">{item.data.name}</h1>
          <p class="text-sm text-muted-foreground">
            {[
              pathLabel(locations.data, item.data.locationId),
              pathLabel(categories.data, item.data.categoryId),
            ]
              .filter(Boolean)
              .join(" ・ ") || "場所・カテゴリ未設定"}
          </p>
        </div>
        <Badge variant={item.data.status === "discarded" ? "secondary" : "default"}>
          {STATUS_LABELS[item.data.status]}
        </Badge>
      </header>

      <Show when={item.data.clothing}>
        <Card size="sm">
          <CardContent class="flex items-center justify-between gap-3">
            <p class="text-sm">
              <Show
                when={stats.data.find((stat) => stat.itemId === params().id)}
                fallback="まだ着ていません"
              >
                {(stat) => (
                  <>
                    着用 <strong>{stat().wearCount}回</strong>
                    <Show when={stat().lastWornOn}>
                      {(day) => <> ・ 最後は {dayOf(`${day()}T00:00:00+09:00`)}</>}
                    </Show>
                  </>
                )}
              </Show>
            </p>
            <Button
              variant="outline"
              disabled={wear.isPending}
              onClick={() => wear.mutate({ itemId: params().id, wornOn: today() })}
            >
              今日着た
            </Button>
          </CardContent>
        </Card>
      </Show>

      <Card>
        <CardHeader>
          <CardTitle>編集</CardTitle>
          <CardDescription>空欄にして保存すると、その項目は未設定に戻ります</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            class="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              edit.mutate({
                id: params().id,
                patch: readItem(new FormData(event.currentTarget), "edit"),
              });
            }}
          >
            <ItemFields
              item={item.data}
              locations={locations.data}
              categories={categories.data}
              withStatus
            />
            <Show when={item.data.clothing}>
              {(clothing) => (
                <>
                  <input type="hidden" name="hasClothing" value="1" />
                  <ClothingFields clothing={clothing()} />
                </>
              )}
            </Show>
            <Show when={edit.error}>
              {(error) => (
                <p role="alert" class="text-sm text-destructive">
                  {error().message}
                </p>
              )}
            </Show>
            <div class="flex gap-2">
              <Button type="submit" disabled={edit.isPending}>
                保存
              </Button>
              <Show when={item.data.status !== "discarded"}>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={discard.isPending}
                  onClick={() => discard.mutate(params().id)}
                >
                  処分する
                </Button>
              </Show>
            </div>
            <Show when={discard.error ?? wear.error}>
              {(error) => (
                <p role="alert" class="text-sm text-destructive">
                  {error().message}
                </p>
              )}
            </Show>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
