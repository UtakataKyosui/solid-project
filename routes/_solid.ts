// Every URL no Void route claims — pages, /api/*, and the /_server endpoint —
// is answered by Solid's request handler. The Worker runs before static
// assets, so a production build looks built files (/assets/*, favicon) up
// first; the dev server serves them itself, and its asset lookup would render
// the page outside Void's env scope.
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
