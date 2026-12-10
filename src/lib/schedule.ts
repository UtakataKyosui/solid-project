// The RPC layer for events (予定): the event itself, the outfits planned for
// it and its packing checklist; see src/lib/inventory.ts for how these server
// functions are built and scoped.
//
// Times cross the wire as ISO-8601 strings (any offset); the server stores them
// in UTC. See src/lib/format.ts for the zone the UI reads and writes them in.
import { reload } from "@solidjs/web";
import { GET } from "@solidjs/web/server-functions";

import { runForUser } from "../server/auth";
import {
  createEvent,
  deleteEvent,
  getEvent as findEvent,
  listEvents,
  setEventOutfits,
  setPacked,
  setPackingList,
  updateEvent,
  type EventRange,
} from "../server/schedule";

export type { EventDetail, Event, EventRange } from "../server/schedule";

export interface NewEventInput {
  title: string;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  place?: string | null;
  notes?: string | null;
  remindBeforeMin?: number | null;
  outfitIds?: string[];
  itemIds?: string[];
}

export type EventPatchInput = Partial<
  Pick<
    NewEventInput,
    "title" | "startsAt" | "endsAt" | "allDay" | "place" | "notes" | "remindBeforeMin"
  >
>;

export const getEvents = GET(async (range?: EventRange) => {
  "use server";
  return runForUser((userId) => listEvents(userId, range));
});

export const getEvent = GET(async (id: string) => {
  "use server";
  return runForUser((userId) => findEvent(userId, id));
});

export async function addEvent(input: NewEventInput) {
  "use server";
  await runForUser((userId) => createEvent(userId, input));
  return reload({ revalidate: ["events"] });
}

export async function editEvent(input: { id: string; patch: EventPatchInput }) {
  "use server";
  await runForUser((userId) => updateEvent(userId, input.id, input.patch));
  return reload({ revalidate: ["events"] });
}

export async function removeEvent(id: string) {
  "use server";
  await runForUser((userId) => deleteEvent(userId, id));
  return reload({ revalidate: ["events"] });
}

/** Replaces the outfits planned for the event. */
export async function planOutfits(input: { eventId: string; outfitIds: string[] }) {
  "use server";
  await runForUser((userId) => setEventOutfits(userId, input.eventId, input.outfitIds));
  return reload({ revalidate: ["events"] });
}

/** Replaces the packing list; items that stay keep their packed flag. */
export async function planPacking(input: { eventId: string; itemIds: string[] }) {
  "use server";
  await runForUser((userId) => setPackingList(userId, input.eventId, input.itemIds));
  return reload({ revalidate: ["events"] });
}

export async function markPacked(input: { eventId: string; itemId: string; packed: boolean }) {
  "use server";
  await runForUser((userId) => setPacked(userId, input.eventId, input.itemId, input.packed));
  return reload({ revalidate: ["events"] });
}
