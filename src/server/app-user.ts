// The app's own `users` row for a Better Auth account (see /auth.ts): the
// domain tables reference `users`, so every account gets one with the same id.
import "server-only";
import { users } from "@schema";
import { db } from "void/db";

export const createAppUser = (user: { id: string; name: string }) =>
  db.insert(users).values({ id: user.id, name: user.name, title: "" }).onConflictDoNothing();
