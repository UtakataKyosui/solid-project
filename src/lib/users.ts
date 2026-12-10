// The app's RPC layer: plain server functions ('use server') — no router
// wrappers, because the router here isn't Solid's. On the server they are
// plain function calls; in the browser the compiler turns each into a typed
// fetch against the /_server endpoint. The reads are wrapped into TanStack
// Query options in src/lib/queries.ts; the mutations take typed arguments
// and are called through useMutation's `mutate` — the typical TanStack
// shape. (The plain fullstack template shows the alternative: FormData
// signatures + form `action` posts for no-JS progressive enhancement.)
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";
import { Effect } from "effect";

import { getUser as getAuthUser } from "void/auth";

import { requireUserId } from "../server/auth";
import { findUser, listUsers, updateUser } from "../server/db";

// Reads are marked GET: without it, every server-function call is a POST,
// and while a single-flight consumer is subscribed (src/App.tsx) the client
// stamps X-Single-Flight on every POST — so each useQuery fetch would make
// the server rerun the whole page's loaders and hold the response until the
// slowest one settled. GET calls skip the flight header (and get cacheable
// HTTP semantics).
export const getUsers = GET(async () => {
  "use server";
  return Effect.runPromise(listUsers);
});

export const getUser = GET(async (id: string) => {
  "use server";
  return Effect.runPromise(
    findUser(id).pipe(
      Effect.catchTag("UserNotFound", () =>
        Effect.succeed({ name: "Unknown", title: "No such user" }),
      ),
    ),
  );
});

// The session read: who is signed in. Signing in and out go through the
// Better Auth client (src/lib/auth-client.ts), not a server function.
export const getCurrentUser = GET(async () => {
  "use server";
  return Effect.runPromise(
    Effect.gen(function* () {
      const userId = getAuthUser()?.id;
      if (!userId) return null;
      const user = yield* findUser(userId);
      return { id: userId, ...user };
    }).pipe(Effect.catchTag("UserNotFound", () => Effect.succeed(null))),
  );
});

// Mutations declare what they invalidate: `reload({ revalidate: key })`
// stamps the key on the response (Solid's X-Revalidate header), and the
// flight machinery scopes its work to it — the collection skips data the
// caller already holds that no key names, re-executes declared queries the
// loaders don't own (the session), and the client sweeps
// whatever a key matches beyond the shipped payload. A mutation that
// declares nothing keeps the unscoped behavior: rerun the page's loaders,
// ship everything they produce.
// A session change also changes whose data every user-scoped query holds
// (src/lib/queries.ts keys them by domain only), so sweep them all: otherwise
// the next user would see the previous one's cached items for the stale window.
export const SESSION_SCOPED = [
  "current-user",
  "items",
  "locations",
  "categories",
  "outfits",
  "wear-stats",
  "events",
];

export async function renameUser(input: { id: string; name: string }) {
  "use server";
  // Server-side authorization off the session — the UI hiding the form is
  // cosmetic; this check is the real gate. Everyone renames only themselves.
  await Effect.runPromise(
    Effect.gen(function* () {
      const userId = yield* requireUserId;
      if (input.id !== userId) return yield* Effect.fail(new Error("You can only rename yourself"));
      yield* updateUser(input.id, { name: input.name });
    }).pipe(Effect.mapError((e) => new Error(e.message))),
  );
  return reload({ revalidate: "users" });
}
