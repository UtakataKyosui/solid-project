import * as v from "valibot";
import { defineEnv } from "void/env";

// The typed env schema, read by Void (`void/env`): flat keys, any Standard
// Schema validator — valibot here. Keys prefixed `VITE_` are client values
// baked into the bundle at build time (never put secrets there); every other
// key is a server value, validated at Worker startup. Locally they come from
// a single root `.env`; in production, `void secret put KEY` sets them.
// `void env check` validates the local setup.
export default defineEnv({
  // Comma-separated, newest first — see src/server/session.ts for the
  // rotation story. Generate one: `openssl rand -base64 32`. Optional in the
  // schema only because Void 1.13 fails `vp dev` on a required key that also
  // has a local value; session.ts throws on first use when it is missing.
  SESSION_SECRET: v.optional(
    v.pipe(v.string(), v.minLength(32)),
    "temporary-preview-only-secret-0123456789abcdef",
  ),
  // Comma-separated extra origins allowed to call server functions
  // cross-origin — the Tauri webviews of the desktop/mobile builds:
  // `tauri://localhost` (macOS/iOS/Linux) and `http://tauri.localhost`
  // (Windows/Android). Same-origin callers are always admitted.
  ALLOWED_ORIGINS: v.optional(v.string(), ""),
  // Workers AI credentials for src/server/ai.ts (Cloudflare dashboard: account
  // ID, and an API token with the "Workers AI" permission). Optional in the
  // schema for the same Void 1.13 reason as SESSION_SECRET; ai.ts throws on
  // first use when either is missing.
  CLOUDFLARE_ACCOUNT_ID: v.optional(v.string()),
  CLOUDFLARE_API_KEY: v.optional(v.string()),
  VITE_APP_NAME: v.optional(v.pipe(v.string(), v.minLength(1)), "Solid App"),
  // Absolute origin of the deployed server (e.g. https://app.example.com)
  // that a static build — the Tauri app — sends server-function calls to.
  // Empty means same origin (web deployments and `tauri dev`).
  VITE_SERVER_URL: v.optional(v.union([v.literal(""), v.pipe(v.string(), v.url())]), ""),
});
