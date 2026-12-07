// Stand-in for `void/db` and `@schema` where Void's Workers runtime is absent
// (the Tauri shell prerender and the unit tests; aliased in vite.config.ts).
// Nothing queries during those runs, so any call is a bug.
const unavailable = () => {
  throw new Error("db: Cloudflare D1 is only available through Void");
};

export const db = new Proxy({} as never, { get: unavailable });
export const eq = unavailable;
export const users = { id: "id", name: "name", title: "title" };
