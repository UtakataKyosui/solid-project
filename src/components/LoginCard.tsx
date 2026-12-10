import { useMutation, useQueryClient } from "@tanstack/solid-query";

import { authClient, resetSessionQueries, unwrap } from "../lib/auth-client";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

// The sign-in screen. Accounts are passkey-only (see /auth.ts): a returning
// user picks a passkey (discoverable, so no username); a new one chooses a
// display name and creates a passkey, which also creates the account. The
// browser prompts for the authenticator on each action.
export function LoginCard(props: { onSignedIn: () => void }) {
  const queryClient = useQueryClient();

  const signIn = useMutation(() => ({
    mutationFn: async () => {
      unwrap(await authClient.signIn.passkey());
      await resetSessionQueries(queryClient);
    },
    onSuccess: () => props.onSignedIn(),
  }));

  const signUp = useMutation(() => ({
    mutationFn: async (name: string) => {
      // `context` carries the name to the server's `resolveUser` (auth.ts);
      // `createSession` signs the new account in once the passkey verifies.
      unwrap(await authClient.passkey.addPasskey({ context: name, name, createSession: true }));
      await resetSessionQueries(queryClient);
    },
    onSuccess: () => props.onSignedIn(),
  }));

  return (
    <div class="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>サインイン</CardTitle>
          <CardDescription>登録済みのパスキーでサインインします</CardDescription>
        </CardHeader>
        <CardContent class="flex flex-col gap-2">
          <Button disabled={signIn.isPending || signUp.isPending} onClick={() => signIn.mutate()}>
            パスキーでサインイン
          </Button>
          {signIn.error && (
            <p role="alert" class="text-sm text-destructive">
              {signIn.error.message}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>アカウントを作成</CardTitle>
          <CardDescription>表示名を決めて、この端末のパスキーを登録します</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            class="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = new FormData(event.currentTarget).get("name");
              void signUp.mutate(typeof name === "string" ? name.trim() : "");
            }}
          >
            <Label for="passkey-name">表示名</Label>
            <Input
              id="passkey-name"
              name="name"
              placeholder="表示名"
              required
              maxlength={50}
              autocomplete="nickname"
            />
            <Button type="submit" variant="outline" disabled={signUp.isPending || signIn.isPending}>
              パスキーを作成して登録
            </Button>
            {signUp.error && (
              <p role="alert" class="text-sm text-destructive">
                {signUp.error.message}
              </p>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
