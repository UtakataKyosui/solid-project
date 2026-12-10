// Stand-in for `void/auth` where Void's Workers runtime is absent (the Tauri
// shell prerender and the unit tests; aliased in vite.config.ts). Nothing is
// signed in during those runs. Tests that need a session mock this module.
export const getUser = (): { id: string; name: string } | null => null;
