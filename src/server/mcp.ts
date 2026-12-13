// The MCP server an agent reaches at /mcp (see routes/mcp.ts): read tools over
// the person's things, clothes, events and routines, and one write tool,
// `propose`, that only puts a suggestion in their inbox (/suggestions). Nothing
// an agent sends changes their data until they accept it in the app.
//
// One McpServer is built per request for the person and client the access
// token names. Each tool asks for its OAuth scope through `requireScopes`, so a
// token granted only `life:read` gets an `insufficient_scope` challenge on
// `propose` instead of a silent failure.
import "server-only";
import { McpServer, requireScopes, type CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import * as z from "zod";
import type { McpScope } from "../lib/mcp-scopes";
import {
  getItem,
  listCategories,
  listClothes,
  listItems,
  listLocations,
  listTags,
} from "./inventory";
import { dueRoutines, listRoutines, upcomingRoutines } from "./routines";
import { listEvents } from "./schedule";
import { createSuggestion, listSuggestions } from "./suggestions";
import { listOutfits, wearStats } from "./wardrobe";

/** Who the token belongs to, and which client holds it. */
export interface McpPrincipal {
  userId: string;
  clientId: string;
  clientName: string | null;
}

/** The longest range `upcoming_routines` expands, so one call stays cheap. */
export const MAX_UPCOMING_DAYS = 92;
const DAY_MS = 24 * 60 * 60 * 1000;

const text = (data: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
});

const failed = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: "text", text: message }],
});

/** Runs a query-layer Effect as a tool call: its value as JSON, its failure as a tool error. */
export const respond = <A, E extends { message: string }>(
  effect: Effect.Effect<A, E>,
): Promise<CallToolResult> =>
  Effect.runPromise(
    Effect.match(effect, {
      onSuccess: text,
      onFailure: (error) => failed(error.message),
    }),
  );

/** An item is low when it has a restock threshold and its quantity is under it. */
export const isLowStock = (item: { quantity: number; minQuantity: number | null }) =>
  item.minQuantity !== null && item.quantity < item.minQuantity;

const scope = (name: McpScope) => requireScopes(name);
const read = { readOnlyHint: true, openWorldHint: false } as const;

const ItemStatus = z.enum(["active", "lent", "lost", "disposed", "archived"]);
const Instant = z
  .string()
  .describe("An ISO 8601 date or date-time, e.g. 2026-12-13 or 2026-12-13T09:00:00+09:00");

