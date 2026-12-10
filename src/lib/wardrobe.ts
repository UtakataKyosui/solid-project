// The RPC layer for outfits (コーディネート) and wear logs (着用記録); see
// src/lib/inventory.ts for how these server functions are built and scoped.
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import { runForUser } from "../server/auth";
import {
  createOutfit,
  deleteOutfit,
  listOutfits,
  logOutfitWear,
  logWear,
  wearStats,
} from "../server/wardrobe";

export type { OutfitDetail } from "../server/wardrobe";

export const getOutfits = GET(async () => {
  "use server";
  return runForUser((userId) => listOutfits(userId));
});

/** Wear count and last worn day per item that has been worn. */
export const getWearStats = GET(async () => {
  "use server";
  return runForUser((userId) => wearStats(userId));
});

export async function addOutfit(input: { name: string; notes?: string | null; itemIds: string[] }) {
  "use server";
  await runForUser((userId) => createOutfit(userId, input));
  return reload({ revalidate: ["outfits"] });
}

/** Deleting an outfit also drops it from the events that planned it. */
export async function removeOutfit(id: string) {
  "use server";
  await runForUser((userId) => deleteOutfit(userId, id));
  return reload({ revalidate: ["outfits", "events"] });
}

/** `wornOn` is a `YYYY-MM-DD` day. */
export async function wearItem(input: { itemId: string; wornOn: string }) {
  "use server";
  await runForUser((userId) => logWear(userId, input));
  return reload({ revalidate: ["wear-stats"] });
}

/** Logs every item of the outfit as worn on `wornOn` (`YYYY-MM-DD`). */
export async function wearOutfit(input: { outfitId: string; wornOn: string }) {
  "use server";
  await runForUser((userId) => logOutfitWear(userId, input.outfitId, input.wornOn));
  return reload({ revalidate: ["wear-stats"] });
}
