import * as v from "valibot";

// The typed env schema (probed by the plugin from the project root): plain
// objects of Standard Schema validators — valibot here, but zod, arktype, or
// any compliant library works, even mixed per key.
//
// `server` vars come through `virtual:solid-env/server` (server modules only;
// importing it from client code fails the build) and are read from
// process.env at BOOT, validated then: secrets rotate without a rebuild and
// never appear in build artifacts. `client` vars must carry the public
// VITE_ prefix and come through `virtual:solid-env/client` as validated values
// baked into the bundle. Generated types land in solid-env.d.ts.
export default {
  server: {
    // Comma-separated, newest first — see src/server/session.ts for the
    // rotation story. Generate one: `openssl rand -base64 32`.
    SESSION_SECRET: v.pipe(v.string(), v.minLength(32)),
    // Comma-separated extra origins allowed to call server functions
    // cross-origin — the Tauri webviews of the desktop/mobile builds:
    // `tauri://localhost` (macOS/iOS/Linux) and `http://tauri.localhost`
    // (Windows/Android). Same-origin callers are always admitted.
    ALLOWED_ORIGINS: v.optional(v.string(), ""),
  },
  client: {
    VITE_APP_NAME: v.optional(v.pipe(v.string(), v.minLength(1)), "Solid App"),
    // Absolute origin of the deployed server (e.g. https://app.example.com)
    // that a static build — the Tauri app — sends server-function calls to.
    // Empty means same origin (web deployments and `tauri dev`).
    VITE_SERVER_URL: v.optional(v.union([v.literal(""), v.pipe(v.string(), v.url())]), ""),
  },
};
