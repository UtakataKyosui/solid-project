// The data source, as a server-only module: importing it from code that
// could reach the client bundle fails the build (the `server-only` marker
// comes typed via @solidjs/vite-plugin/boundary-modules). The tables live in
// db/schema.ts (Cloudflare D1 through Void) — this file is the only place
// that queries them.
//
// Every operation is an Effect: expected failures (a missing user) live in
// the error channel as tagged errors, so callers handle them with
// `Effect.catchTag` instead of try/catch.
import "server-only";
import { users } from "@schema";
import { Effect, Schema } from "effect";
import { db, eq } from "void/db";

export interface User {
  name: string;
  title: string;
}

export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {
  id: Schema.String,
}) {
  override get message() {
    return `No user "${this.id}"`;
  }
}

/** A D1 query failed. */
export class DbError extends Schema.TaggedError<DbError>()("DbError", {
  cause: Schema.Unknown,
}) {
  override get message() {
    return `db: query failed — ${String(this.cause)}`;
  }
}

const query = <A>(run: () => PromiseLike<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new DbError({ cause }) });

export const listUsers = query(() => db.select().from(users));

export const findUser = (id: string): Effect.Effect<User, UserNotFound | DbError> =>
  query(() => db.select().from(users).where(eq(users.id, id)).limit(1)).pipe(
    Effect.flatMap(([user]) =>
      user ? Effect.succeed(user) : Effect.fail(new UserNotFound({ id })),
    ),
  );

export const updateUser = (
  id: string,
  data: Partial<User>,
): Effect.Effect<void, UserNotFound | DbError> =>
  query(() => db.update(users).set(data).where(eq(users.id, id)).returning({ id: users.id })).pipe(
    Effect.flatMap((rows) =>
      rows.length > 0 ? Effect.void : Effect.fail(new UserNotFound({ id })),
    ),
  );
