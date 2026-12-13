/**
 * The MCP tools over HTTP, against the real SQLite stand-in (see test-db.ts):
 * the same handler routes/mcp.ts serves, with the auth info a verified token
 * would give it.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Effect } from "effect";

vi.mock("void/db", async () => (await import("./test-db")).queryModule());
vi.mock("@schema", async () => (await import("./test-db")).queryModule());

import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { createItem } from "./inventory";
import { buildMcpServer, isLowStock, type McpPrincipal } from "./mcp";
import { listSuggestions } from "./suggestions";
import { resetDb } from "./test-db";

const claude: McpPrincipal = { userId: "u1", clientId: "client-claude", clientName: "Claude" };

const handler = createMcpHandler(
  ({ authInfo }) => buildMcpServer(authInfo?.extra?.principal as McpPrincipal),
  { legacy: "stateless", responseMode: "json" },
);

let nextId = 1;
async function rpc(
  method: string,
  params: Record<string, unknown>,
  { principal = claude, scopes = ["life:read", "life:propose"] } = {},
) {
  const authInfo: AuthInfo = {
    token: "t",
    clientId: principal.clientId,
    scopes,
    extra: { principal },
  };
  const response = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
    }),
    { authInfo },
  );
  const body = await response.text();
  // A stateless 2025-era reply may come as one SSE event.
  const json =
    body.startsWith("event:") || body.startsWith("data:")
      ? body
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
      : body;
  return { status: response.status, ...(JSON.parse(json) as { result?: any; error?: any }) };
}

const call = async (name: string, args: Record<string, unknown> = {}, options = {}) => {
  const { result, error } = await rpc("tools/call", { name, arguments: args }, options);
  if (error) return { error };
  const text = result.content?.[0]?.text as string;
  return {
    isError: result.isError === true,
    text,
    data: result.isError ? undefined : JSON.parse(text),
  };
};

beforeEach(() => resetDb());

describe("isLowStock", () => {
  it("is true only under a set threshold", () => {
    expect(isLowStock({ quantity: 0, minQuantity: 1 })).toBe(true);
    expect(isLowStock({ quantity: 1, minQuantity: 1 })).toBe(false);
    expect(isLowStock({ quantity: 0, minQuantity: null })).toBe(false);
  });
});

describe("mcp tools", () => {
  it("lists the tools", async () => {
    const { result } = await rpc("tools/list", {});
    const names = (result.tools as { name: string }[]).map((tool) => tool.name).sort();
    expect(names).toEqual([
      "due_routines",
      "get_item",
      "list_clothes",
      "list_events",
      "list_items",
      "list_my_proposals",
      "list_outfits",
      "list_places_and_labels",
      "list_routines",
      "propose",
      "upcoming_routines",
    ]);
  });

  it("reads only the token's person's items, and filters low stock", async () => {
    await Effect.runPromise(createItem("u1", { name: "石けん", quantity: 0, minQuantity: 1 }));
    await Effect.runPromise(createItem("u1", { name: "タオル", quantity: 3 }));
    await Effect.runPromise(createItem("u2", { name: "他人の物", quantity: 0, minQuantity: 2 }));

    const all = await call("list_items");
    expect(all.data.map((item: { name: string }) => item.name).sort()).toEqual([
      "タオル",
      "石けん",
    ]);

    const low = await call("list_items", { lowStockOnly: true });
    expect(low.data.map((item: { name: string }) => item.name)).toEqual(["石けん"]);
  });

  it("turns a missing row into a tool error, not a crash", async () => {
    const missing = await call("get_item", { id: "nope" });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("nope");
  });

  it("proposes into the inbox under the client's name and lists only its own proposals", async () => {
    const soap = await Effect.runPromise(createItem("u1", { name: "石けん", quantity: 0 }));
    const made = await call("propose", {
      kind: "restock",
      targetId: soap.id,
      payload: { quantity: 3 },
      reason: "在庫が切れています",
    });
    expect(made.data).toMatchObject({ kind: "restock", status: "pending" });

    const [stored] = await Effect.runPromise(listSuggestions("u1"));
    expect(stored).toMatchObject({
      source: "client-claude",
      sourceName: "Claude",
      targetName: "石けん",
    });

    const other: McpPrincipal = { userId: "u1", clientId: "client-other", clientName: null };
    expect((await call("list_my_proposals", {}, { principal: other })).data).toEqual([]);
    expect((await call("list_my_proposals")).data).toHaveLength(1);
  });

  it("refuses a proposal the inbox would not accept", async () => {
    const bad = await call("propose", { kind: "restock", payload: { quantity: 1 }, reason: "x" });
    expect(bad.isError).toBe(true);
  });

  it("asks for life:propose before proposing with a read-only token", async () => {
    const outcome = await rpc(
      "tools/call",
      {
        name: "propose",
        arguments: { kind: "add_item", payload: { name: "電池" }, reason: "切れそう" },
      },
      { scopes: ["life:read"] },
    );
    expect(outcome).toMatchObject({ status: 403, error: "insufficient_scope" });
    expect(await Effect.runPromise(listSuggestions("u1"))).toEqual([]);
  });

  it("caps the upcoming range", async () => {
    const tooLong = await call("upcoming_routines", { from: "2026-01-01", to: "2026-12-31" });
    expect(tooLong.isError).toBe(true);
  });
});
