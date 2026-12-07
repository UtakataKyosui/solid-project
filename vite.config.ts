import { fileURLToPath } from "node:url";
import { routePathFromFile } from "filesystem-routing";
import { fileRoutes } from "filesystem-routing/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, lazyPlugins } from "vite-plus";
import solid from "@solidjs/vite-plugin";
import { voidPlugin } from "void";

// The Tauri CLI sets TAURI_ENV_* variables for `beforeDevCommand` /
// `beforeBuildCommand` (see src-tauri/tauri.conf.json). A Tauri webview loads
// a static bundle (there is no Node server inside the app), so those builds
// flip the plugin to client start mode: `dist/client` becomes a static SPA
// with a prerendered `index.html` shell — same App, same Document.
const isTauri = !!process.env.TAURI_ENV_PLATFORM;
// `tauri android dev` / `tauri ios dev` on a physical device set this to the
// machine's LAN address: the dev server and HMR socket must listen there so
// the phone's webview can reach them.
const tauriDevHost = process.env.TAURI_DEV_HOST;
// Void targets Cloudflare Workers. The Tauri shell and the unit tests run
// without it, and the Workers-only modules `void/env` and `void/db` fall back
// to the stubs below.
const useVoid = !isTauri && !process.env.VITEST;

// Client start mode prerenders the shell through the built server handler,
// which validates server env at boot. Only `dist/client` ships inside the
// Tauri app (`frontendDist`), so a placeholder is enough for that one
// prerender; it never signs anything a client sees. A real deployment of the
// server still sets its own SESSION_SECRET.
if (isTauri && !process.env.SESSION_SECRET) {
  process.env.SESSION_SECRET = "tauri-shell-prerender-placeholder-not-a-secret";
}

export default defineConfig({
  // Keep Rust/Tauri CLI output visible in the shared terminal.
  clearScreen: isTauri ? false : undefined,
  resolve: {
    tsconfigPaths: true,
    alias: useVoid
      ? undefined
      : [
          {
            find: /^void\/env$/,
            replacement: fileURLToPath(new URL("./void-env-stub.ts", import.meta.url)),
          },
          {
            find: /^(void\/db|@schema)$/,
            replacement: fileURLToPath(new URL("./void-db-stub.ts", import.meta.url)),
          },
        ],
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: { ignorePatterns: ["src/routeTree.gen.ts", "src/bindings.gen.ts"] },
  lint: {
    ignorePatterns: ["src/routeTree.gen.ts", "src/bindings.gen.ts"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  // Turnkey streaming SSR under a third-party router: no index.html and no
  // entry files — the plugin generates the entries around src/App.tsx,
  // wrapped in src/Document.tsx. Void owns the Worker build (routes/ hands
  // every request to this handler); Tauri builds emit client assets to
  // dist/client and the request handler to dist/server.
  plugins: lazyPlugins(() => [
    // Cloudflare Workers build, bindings, and typed env (`void/env`); it must
    // come before the framework plugins.
    ...(useVoid ? [voidPlugin()] : []),
    // Generates src/routeTree.gen.ts from src/routes; must be registered
    // before solid(). Each route's component compiles to a lazy chunk that
    // resolves at the read point during hydration (the router commits the
    // server's matches from Solid's hydration registry before rendering), so
    // no chunk-preload manifest from TanStack's start layer is needed.
    tanstackRouter({ target: "solid", autoCodeSplitting: true }),
    solid({
      start: {
        middleware: "./src/middleware.ts",
        // Per-request SSR preparation: builds this request's TanStack
        // router + Query cache and runs the loaders (see src/setup.tsx).
        // Ignored when `ssr` is false.
        serverRenderSetup: "./src/setup.tsx",
        // Typed env is on by convention: ./env.ts is probed automatically.
        // (Set the top-level `env: false` option to opt out.)
      },
      // Set to false for a static shell + API server: pages render on the
      // client while server functions, sessions, and API routes keep working.
      // Tauri builds are client-rendered (see `isTauri` above).
      ssr: !isTauri,
      // Typed env belongs to Void (env.ts, `void/env`).
      env: false,
      // Dev-only: capture control at /__solid/diagnostics (see AGENTS.md).
      diagnostics: true,
      // The serverSetup module runs in the handler graph before any dispatch:
      // it registers the Query single-flight collector.
      serverFunctions: { serverSetup: "./src/server-config.ts" },
    }),
    tailwindcss(),
    // API routes only — TanStack owns src/routes, so the file-system router
    // scans src/api instead and mounts every module under /api.
    fileRoutes({
      dir: "src/api",
      httpMethods: true,
      toPath: (file) => "/api" + routePathFromFile(file),
    }),
  ]),
  // Void's dev worker discovers these only while serving the first request;
  // each late find reloads the worker mid-request and that request fails
  // (HEAD_TAG_INVALID, then "lazy() called but no asset manifest is set").
  // Optimizing them up front keeps the first request clean.
  ...(useVoid
    ? {
        environments: {
          void_worker: {
            optimizeDeps: {
              include: [
                "@solidjs/web",
                "@solidjs/web/storage",
                "@solidjs/web/server-functions",
                "@solidjs/web/server-functions/server",
                "@solidjs/start-devtools",
                "@tanstack/solid-query",
                "@tanstack/solid-router/ssr/server",
                "@remix-run/cookie",
                "effect",
                "filesystem-routing/api",
                "solid-js",
                "@tauri-apps/api/core",
              ],
            },
          },
        },
      }
    : {}),
  server: {
    port: 3000,
    host: tauriDevHost || undefined,
    hmr: tauriDevHost ? { protocol: "ws", host: tauriDevHost, port: 3001 } : undefined,
    // Tauri's `devUrl` points at this exact port: fail instead of drifting.
    strictPort: isTauri,
    watch: {
      // Rust sources and build output are watched by the Tauri CLI itself.
      ignored: ["**/src-tauri/**"],
    },
  },
  test: {
    globals: false,
    setupFiles: ["./vitest-setup.ts"],
    // Two projects because they need different halves of the framework:
    // component tests run in a DOM against the browser build, server-runtime
    // tests (the session suite) run in node against the real server build.
    projects: [
      {
        extends: true,
        test: {
          name: "client",
          environment: "jsdom",
          include: ["src/**/*.test.tsx"],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["src/server/**/*.test.ts"],
          // Inline the framework so the aliases below decide which build
          // loads (externalized modules resolve through node instead).
          server: { deps: { inline: [/@solidjs[+/]web/] } },
          alias: [
            // The test pipeline resolves the framework's browser build even
            // in node (the client posture applies pipeline-wide), so the
            // main entry is pinned to the server build here.
            {
              find: /^@solidjs\/web$/,
              replacement: fileURLToPath(
                new URL("./node_modules/@solidjs/web/dist/server.js", import.meta.url),
              ),
            },
            // Inlines the storage module so its own framework import goes
            // through the alias above instead of node's externalized copy.
            {
              find: /^@solidjs\/web\/storage$/,
              replacement: fileURLToPath(
                new URL("./node_modules/@solidjs/web/storage/dist/storage.js", import.meta.url),
              ),
            },
          ],
        },
      },
    ],
  },
  build: {
    target: "esnext",
    assetsInlineLimit: 0,
  },
});
