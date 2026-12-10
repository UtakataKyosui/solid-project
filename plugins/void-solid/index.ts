// Vite plugin that makes Void (Cloudflare Workers) and Solid 2.0 work together.
//
// Void's documented framework integrations do not include Solid, and its own
// `@void/solid` adapter wraps `vite-plugin-solid` (Solid 1.x). This plugin
// composes Void with `@solidjs/vite-plugin` (Solid 2.0) and owns the glue that
// used to be wired by hand in vite.config.ts and routes/:
//
//   1. Ordering — `voidPlugin()` is registered before the Solid plugin, as
//      Void requires.
//   2. Stubs — when Void is off (the Tauri shell prerender, unit tests) the
//      Workers-only modules `void/env`, `void/db`, `void/auth` and `@schema` resolve to
//      stand-ins that fail loudly (db) or read `process.env` (env).
//   3. Route glue — Void only reads `routes/` from the project root, so the
//      three files that hand every request to Solid's SSR handler are
//      created when missing. Existing files are never overwritten.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import solid from "@solidjs/vite-plugin";
import type { Plugin, PluginOption } from "vite-plus";
import { voidPlugin } from "void";

export type SolidOptions = NonNullable<Parameters<typeof solid>[0]>;

export interface VoidSolidOptions {
  /**
   * Run on Void's Cloudflare Workers runtime. When false, only the Solid
   * plugin is registered and the Workers-only modules are stubbed. Defaults to
   * true.
   */
  void?: boolean;
  /** Options passed to `@solidjs/vite-plugin`. */
  solid?: SolidOptions;
  /**
   * Create `routes/_solid.ts`, `routes/index.ts` and `routes/[...path].ts`
   * when they are missing. Defaults to true; only applies when `void` is on.
   */
  scaffoldRoutes?: boolean;
  /**
   * Plugins registered after Void and before Solid, for tools that must run
   * ahead of the Solid transform (TanStack Router's code generator).
   */
  beforeSolid?: PluginOption[];
}

const stubsDir = join(dirname(fileURLToPath(import.meta.url)), "stubs");

/** Where each Workers-only module resolves when Void is absent. */
export const stubAliases = [
  { find: /^void\/env$/, replacement: join(stubsDir, "env.ts") },
  { find: /^(void\/db|@schema)$/, replacement: join(stubsDir, "db.ts") },
  { find: /^void\/auth$/, replacement: join(stubsDir, "auth.ts") },
];

const handlerModule = `// Every URL no Void route claims — pages, /api/*, and the /_server endpoint —
// is answered by Solid's request handler. The Worker runs before static
// assets, so a production build looks built files up first; the dev server
// serves them itself, and its asset lookup would render the page outside
// Void's env scope.
import { defineHandler } from "void";
import { handleRequest } from "virtual:solid-ssr-handler";

const handle = defineHandler(async (c) => {
  if (import.meta.env.PROD && (c.req.method === "GET" || c.req.method === "HEAD")) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    if (asset.status !== 404) return asset;
  }
  return handleRequest(c.req.raw);
});

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
`;

// `/` needs its own file: the catch-all does not match it, and the fallback
// path renders outside Void's request scope.
const reexport = `export { GET, POST, PUT, PATCH, DELETE, OPTIONS } from "./_solid";\n`;

// Written by `scaffoldRoutes` only when missing, so the files are yours to edit.
const routeFiles: Record<string, string> = {
  "_solid.ts": handlerModule,
  "index.ts": reexport,
  "[...path].ts": reexport,
};

/** Writes the route glue that is missing under `<root>/routes`. Returns the files it created. */
export function scaffoldRoutes(root: string): string[] {
  const dir = join(root, "routes");
  const created: string[] = [];
  for (const [name, content] of Object.entries(routeFiles)) {
    const file = join(dir, name);
    if (existsSync(file)) continue;
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, content);
    created.push(file);
  }
  return created;
}

export function voidSolid(options: VoidSolidOptions = {}): PluginOption[] {
  const useVoid = options.void ?? true;
  const solidPlugins = [solid(options.solid)].flat() as Plugin[];
  const beforeSolid = options.beforeSolid ?? [];

  if (!useVoid) {
    return [
      {
        name: "void-solid:stubs",
        config: () => ({ resolve: { alias: stubAliases } }),
      },
      ...beforeSolid,
      ...solidPlugins,
    ];
  }

  return [
    ...(options.scaffoldRoutes === false
      ? []
      : [
          {
            name: "void-solid:routes",
            // `config` runs before any plugin's `configResolved`, so the files
            // exist by the time Void scans `routes/`.
            config(userConfig) {
              scaffoldRoutes(resolve(userConfig.root ?? process.cwd()));
            },
          } satisfies Plugin,
        ]),
    ...(voidPlugin() as Plugin[]),
    ...beforeSolid,
    ...solidPlugins,
  ];
}
