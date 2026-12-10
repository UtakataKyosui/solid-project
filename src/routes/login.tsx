import { useQuery } from "@tanstack/solid-query";
import { createFileRoute, useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";

import { LoginCard } from "../components/LoginCard";
import { Button } from "../components/ui/button";
import { currentUserQuery } from "../lib/queries";
import { safeRedirect } from "../lib/redirect";

// The sign-in screen. `?redirect=` is where to go afterwards (set by the
// gate on the data pages); it is validated to a same-origin path.
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === "string" ? { redirect: safeRedirect(search.redirect) } : {},
  head: () => ({ meta: [{ title: "サインイン - Solid App" }] }),
  component: Login,
});

function Login() {
  const router = useRouter();
  const search = Route.useSearch();
  const me = useQuery(currentUserQuery);

  const goBack = () => router.history.push(safeRedirect(search().redirect));

  return (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">サインイン</h1>
      <Show when={me.data} fallback={<LoginCard onSignedIn={goBack} />}>
        {(user) => (
          <div class="flex flex-col gap-3 rounded-lg border p-4 text-sm">
            <p>
              <strong>{user().name}</strong> としてサインイン済みです。
            </p>
            <Button onClick={goBack}>続ける</Button>
          </div>
        )}
      </Show>
    </main>
  );
}
