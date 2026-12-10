// Void's auth is Better Auth. This file is the app's customization of it
// (docs: https://void.cloud/guide/auth): passkeys only — no passwords, no
// email — so signing up is "pick a display name, create a passkey", and
// signing in is "choose a passkey" (a discoverable credential, so no username
// is asked for).
//
// Better Auth keeps its own `user` row per account (and the session, passkey
// and verification tables, all created by `void db generate`). The app's
// domain tables point at `users` (db/schema.ts), so a Better Auth user and
// its `users` row share one id: the row is created in the `user.create.after`
// hook below.
import { passkey } from "@better-auth/passkey";
import { defineAuth } from "void/auth";

const MAX_NAME = 50;

export default defineAuth(({ defaults }) => ({
  ...defaults,
  // Void enables email/password by default; accounts here are passkey-only.
  emailAndPassword: { enabled: false },
  plugins: [
    passkey({
      rpName: "モノ・服・予定",
      // A discoverable credential is what lets sign-in skip the username.
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      registration: {
        // Passkey-first onboarding: a visitor with no session registers the
        // first passkey of a brand-new account. The client sends the chosen
        // name as `context`; nothing is written until the ceremony verifies.
        requireSession: false,
        resolveUser: ({ context }) => {
          const name = (context ?? "").trim();
          if (name.length === 0 || name.length > MAX_NAME) {
            throw new Error(`name must be 1-${MAX_NAME} characters`);
          }
          // A throwaway id: the account is created in `afterVerification`,
          // and a signed-in session never reaches this callback.
          return { id: crypto.randomUUID(), name, displayName: name };
        },
        afterVerification: async ({ ctx, user }) => {
          // A signed-in user adding a passkey already exists.
          if (await ctx.context.internalAdapter.findUserById(user.id)) return;
          const created = await ctx.context.internalAdapter.createUser(
            {
              name: user.name,
              // The table requires an email; passkey accounts have none, so
              // this is a unique, undeliverable placeholder.
              email: `${user.id}@passkey.invalid`,
              emailVerified: false,
            },
            { method: "passkey" },
          );
          return { userId: created.id };
        },
      },
    }),
  ],
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const { createAppUser } = await import("./src/server/app-user");
          await createAppUser({ id: user.id, name: user.name });
        },
      },
    },
  },
}));
