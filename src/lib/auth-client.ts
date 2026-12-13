// The browser half of Void's auth (Better Auth, see /auth.ts): passkey sign-up,
// sign-in and management go straight to /api/auth, not through a server
// function. Because that bypasses the single-flight cache refresh a server
// function's `reload()` gives, `resetSessionQueries` does it by hand.
import { passkeyClient } from "@better-auth/passkey/client";
import type { QueryClient } from "@tanstack/solid-query";
import type { BetterAuthClientPlugin } from "better-auth/client";
import { createAuthClient } from "void/client";

import { currentOAuthQuery } from "./oauth-query";
import { SESSION_SCOPED } from "./users";

/**
 * On a page reached in the middle of an MCP client's authorization (an
 * `?oauth=` value; see ./oauth-query.ts), adds the signed request to every
 * JSON POST as `oauth_query`. That is how the server knows a sign-in belongs
 * to the authorization and answers it with where to send the browser next,
 * which Better Auth's client then follows. The same job as Better Auth's
 * `oauthProviderClient`, reading the packed value instead of the raw query.
 */
const oauthQueryClient = {
  id: "oauth-query",
  fetchPlugins: [
    {
      id: "oauth-query",
      name: "oauth-query",
      hooks: {
        async onRequest(ctx) {
          if (ctx.method === "GET" || ctx.method === "DELETE") return;
          const oauthQuery = currentOAuthQuery();
          if (!oauthQuery) return;
          if (typeof ctx.body === "string") {
            const body: unknown = JSON.parse(ctx.body || "{}");
            if (typeof body !== "object" || body === null || Array.isArray(body)) return;
            if ("oauth_query" in body) return;
            ctx.body = JSON.stringify({ ...body, oauth_query: oauthQuery });
          } else if (ctx.body === undefined || ctx.body === null) {
            ctx.body = JSON.stringify({ oauth_query: oauthQuery });
            ctx.headers.set("content-type", "application/json");
          }
        },
      },
    },
  ],
} satisfies BetterAuthClientPlugin;

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [passkeyClient(), oauthQueryClient],
});

/**
 * A session change changes whose data every user-scoped query holds (see
 * SESSION_SCOPED): reset them so the next render refetches as the new user.
 */
export const resetSessionQueries = (queryClient: QueryClient) => {
  // The passkey list is the browser's own request, not a server function. It is
  // dropped rather than reset: a reset would refetch it once more while the
  // signed-out page still shows it, and get a 401.
  queryClient.removeQueries({ queryKey: ["passkeys"] });
  return Promise.all(SESSION_SCOPED.map((key) => queryClient.resetQueries({ queryKey: [key] })));
};

/** Better Auth reports failures as `{ error }` values; turn one into a throw. */
export function unwrap<T>(result: {
  data: T | null;
  error: { message?: string; statusText?: string } | null;
}): T {
  if (result.error || result.data === null) {
    throw new Error(result.error?.message || result.error?.statusText || "Request failed");
  }
  return result.data;
}
