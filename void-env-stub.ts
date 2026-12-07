// Stand-in for `void/env` where Void's Workers runtime is absent: the Tauri
// shell prerender and the unit tests (aliased in vite.config.ts). It honors
// the same contract for server values: live process.env reads, values read at
// ACCESS time so tests can set process.env per test, plus the schema
// defaults of the optional keys declared in env.ts.
const defaults: Record<string, string> = { ALLOWED_ORIGINS: "" };

export const env: Record<string, string | undefined> = new Proxy(
  {},
  {
    get: (_, key) => (typeof key === "string" ? (process.env[key] ?? defaults[key]) : undefined),
  },
);
