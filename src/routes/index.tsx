import { useMutation, useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";
import { For, Show } from "solid-js";

import Counter from "../components/Counter";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Label } from "../components/ui/label";
import NativeInfo from "../components/NativeInfo";
import { currentUserQuery, prefetch, usersQuery } from "../lib/queries";
import { login, logout } from "../lib/users";

// The loader as a prefetch hint: it *starts* these queries as navigation
// begins (and on link hover, via the router's intent preloading) without
// blocking on them — components pick the data up at the read point. It
// doubles as the page's single-flight manifest: after a mutation, the
// server reruns it to put the refreshed data on the action response itself.
// (`prefetch` is hydration-boot aware — see src/lib/queries.ts.)
export const Route = createFileRoute("/")({
  loader: ({ context }) => {
    prefetch(context.queryClient, usersQuery());
  },
  head: () => ({ meta: [{ title: "Home - Solid App" }] }),
  component: Home,
});

function Home() {
  // Query reads over server functions: on the server these suspend the
  // surrounding boundary until the data lands; on the client they are cache
  // hits (hydrated, prefetched, or refreshed by a mutation's single flight).
  const me = useQuery(currentUserQuery);
  const users = useQuery(usersQuery);

  // Mutations are Solid server functions wrapped in TanStack's useMutation
  // — no onSuccess invalidation, because the single-flight response already
  // refreshed the cache by the time `mutate` settles (see src/App.tsx). The
  // arrows matter: mutationFn is called with (variables, context), and a
  // server function forwards every argument into the RPC.
  const loginAction = useMutation(() => ({
    mutationFn: (id: string) => login(id),
  }));
  const logoutAction = useMutation(() => ({ mutationFn: () => logout() }));

  return (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <header class="flex items-center justify-between">
        <h1 class="text-2xl font-semibold">Hello Solid!</h1>
        <Badge variant={me.data ? "default" : "secondary"}>{me.data ? "Signed in" : "Guest"}</Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Counter</CardTitle>
          <CardDescription>Solid の Signal によるカウンター</CardDescription>
        </CardHeader>
        <CardContent>
          <Counter />
        </CardContent>
      </Card>

      <NativeInfo />

      {/* The session pillar: forms driving mutations through `mutate` — the
          RPC response carries the refreshed queries (single flight), so the
          UI below flips with no invalidation call. */}
      <Card>
        <CardHeader>
          <CardTitle>Session</CardTitle>
          <CardDescription>ユーザーを選んでサインインします</CardDescription>
        </CardHeader>
        <CardContent>
          <Show
            when={me.data}
            fallback={
              <form
                class="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const id = new FormData(event.currentTarget).get("id");
                  loginAction.mutate(String(id));
                }}
              >
                <Label for="user-id">User</Label>
                <select
                  id="user-id"
                  name="id"
                  class="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                >
                  <For each={users.data}>
                    {(user) => <option value={user.id}>{user.name}</option>}
                  </For>
                </select>
                <Button type="submit" disabled={loginAction.isPending}>
                  Sign in
                </Button>
                {loginAction.error && (
                  <p role="alert" class="text-sm text-destructive">
                    {loginAction.error.message}
                  </p>
                )}
              </form>
            }
          >
            {(user) => (
              <form
                class="flex items-center justify-between gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  logoutAction.mutate();
                }}
              >
                <span>
                  Signed in as <strong>{user().name}</strong>
                </span>
                <Button type="submit" variant="outline" disabled={logoutAction.isPending}>
                  Sign out
                </Button>
              </form>
            )}
          </Show>
        </CardContent>
      </Card>
    </main>
  );
}
