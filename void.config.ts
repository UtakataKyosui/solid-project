import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: {
    name: "solid-project",
    // Stated explicitly so a fresh CI checkout never has to infer them from the
    // live Worker (scripts/check-deploy-config.mjs enforces this).
    workers_dev: true,
    preview_urls: true,
    routes: [],
  },
  worker: {
    compatibility_date: "2026-03-24",
    // `temporal` gives the Worker `globalThis.Temporal`, which kurashi (the
    // routine scheduler) needs; it is on by default from 2026-12-01.
    compatibility_flags: ["nodejs_compat", "temporal"],
  },
});