export function buildMcpServer(principal: McpPrincipal): McpServer {
  const { userId } = principal;
  const server = new McpServer(
    { name: "solid-project", version: "0.1.0" },
    {
      instructions:
        "Household inventory, wardrobe, events and recurring chores (routines) for one person. " +
        "Read with the list_* tools. To suggest a change, call `propose`: it only adds a " +
        "suggestion to the person's inbox, and nothing changes until they accept it in the app. " +
        "Data is mostly in Japanese; write reasons in the person's language.",
    },
  );

  server.registerTool(
    "list_items",
    {
      title: "List items",
      description:
        "The person's things (持ち物), newest change first. Disposed items are left out unless " +
        "status is 'disposed'. lowStockOnly keeps items whose quantity is below their restock threshold.",
      inputSchema: z.object({
        status: ItemStatus.optional(),
        categoryId: z.string().optional(),
        locationId: z.string().optional(),
        lowStockOnly: z.boolean().optional(),
      }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    ({ lowStockOnly, ...filter }) =>
      respond(
        listItems(userId, filter).pipe(
          Effect.map((items) => (lowStockOnly ? items.filter(isLowStock) : items)),
        ),
      ),
  );

  server.registerTool(
    "get_item",
    {
      title: "Get an item",
      description: "One item with its clothing details (if it is clothing) and tag ids.",
      inputSchema: z.object({ id: z.string() }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    ({ id }) => respond(getItem(userId, id)),
  );

  server.registerTool(
    "list_places_and_labels",
    {
      title: "List locations, categories and tags",
      description: "The names behind the locationId, categoryId and tag ids that items carry.",
      inputSchema: z.object({}),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    () =>
      respond(
        Effect.all({
          locations: listLocations(userId),
          categories: listCategories(userId),
          tags: listTags(userId),
        }),
      ),
  );

  server.registerTool(
    "list_clothes",
    {
      title: "List clothes",
      description:
        "Clothing items (服) with season, colour and size, plus how often each was worn " +
        "(wearCount) and when last (lastWornOn). Disposed clothes are left out.",
      inputSchema: z.object({}),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    () =>
      respond(
        Effect.all([listClothes(userId), wearStats(userId)]).pipe(
          Effect.map(([clothes, stats]) => {
            const worn = new Map(stats.map((stat) => [stat.itemId, stat]));
            return clothes.map((item) => ({
              ...item,
              wearCount: worn.get(item.id)?.wearCount ?? 0,
              lastWornOn: worn.get(item.id)?.lastWornOn ?? null,
            }));
          }),
        ),
      ),
  );

  server.registerTool(
    "list_outfits",
    {
      title: "List outfits",
      description: "Saved outfits (コーデ) with the item ids in each.",
      inputSchema: z.object({}),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    () => respond(listOutfits(userId)),
  );

  server.registerTool(
    "list_events",
    {
      title: "List events",
      description:
        "Events (予定) starting in [from, to), earliest first. Both bounds are optional.",
      inputSchema: z.object({ from: Instant.optional(), to: Instant.optional() }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    (range) => respond(listEvents(userId, range)),
  );

  server.registerTool(
    "list_routines",
    {
      title: "List routines",
      description:
        "Recurring chores (定期タスク) with their schedule and next due date. Without status, " +
        "every routine that is not archived.",
      inputSchema: z.object({ status: z.enum(["active", "paused", "archived"]).optional() }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    (filter) => respond(listRoutines(userId, filter)),
  );

  server.registerTool(
    "due_routines",
    {
      title: "Routines due now",
      description:
        "Active routines whose next occurrence is at or before `at` (default: now), overdue ones included.",
      inputSchema: z.object({ at: Instant.optional() }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    ({ at }) => respond(dueRoutines(userId, at)),
  );

  server.registerTool(
    "upcoming_routines",
    {
      title: "Upcoming routine occurrences",
      description: `Every open occurrence of the active routines in [from, to), in time order. At most ${MAX_UPCOMING_DAYS} days.`,
      inputSchema: z.object({ from: Instant, to: Instant }),
      annotations: read,
      scopeChallenge: scope("life:read"),
    },
    (range) => {
      const span = Date.parse(range.to) - Date.parse(range.from);
      if (span > MAX_UPCOMING_DAYS * DAY_MS) {
        return failed(`The range is longer than ${MAX_UPCOMING_DAYS} days; ask for a shorter one.`);
      }
      return respond(upcomingRoutines(userId, range));
    },
  );

  server.registerTool(
    "propose",
    {
      title: "Propose a change",
      description:
        "Adds one suggestion to the person's inbox; it changes nothing by itself, and they accept " +
        "or dismiss it in the app. kinds and payloads: add_item {name, quantity?, unit?, ...}; " +
        "restock {quantity} with targetId = the item's id; discard {reason?, date?} with targetId; " +
        "add_outfit {name, itemIds?}; add_routine {title, schedule}. reason says why, in one or " +
        "two sentences the person will read. The inbox holds at most 50 pending suggestions.",
      inputSchema: z.object({
        kind: z.enum(["add_item", "restock", "discard", "add_outfit", "add_routine"]),
        targetId: z.string().optional(),
        payload: z.record(z.string(), z.unknown()),
        reason: z.string().min(1).max(500),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      scopeChallenge: scope("life:propose"),
    },
    (input) =>
      respond(
        createSuggestion(
          userId,
          { id: principal.clientId, name: principal.clientName },
          input,
        ).pipe(Effect.map(({ id, kind, status }) => ({ id, kind, status }))),
      ),
  );

  server.registerTool(
    "list_my_proposals",
    {
      title: "List my proposals",
      description:
        "Suggestions this client made, newest first, with whether the person accepted or " +
        "dismissed them. Check it before proposing the same thing twice.",
      inputSchema: z.object({
        status: z.enum(["pending", "accepted", "dismissed"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      annotations: read,
      scopeChallenge: scope("life:propose"),
    },
    (filter) => respond(listSuggestions(userId, { ...filter, source: principal.clientId })),
  );

  return server;
}
