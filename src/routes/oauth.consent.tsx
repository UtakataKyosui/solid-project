import { isServer } from "@solidjs/web";
import { useMutation, useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Loading, Show } from "solid-js";

import { RequireUser } from "../components/RequireUser";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { authClient, unwrap } from "../lib/auth-client";
import { SCOPE_LABELS } from "../lib/mcp-scopes";
import { unpackOAuthQuery } from "../lib/oauth-query";

// Where a signed-in user approves or refuses an MCP client (an agent such as
// Claude) that asked to connect. The OAuth provider sends the browser here
// through /oauth/approve with the signed request in `?oauth=` (see
// src/lib/oauth-query.ts). The client's name, the scopes and the return
// address shown come from that request; the server checks its signature
// again when the user answers, so a hand-edited link gets nowhere.
export const Route = createFileRoute("/oauth/consent")({
  validateSearch: (search: Record<string, unknown>): { oauth?: string } =>
    unpackOAuthQuery(search.oauth) ? { oauth: search.oauth as string } : {},
  head: () => ({ meta: [{ title: "接続の許可 - Solid App" }] }),
  component: ConsentPage,
});

type PublicClient = { client_id: string; client_name?: string; client_uri?: string };

function ConsentPage() {
  const search = Route.useSearch();
  const request = () => {
    const query = unpackOAuthQuery(search().oauth);
    return query ? new URLSearchParams(query) : undefined;
  };

  return (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">接続の許可</h1>
      <Show
        when={request()}
        fallback={
          <p class="rounded-lg border p-4 text-sm">
            この画面は、外部のアプリがこのアプリへの接続を求めたときにだけ使います。
          </p>
        }
      >
        {(params) => (
          <RequireUser>
            <Consent params={params()} />
          </RequireUser>
        )}
      </Show>
    </main>
  );
}

function Consent(props: { params: URLSearchParams }) {
  const clientId = () => props.params.get("client_id") ?? "";
  const scopes = () => (props.params.get("scope") ?? "").split(" ").filter(Boolean);
  const returnHost = () => {
    try {
      return new URL(props.params.get("redirect_uri") ?? "").host;
    } catch {
      return "";
    }
  };

  const client = useQuery(() => ({
    queryKey: ["oauth-client", clientId()],
    // Browser-only, like the passkey list: the auth client carries no cookie
    // during SSR.
    enabled: !isServer && clientId() !== "",
    queryFn: async () =>
      unwrap(
        await authClient.$fetch<PublicClient>("/oauth2/public-client", {
          query: { client_id: clientId() },
        }),
      ),
  }));

  const answer = useMutation(() => ({
    // The auth client adds the signed request (`oauth_query`); the server
    // answers with the client's return address, carrying the code or the
    // refusal.
    mutationFn: async (accept: boolean) => {
      const result = unwrap(
        await authClient.$fetch<{ redirect: boolean; url: string }>("/oauth2/consent", {
          method: "POST",
          body: { accept },
        }),
      );
      window.location.assign(result.url);
    },
  }));

  return (
    <Card>
      <CardHeader>
        <Loading fallback={<CardTitle>読み込み中…</CardTitle>}>
          <CardTitle>
            「{client.data?.client_name ?? "名前のないアプリ"}」が接続を求めています
          </CardTitle>
        </Loading>
        <CardDescription>
          名前はアプリ自身が名乗っているものです。心当たりがなければ拒否してください。
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-3 text-sm">
        <div>
          <p class="font-medium">許可すると、このアプリは次のことができます</p>
          <ul class="mt-1 list-disc pl-5">
            <For each={scopes()} fallback={<li>登録時に申告された範囲</li>}>
              {(scope) => <li>{SCOPE_LABELS[scope] ?? scope}</li>}
            </For>
          </ul>
        </div>
        <Show when={returnHost()}>
          <p>
            許可したあとの戻り先: <strong>{returnHost()}</strong>
          </p>
        </Show>
        <p class="text-muted-foreground">
          提案はそのままでは反映されず、「提案」の受け箱であなたが反映するかどうかを決めます。
        </p>
        <div class="flex gap-2">
          <Button disabled={answer.isPending} onClick={() => answer.mutate(true)}>
            許可する
          </Button>
          <Button
            variant="outline"
            disabled={answer.isPending}
            onClick={() => answer.mutate(false)}
          >
            拒否する
          </Button>
        </div>
        <Show when={answer.error ?? client.error}>
          {(error) => (
            <p role="alert" class="text-destructive">
              {error().message}
            </p>
          )}
        </Show>
      </CardContent>
    </Card>
  );
}
