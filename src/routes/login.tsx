import { useQuery } from "@tanstack/solid-query";
import { createFileRoute, useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";

import { LoginCard } from "../components/LoginCard";
import { Button } from "../components/ui/button";
import { unpackOAuthQuery } from "../lib/oauth-query";
import { currentUserQuery } from "../lib/queries";
import { safeRedirect } from "../lib/redirect";

// The sign-in screen. `?redirect=` is where to go afterwards (set by the
// gate on the data pages); it is validated to a same-origin path.
//
// `?oauth=` is set when an MCP client (an agent) sent the user here to sign
// in before approving it (see src/lib/oauth-query.ts). Signing in then
// answers with the consent page, and the browser goes there instead.
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string; oauth?: string } => ({
    ...(typeof search.redirect === "string" ? { redirect: safeRedirect(search.redirect) } : {}),
    ...(unpackOAuthQuery(search.oauth) ? { oauth: search.oauth as string } : {}),
  }),
  head: () => ({ meta: [{ title: "サインイン - Solid App" }] }),
  component: Login,
});

function Login() {
  const router = useRouter();
  const search = Route.useSearch();
  const me = useQuery(currentUserQuery);

  const goBack = () => router.history.push(safeRedirect(search().redirect));
  // In an MCP authorization the server already sent the browser on.
  const afterSignIn = () => {
    if (!search().oauth) goBack();
  };

  return (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">サインイン</h1>
      <Show when={search().oauth}>
        <p class="text-sm text-muted-foreground">
          外部のアプリ（AIエージェント）がこのアプリへの接続を求めています。サインインすると、許可するかどうかを確認する画面に進みます。
        </p>
      </Show>
      {/* An authorization that asks to sign in again (`prompt=login`) can
          arrive with a session, so it always gets the sign-in card. */}
      <Show when={!search().oauth && me.data} fallback={<LoginCard onSignedIn={afterSignIn} />}>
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
