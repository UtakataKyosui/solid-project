import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useRouter, useRouterState } from "@tanstack/solid-router";
import { Show } from "solid-js";

import { authClient, resetSessionQueries, unwrap } from "../lib/auth-client";
import { currentUserQuery } from "../lib/queries";
import { Button } from "./ui/button";

// The session end of the site nav: the signed-in name (linking to the account
// page) with a sign-out button, or a link to the sign-in screen that returns
// here afterwards.
export function AuthNav() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const me = useQuery(currentUserQuery);
  const href = useRouterState({ select: (state) => state.location.href });

  const signOut = useMutation(() => ({
    mutationFn: async () => {
      unwrap(await authClient.signOut());
      await resetSessionQueries(queryClient);
    },
    onSuccess: () => router.history.push("/login"),
  }));

  return (
    <div class="ml-auto flex items-center gap-2">
      <Show
        when={me.data}
        fallback={
          <Link
            to="/login"
            search={{ redirect: href() === "/login" ? undefined : href() }}
            class="font-medium"
          >
            サインイン
          </Link>
        }
      >
        {(user) => (
          <>
            <Link to="/account">{user().name}</Link>
            <Button
              variant="outline"
              size="sm"
              disabled={signOut.isPending}
              onClick={() => signOut.mutate()}
            >
              サインアウト
            </Button>
          </>
        )}
      </Show>
    </div>
  );
}
