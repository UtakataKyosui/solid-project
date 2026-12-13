import { useMutation, useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show } from "solid-js";

import { Boundary } from "../components/Boundary";
import { RequireUser } from "../components/RequireUser";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { formatDateTime } from "../lib/format";
import { prefetch, suggestionsQuery } from "../lib/queries";
import { accept, dismiss, type Suggestion, type SuggestionKind } from "../lib/suggestions";

export const Route = createFileRoute("/suggestions")({
  loader: ({ context }) => {
    prefetch(context.queryClient, suggestionsQuery({ status: "pending" }));
    prefetch(context.queryClient, suggestionsQuery({ limit: 20 }));
  },
  head: () => ({ meta: [{ title: "提案 - Solid App" }] }),
  component: SuggestionsPage,
});

function SuggestionsPage() {
  return (
    <main class="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">提案</h1>
      <RequireUser>
        <Boundary>
          <Inbox />
        </Boundary>
        <Boundary>
          <History />
        </Boundary>
      </RequireUser>
    </main>
  );
}

const KIND_LABELS: Record<SuggestionKind, string> = {
  add_item: "物の追加",
  restock: "在庫の補充",
  discard: "手放す",
  add_outfit: "コーデの追加",
  add_routine: "定期タスクの追加",
};

const field = (payload: unknown, key: string): unknown =>
  payload && typeof payload === "object" ? (payload as Record<string, unknown>)[key] : undefined;

/** One line saying what accepting would do. */
function describe(s: Suggestion): string {
  const target = s.targetName ?? "（見つからない物）";
  switch (s.kind) {
    case "add_item":
      return `「${String(field(s.payload, "name"))}」を登録する`;
    case "restock":
      return `「${target}」の数量を ${String(field(s.payload, "quantity"))} にする`;
    case "discard":
      return `「${target}」を手放したものにする`;
    case "add_outfit":
      return `コーデ「${String(field(s.payload, "name"))}」を作る`;
    case "add_routine":
      return `定期タスク「${String(field(s.payload, "title"))}」を作る`;
  }
}

const STATUS_LABELS = { pending: "保留", accepted: "反映済み", dismissed: "却下" } as const;

function Inbox() {
  const pending = useQuery(() => suggestionsQuery({ status: "pending" }));
  const acceptOne = useMutation(() => ({ mutationFn: (id: string) => accept(id) }));
  const dismissOne = useMutation(() => ({ mutationFn: (id: string) => dismiss(id) }));
  const busy = () => acceptOne.isPending || dismissOne.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>受け箱</CardTitle>
        <CardDescription>
          Agent からの提案です。「反映」を押すまで、物やコーデ、定期タスクは変わりません
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3">
        <Show when={acceptOne.error ?? dismissOne.error}>
          {(error) => (
            <p role="alert" class="text-sm text-destructive">
              {error().message}
            </p>
          )}
        </Show>
        <Show
          when={pending.data.length > 0}
          fallback={<p class="text-sm text-muted-foreground">保留中の提案はありません。</p>}
        >
          <ul class="divide-y">
            <For each={pending.data}>
              {(suggestion: Suggestion) => (
                <li class="flex flex-col gap-2 py-3">
                  <div class="flex items-center gap-2">
                    <Badge variant="outline">{KIND_LABELS[suggestion.kind]}</Badge>
                    <span class="font-medium">{describe(suggestion)}</span>
                  </div>
                  <p class="text-sm">{suggestion.reason}</p>
                  <p class="text-xs text-muted-foreground">
                    {suggestion.sourceName ?? suggestion.source} ・{" "}
                    {formatDateTime(suggestion.createdAt)}
                  </p>
                  <div class="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busy()}
                      onClick={() => acceptOne.mutate(suggestion.id).catch(() => {})}
                    >
                      反映
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy()}
                      onClick={() => dismissOne.mutate(suggestion.id).catch(() => {})}
                    >
                      却下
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

function History() {
  const recent = useQuery(() => suggestionsQuery({ limit: 20 }));
  const resolved = () => recent.data.filter((s) => s.status !== "pending");

  return (
    <Show when={resolved().length > 0}>
      <Card>
        <CardHeader>
          <CardTitle>最近の提案</CardTitle>
        </CardHeader>
        <CardContent>
          <ul class="divide-y">
            <For each={resolved()}>
              {(suggestion: Suggestion) => (
                <li class="flex items-center justify-between gap-3 py-2 text-sm">
                  <span class="min-w-0 truncate">{describe(suggestion)}</span>
                  <Badge variant={suggestion.status === "accepted" ? "default" : "outline"}>
                    {STATUS_LABELS[suggestion.status]}
                  </Badge>
                </li>
              )}
            </For>
          </ul>
        </CardContent>
      </Card>
    </Show>
  );
}
