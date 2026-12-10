// The RPC layer for things (物) and clothes (服): locations, categories and
// items. Plain server functions ('use server'), like src/lib/users.ts — the
// reads are wrapped into TanStack Query options in src/lib/queries.ts, the
// mutations are called through useMutation.
//
// Every function runs for the signed-in user (src/server/auth.ts); the query
// layer scopes each row by that id and checks ownership of the ids it is
// given. A mutation names the query keys it changes with
// `reload({ revalidate })`, so the single-flight response refreshes them.
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import { runForUser } from "../server/auth";
import {
  createCategory,
  createItem,
  createLocation,
  disposeItem,
  getItem as findItem,
  listCategories,
  listClothes,
  listItems,
  listLocations,
  updateItem,
  type ItemFilter,
} from "../server/inventory";

export type {
  Category,
  Clothing,
  Item,
  ItemDetail,
  ItemFilter,
  Location,
} from "../server/inventory";

import type { ItemStatus } from "@utakatakyosui/btsu/models";
import type { DisposalReason } from "@utakatakyosui/huku";

export type { DisposalReason, ItemStatus };
export type Season = "spring_autumn" | "summer" | "winter" | "all";

export interface ClothingInput {
  season?: Season | null;
  color?: string | null;
  size?: string | null;
  brand?: string | null;
  material?: string | null;
  notes?: string | null;
}

export interface NewItemInput {
  name: string;
  categoryId?: string | null;
  locationId?: string | null;
  description?: string | null;
  quantity?: number;
  /** "pack", "本": 1..20 characters. */
  unit?: string | null;
  /** Restock below this. */
  minQuantity?: number | null;
  status?: ItemStatus;
  /** In the currency's minor units (JPY 1500 is 1500). */
  price?: number | null;
  /** ISO 4217, `JPY` unless given. */
  priceCurrency?: string;
  /** `YYYY-MM-DD` */
  purchasedAt?: string | null;
  purchaseStore?: string | null;
  clothing?: ClothingInput;
}

/** Fields that are present change; `null` clears a nullable one. */
export type ItemPatchInput = Partial<NewItemInput>;

export const getItems = GET(async (filter?: ItemFilter) => {
  "use server";
  return runForUser((userId) => listItems(userId, filter));
});

export const getItem = GET(async (id: string) => {
  "use server";
  return runForUser((userId) => findItem(userId, id));
});

/** The items that are clothes (have clothing details), not discarded. */
export const getClothes = GET(async () => {
  "use server";
  return runForUser((userId) => listClothes(userId));
});

export const getLocations = GET(async () => {
  "use server";
  return runForUser((userId) => listLocations(userId));
});

export const getCategories = GET(async () => {
  "use server";
  return runForUser((userId) => listCategories(userId));
});

export async function addItem(input: NewItemInput) {
  "use server";
  await runForUser((userId) => createItem(userId, input));
  return reload({ revalidate: ["items"] });
}

export async function editItem(input: { id: string; patch: ItemPatchInput }) {
  "use server";
  await runForUser((userId) => updateItem(userId, input.id, input.patch));
  return reload({ revalidate: ["items"] });
}

/**
 * The soft delete: the item stays for history but leaves the default lists,
 * with why and when it left (`discarded` and today by default).
 */
export async function disposeItemById(input: {
  id: string;
  reason?: DisposalReason;
  /** `YYYY-MM-DD` */
  date?: string;
}) {
  "use server";
  await runForUser((userId) =>
    disposeItem(userId, input.id, { reason: input.reason, date: input.date }),
  );
  return reload({ revalidate: ["items"] });
}

export async function addLocation(input: { name: string; parentId?: string | null }) {
  "use server";
  await runForUser((userId) => createLocation(userId, input));
  return reload({ revalidate: ["locations"] });
}

export async function addCategory(input: {
  name: string;
  kind: "item" | "clothing";
  parentId?: string | null;
}) {
  "use server";
  await runForUser((userId) => createCategory(userId, input));
  return reload({ revalidate: ["categories"] });
}
