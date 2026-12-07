# Deploying with Void (Cloudflare Workers)

Status: `void` is installed as a devDependency, but `voidPlugin()` is not wired
into `vite.config.ts`. Adding it currently fails the build.

## Compatibility

Void's documented framework integrations are TanStack Start, React Router,
SvelteKit, Nuxt, Analog and Astro. Solid is supported only through Void's own
Pages mode. This app (`@solidjs/vite-plugin` + TanStack Router) has no
documented path, so each step below is unverified until built.

## What `void init` changes

`void init --toolchain vite-plus --framework solid --starter static --deploy none --no-git --no-install`
leaves existing code alone and adds:

- `void.config.ts` (Worker `compatibility_date`)
- `allowBuilds` in `pnpm-workspace.yaml` (`esbuild`, `workerd`, `sharp` enabled)
- `extends ./.void/tsconfig.json` and the `void/env` type in `tsconfig.json`
- Void entries in `.gitignore`
- Claude skills under `.claude/skills/`

It cannot patch `vite.config.ts`; add `voidPlugin()` as the first plugin by hand.

## Blockers

1. `.env.example` is rejected: `void/env supports one local file: .env`.
2. `env.ts` is claimed by both tools with incompatible shapes. `@solidjs/vite-plugin`
   reads `{ server, client }`; Void reads `defineEnv({ KEY: ... })`. The Solid
   side can opt out with the top-level `env: false` option.

## Remaining work

- Replace `nodeServer: true` with a Workers entry that calls the handler in
  `dist/server/server.js`.
- `src/server/db.ts` is an in-memory `Map`; Workers need D1 (or similar).
- `SESSION_SECRET` has to come from Worker secrets (`void secret put`) instead
  of `--env-file`.
- Keep the Tauri client-mode build (`TAURI_ENV_PLATFORM`) working.
- Check Solid 2.0 SSR on workerd and the `nodejs_compat` flag.
- `void deploy` provisions Cloudflare resources; run `void connect` first.
