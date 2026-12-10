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
  discardItem,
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

export type { ItemStatus };
export type Season = "spring_autumn" | "summer" | "winter" | "all";

export interface ClothingInput {
  season?: Season | null;
  color?: string | null;
  size?: string | null;
  brand?: string | null;
  material?: string | null;
  careNote?: string | null;
}

export interface NewItemInput {
  name: string;
  categoryId?: string | null;
  locationId?: string | null;
  quantity?: number;
  status?: ItemStatus;
  price?: number | null;
  /** `YYYY-MM-DD` */
  purchasedAt?: string | null;
  notes?: string | null;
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

/** The soft delete: the item stays for history but leaves the default lists. */
export async function discardItemById(id: string) {
  "use server";
  await runForUser((userId) => discardItem(userId, id));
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
