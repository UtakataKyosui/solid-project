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
//
// The same instance is also the OAuth 2.1 authorization server for the
// built-in MCP server at /mcp (the `jwt` and `mcp` plugins): an agent such as
// Claude registers itself, sends the user here to sign in and approve on
// /oauth/consent, and gets a short-lived JWT access token bound to /mcp.
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { jwt } from "better-auth/plugins";
import { defineAuth } from "void/auth";

import { MCP_SCOPES } from "./src/lib/mcp-scopes";

const MAX_NAME = 50;

export default defineAuth(({ defaults, request }) => ({
  ...defaults,
  // Void enables email/password by default; accounts here are passkey-only.
  emailAndPassword: { enabled: false },
  // The jwt plugin's own /token hands a session's JWT to the browser; nothing
  // here uses it, and MCP clients get theirs from /oauth2/token instead.
  disabledPaths: ["/token"],
  plugins: [
    // Signs the OAuth access tokens; the keys live in the `jwks` table.
    // `disableSettingJwtHeader` keeps it off ordinary session responses.
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      // Void builds this instance per request with the request's origin as
      // its base URL, so the MCP resource follows the same origin.
      resource: `${new URL(request.url).origin}/mcp`,
      // Both are Void routes (routes/oauth/) that pass the signed request on
      // to the /login and /oauth/consent pages; see src/lib/oauth-query.ts.
      loginPage: "/oauth/sign-in",
      consentPage: "/oauth/approve",
      scopes: [...MCP_SCOPES, "offline_access"],
      // MCP clients register themselves (RFC 7591). Every client still needs
      // a signed-in user to approve it on the consent page, and can only ask
      // for the app's own scopes.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultScopes: [...MCP_SCOPES, "offline_access"],
      clientRegistrationAllowedScopes: [...MCP_SCOPES, "offline_access"],
      // Tokens always act for a signed-in user who approved the client; no
      // client-only (`client_credentials`) tokens.
      grantTypes: ["authorization_code", "refresh_token"],
      // A rotated refresh token can't be replayed.
      refreshTokenReuseInterval: 0,
      // The instance is rebuilt per request; seed the /mcp resource row once
      // per isolate rather than on every request.
      resourceSeedScope: "process",
    }),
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
