// OAuth discovery for MCP clients. An MCP client that meets a 401 at /mcp
// looks for the protected-resource metadata (RFC 9728) and then the
// authorization server's metadata (RFC 8414) under the site root:
//   /.well-known/oauth-protected-resource/mcp
//   /.well-known/oauth-authorization-server/api/auth
// Better Auth's `mcp` plugin answers both, but only requests that reach the
// auth handler, which Void mounts at /api/auth; this hands them over. Any
// other /.well-known path gets the handler's 404.
import { defineHandler } from "void";
import { getAuth } from "void/auth";

const handle = defineHandler((c) => getAuth(c).handler(c.req.raw));

export const GET = handle;
