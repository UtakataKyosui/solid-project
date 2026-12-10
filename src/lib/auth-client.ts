// The browser half of Void's auth (Better Auth, see /auth.ts): passkey sign-up,
// sign-in and management go straight to /api/auth, not through a server
// function. Because that bypasses the single-flight cache refresh a server
// function's `reload()` gives, `resetSessionQueries` does it by hand.
import { passkeyClient } from "@better-auth/passkey/client";
import type { QueryClient } from "@tanstack/solid-query";
import { createAuthClient } from "void/client";

import { SESSION_SCOPED } from "./users";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [passkeyClient()],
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
