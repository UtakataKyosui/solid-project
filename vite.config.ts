import { fileURLToPath } from "node:url";
import { routePathFromFile } from "filesystem-routing";
import { fileRoutes } from "filesystem-routing/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, lazyPlugins } from "vite-plus";
import mkcert from "vite-plugin-mkcert";
import { voidSolid } from "./plugins/void-solid";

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
// without it; `voidSolid({ void: false })` then stubs the Workers-only modules
// `void/env`, `void/db`, `void/auth` and `@schema`.
const useVoid = !isTauri && !process.env.VITEST;
// `HTTPS=1 vp dev` / `HTTPS=1 vp preview` serve over HTTPS with a locally
// trusted certificate from mkcert (vite-plugin-mkcert downloads the binary and
// installs its local CA on first use). Passkeys already work on plain
// http://localhost; this is for testing them on another hostname or device.
// `HTTPS_HOSTS=app.test,192.168.0.5` adds names to the certificate.
const useHttps = !!process.env.HTTPS && !isTauri && !process.env.VITEST;
const httpsHosts = process.env.HTTPS_HOSTS?.split(",").map((host: string) => host.trim());

export default defineConfig({
  // Keep Rust/Tauri CLI output visible in the shared terminal.
  clearScreen: isTauri ? false : undefined,
  resolve: {
    tsconfigPaths: true,
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: { ignorePatterns: ["src/routeTree.gen.ts", "src/bindings.gen.ts"] },
  lint: {
    ignorePatterns: ["src/routeTree.gen.ts", "src/bindings.gen.ts"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      // Warnings never fail `vp check`, so they pile up unnoticed (issue #1).
      "typescript/no-floating-promises": "error",
      "typescript/no-base-to-string": "error",
      "typescript/unbound-method": "error",
      "typescript/await-thenable": "error",
    },
    options: { typeAware: true, typeCheck: true },
  },
  // Turnkey streaming SSR under a third-party router: no index.html and no
  // entry files — the plugin generates the entries around src/App.tsx,
  // wrapped in src/Document.tsx. Void owns the Worker build (routes/ hands
  // every request to this handler); Tauri builds emit client assets to
  // dist/client and the request handler to dist/server.
  plugins: lazyPlugins(() => [
    // plugins/void-solid: Void's Cloudflare Workers build, bindings and typed
    // env (`void/env`) first, then the Solid 2.0 plugin; the Workers-only
    // modules are stubbed when Void is off.
    ...voidSolid({
      void: useVoid,
      // Generates src/routeTree.gen.ts from src/routes; must be registered
      // before solid(). Each route's component compiles to a lazy chunk that
      // resolves at the read point during hydration (the router commits the
      // server's matches from Solid's hydration registry before rendering),
      // so no chunk-preload manifest from TanStack's start layer is needed.
      beforeSolid: [tanstackRouter({ target: "solid", autoCodeSplitting: true })],
      solid: {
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
      },
    }),
    tailwindcss(),
    ...(useHttps ? [mkcert({ hosts: httpsHosts })] : []),
    // API routes only — TanStack owns src/routes, so the file-system router
    // scans src/api instead and mounts every module under /api.
    fileRoutes({
      dir: "src/api",
      httpMethods: true,
      toPath: (file) => "/api" + routePathFromFile(file),
    }),
  ]),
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
    // tests (the query layer) run in node against the real server build.
    projects: [
      {
        extends: true,
        test: {
          name: "plugins",
          environment: "node",
          include: ["plugins/**/*.test.ts"],
        },
      },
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
          include: ["src/server/**/*.test.ts", "src/lib/**/*.test.ts"],
          // kurashi (routines) needs Temporal. Node 24 ships it behind this
          // flag; the Worker turns it on with the `temporal` compatibility
          // flag in void.config.ts.
          execArgv: ["--harmony-temporal"],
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
