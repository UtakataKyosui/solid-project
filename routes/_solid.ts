// Every URL no Void route claims — pages, /api/*, and the /_server endpoint —
// is answered by Solid's request handler.
import { defineHandler } from "void";
import { handleRequest } from "virtual:solid-ssr-handler";

const handle = defineHandler((c) => handleRequest(c.req.raw));

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
