import { isServer } from "@solidjs/web";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { For, Loading, Show } from "solid-js";

import { authClient, resetSessionQueries, unwrap } from "../lib/auth-client";
import { currentUserQuery } from "../lib/queries";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

// Account management for the signed-in user: sign out, and add or remove
// passkeys. Signing in lives on /login (LoginCard); the account page gates
// this behind RequireUser.
export function PasskeyCard() {
  const queryClient = useQueryClient();
  const me = useQuery(currentUserQuery);

  const signOut = useMutation(() => ({
    mutationFn: async () => {
      unwrap(await authClient.signOut());
      await resetSessionQueries(queryClient);
    },
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>アカウント</CardTitle>
        <CardDescription>サインイン中のアカウントとパスキーを管理します</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <Show when={me.data}>
          {(user) => (
            <>
              <div class="flex items-center justify-between gap-3">
                <span>
                  <strong>{user().name}</strong> としてサインイン中
                </span>
                <Button
                  variant="outline"
                  disabled={signOut.isPending}
                  onClick={() => signOut.mutate()}
                >
                  サインアウト
                </Button>
              </div>
              {signOut.error && (
                <p role="alert" class="text-sm text-destructive">
                  {signOut.error.message}
                </p>
              )}
              <Passkeys name={user().name} />
            </>
          )}
        </Show>
      </CardContent>
    </Card>
  );
}

// The signed-in user's passkeys: add another device, remove one.
function Passkeys(props: { name: string }) {
  const queryClient = useQueryClient();
  const passkeys = useQuery(() => ({
    queryKey: ["passkeys"],
    // Browser-only: the auth client calls /api/auth over fetch and carries no
    // cookie during SSR, so the list is fetched after hydration.
    enabled: !isServer,
    queryFn: async () => unwrap(await authClient.passkey.listUserPasskeys()),
  }));

  const add = useMutation(() => ({
    mutationFn: async () => {
      unwrap(await authClient.passkey.addPasskey({ name: props.name }));
      await queryClient.invalidateQueries({ queryKey: ["passkeys"] });
    },
  }));

  const remove = useMutation(() => ({
    mutationFn: async (id: string) => {
      unwrap(await authClient.passkey.deletePasskey({ id }));
      await queryClient.invalidateQueries({ queryKey: ["passkeys"] });
    },
  }));

  return (
    <div class="flex flex-col gap-2 border-t pt-4">
      <h3 class="text-sm font-medium">パスキー</h3>
      <Loading fallback={<p class="text-sm text-muted-foreground">読み込み中…</p>}>
        <ul class="flex flex-col gap-1">
          <For each={passkeys.data}>
            {(passkey) => (
              <li class="flex items-center justify-between gap-2 text-sm">
                <span class="flex items-center gap-2">
                  {passkey.name || "パスキー"}
                  <Show when={passkey.deviceType === "multiDevice"}>
                    <Badge variant="secondary">同期</Badge>
                  </Show>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending || (passkeys.data?.length ?? 0) <= 1}
                  onClick={() => remove.mutate(passkey.id)}
                >
                  削除
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Loading>
      <Button variant="outline" disabled={add.isPending} onClick={() => add.mutate()}>
        パスキーを追加
      </Button>
      {(add.error || remove.error) && (
        <p role="alert" class="text-sm text-destructive">
          {(add.error ?? remove.error)?.message}
        </p>
      )}
    </div>
  );
}
