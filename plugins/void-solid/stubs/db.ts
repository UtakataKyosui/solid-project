// Stand-in for `void/db` and `@schema` where Void's Workers runtime is absent
// (the Tauri shell prerender and the unit tests; aliased in vite.config.ts).
// Nothing queries during those runs, so any call is a bug.
const unavailable = () => {
  throw new Error("db: Cloudflare D1 is only available through Void");
};

export const db = new Proxy({} as never, { get: unavailable });

// Every operator and table the server modules import (src/server/*.ts). A
// missing name fails the static build as MISSING_EXPORT, so add new ones here.
export const eq = unavailable;
export const ne = unavailable;
export const gte = unavailable;
export const lt = unavailable;
export const sql = unavailable;
export const and = unavailable;
export const asc = unavailable;
export const desc = unavailable;
export const inArray = unavailable;
export const isNull = unavailable;
export const count = unavailable;
export const max = unavailable;

export const users = { id: "id", name: "name", title: "title" };
export const locations = { id: "id" };
export const categories = { id: "id" };
export const tags = { id: "id" };
export const items = { id: "id" };
export const itemTags = { id: "id" };
export const clothes = { id: "id" };
export const outfits = { id: "id" };
export const outfitItems = { id: "id" };
export const wearLogs = { id: "id" };
export const events = { id: "id" };
export const eventOutfits = { id: "id" };
export const eventItems = { id: "id" };
export const routines = { id: "id" };
export const routineRecords = { id: "id" };
export const suggestions = { id: "id" };
