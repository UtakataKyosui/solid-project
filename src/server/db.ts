// The data source, as a server-only module: importing it from code that
// could reach the client bundle fails the build (the `server-only` marker
// comes typed via @solidjs/vite-plugin/boundary-modules). Swap the Map for a
// real database client — this file is the only place that knows.
//
// Every operation is an Effect: expected failures (a missing user) live in
// the error channel as tagged errors, so callers handle them with
// `Effect.catchTag` instead of try/catch.
import "server-only";
import { Effect, Schema } from "effect";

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

const users = new Map<string, User>([
  ["1", { name: "Ada Lovelace", title: "Wrote the first program" }],
  ["2", { name: "Grace Hopper", title: "Invented the compiler" }],
  ["3", { name: "Margaret Hamilton", title: "Took Apollo to the moon" }],
]);

export const listUsers = Effect.sync(() => Array.from(users, ([id, user]) => ({ id, ...user })));

export const findUser = (id: string): Effect.Effect<User, UserNotFound> =>
  Effect.suspend(() => {
    const user = users.get(id);
    return user ? Effect.succeed(user) : Effect.fail(new UserNotFound({ id }));
  });

export const updateUser = (id: string, data: Partial<User>): Effect.Effect<void, UserNotFound> =>
  findUser(id).pipe(
    Effect.map((user) => {
      users.set(id, { ...user, ...data });
    }),
  );
