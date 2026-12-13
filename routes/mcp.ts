// The remote MCP endpoint (Streamable HTTP, stateless). An agent connects to
// <origin>/mcp, meets a 401 whose WWW-Authenticate header points at
// /.well-known/oauth-protected-resource/mcp, signs the person in through the
// OAuth flow in /auth.ts and comes back with a JWT access token.
//
// `requireMcpAuth` checks that token against this app's own JWKS: signature,
// issuer, expiry, and that its audience is this endpoint. The token's `sub` is
// the person and its `azp` the client; the tools in src/server/mcp.ts only
// ever see that person's rows. Access tokens are JWTs and are not looked up
// per request, so a revoked grant stops working when its token expires (an
// hour by default); a deleted account stops at once, checked below.
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { defineHandler } from "void";
import { getAuth } from "void/auth";

import { buildMcpServer, type McpPrincipal } from "../src/server/mcp";

const mcp = createMcpHandler(
  ({ authInfo }) => buildMcpServer(authInfo?.extra?.principal as McpPrincipal),
  // Stateless: a Worker keeps nothing between requests. 2025-era clients are
  // served one request at a time; JSON replies, since no tool streams.
  { legacy: "stateless", responseMode: "json" },
);

/** A JSON-RPC error with an HTTP status, for a token that names no usable account. */
const refuse = (status: number, message: string) =>
  Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }, { status });

const bearer = (request: Request) =>
  request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";

const handle = defineHandler((c) => {
  const auth = getAuth(c);
  const resource = `${new URL(c.req.url).origin}/mcp`;
  return requireMcpAuth(
    auth,
    async (request, claims) => {
      const userId = claims.sub;
      const clientId = typeof claims.azp === "string" ? claims.azp : undefined;
      if (!userId || !clientId) return refuse(403, "This token is not for a signed-in person");

      const { adapter } = await auth.$context;
      const [user, client] = await Promise.all([
        adapter.findOne<{ id: string }>({ model: "user", where: [{ field: "id", value: userId }] }),
        adapter.findOne<{ name?: string | null }>({
          model: "oauthClient",
          where: [{ field: "clientId", value: clientId }],
        }),
      ]);
      if (!user) return refuse(401, "The account for this token no longer exists");

      const principal: McpPrincipal = { userId, clientId, clientName: client?.name ?? null };
      const authInfo: AuthInfo = {
        token: bearer(request),
        clientId,
        scopes: typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [],
        expiresAt: claims.exp,
        resource: new URL(resource),
        extra: { principal },
      };
      return mcp.fetch(request, { authInfo });
    },
    { resource },
  )(c.req.raw);
});

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
