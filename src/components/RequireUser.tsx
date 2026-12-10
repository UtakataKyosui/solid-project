import { type JSX } from "@solidjs/web";
import { useQuery } from "@tanstack/solid-query";
import { Link, useRouterState } from "@tanstack/solid-router";
import { Loading, Show } from "solid-js";

import { currentUserQuery } from "../lib/queries";

// The data pages belong to a signed-in user (the server enforces it; this is
// the honest UI for it). The session read is shell state, so it gets its own
// boundary: the page shell paints while it settles.
export function RequireUser(props: { children: JSX.Element }) {
  const me = useQuery(currentUserQuery);
  const href = useRouterState({ select: (state) => state.location.href });

  return (
    <Loading fallback={<p class="text-sm text-muted-foreground">読み込み中…</p>}>
      <Show
        when={me.data}
        fallback={
          <p class="rounded-lg border p-4 text-sm">
            この画面を使うには
            <Link
              to="/login"
              search={{ redirect: href() }}
              class="mx-1 font-medium underline underline-offset-4"
            >
              サインイン
            </Link>
            が必要です。
          </p>
        }
      >
        {props.children}
      </Show>
    </Loading>
  );
}
