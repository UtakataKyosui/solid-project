// The gate in front of every data server function: who is asking, and how an
// Effect's failure leaves the server.
//
// The query modules never see a session; they take a `userId`. The server
// functions in src/lib/ get that id here, from the signed session cookie, so a
// client can only ever address its own rows — the UI hiding a form is cosmetic,
// this check is the real gate.
import "server-only";
import { Effect, Schema } from "effect";
import { getSession } from "./session";

/** No signed-in user on the request. */
export class Unauthorized extends Schema.TaggedError<Unauthorized>()("Unauthorized", {}) {
  override get message() {
    return "Sign in to use this";
  }
}

export const requireUserId = Effect.gen(function* () {
  const userId = (yield* getSession)?.userId;
  if (!userId) return yield* new Unauthorized();
  return userId;
});

/**
 * Runs a query-layer Effect for the signed-in user, as a server function's
 * body. Failures leave as plain `Error`s with the tagged error's message,
 * which is all the RPC layer carries to the client.
 */
export const runForUser = <A, E extends { message: string }>(
  use: (userId: string) => Effect.Effect<A, E>,
): Promise<A> =>
  Effect.runPromise(
    requireUserId.pipe(
      Effect.flatMap(use),
      Effect.mapError((error) => new Error(error.message)),
    ),
  );
