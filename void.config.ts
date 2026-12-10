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
    compatibility_flags: ["nodejs_compat"],
  },
});
