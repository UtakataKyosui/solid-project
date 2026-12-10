import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: {
    name: "solid-project",
    routes: [],
    workers_dev: true,
    preview_urls: true,
  },
  worker: {
    compatibility_date: "2026-03-24",
    compatibility_flags: ["nodejs_compat"],
  },
});
