// The RPC layer for the suggestion inbox (提案): what agents proposed, and the
// person's accept or dismiss; see src/lib/inventory.ts for how these server
// functions are built and scoped. Agents propose through the MCP endpoint or
// the in-app chat, not through these functions.
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import { runForUser } from "../server/auth";
import {
  acceptSuggestion,
  dismissSuggestion,
  listSuggestions,
  type SuggestionFilter,
} from "../server/suggestions";

export type {
  Suggestion,
  SuggestionFilter,
  SuggestionKind,
  SuggestionStatus,
} from "../server/suggestions";

export const getSuggestions = GET(async (filter?: SuggestionFilter) => {
  "use server";
  return runForUser((userId) => listSuggestions(userId, filter));
});

/**
 * Applies the suggestion. It may add or change an item, an outfit or a
 * routine, so those lists are refreshed with the inbox.
 */
export async function accept(id: string) {
  "use server";
  await runForUser((userId) => acceptSuggestion(userId, id));
  return reload({ revalidate: ["suggestions", "items", "outfits", "routines"] });
}

export async function dismiss(id: string) {
  "use server";
  await runForUser((userId) => dismissSuggestion(userId, id));
  return reload({ revalidate: ["suggestions"] });
}
