/**
 * The query layer against a real SQLite database (see test-db.ts): the actual
 * migrations, foreign keys on, atomic batches. `void/db` and `@schema` are
 * mocked so the modules under test run unchanged.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Effect } from "effect";

// Both specifiers share one module id (see test-db.ts), so one factory serves both.
vi.mock("void/db", async () => (await import("./test-db")).queryModule());
vi.mock("@schema", async () => (await import("./test-db")).queryModule());

import {
  createCategory,
  createItem,
  createLocation,
  createTag,
  disposeItem,
  getItem,
  listClothes,
  listItems,
  setItemTags,
  updateItem,
} from "./inventory";
import {
  createOutfit,
  deleteOutfit,
  getOutfit,
  listOutfits,
  logOutfitWear,
  logWear,
  removeWearLog,
  setOutfitItems,
  wearStats,
} from "./wardrobe";
import {
  createEvent,
  getEvent,
  listEvents,
  setEventOutfits,
  setPacked,
  setPackingList,
  updateEvent,
} from "./schedule";
import { resetDb } from "./test-db";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);
/** The failure of an effect that is expected to fail. */
const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect));

beforeEach(() => resetDb());

describe("items", () => {
  it("creates an item with its clothing row and reads it back", async () => {
    const closet = await run(createLocation("u1", { name: "クローゼット" }));
    const tops = await run(createCategory("u1", { name: "トップス", kind: "clothing" }));

    const item = await run(
      createItem("u1", {
        name: "白シャツ",
        locationId: closet.id,
        categoryId: tops.id,
        price: 5900,
        clothing: { season: "spring_autumn", color: "白", size: "M" },
      }),
    );

    expect(item).toMatchObject({
      name: "白シャツ",
      userId: "u1",
      quantity: 1,
      status: "active",
      locationId: closet.id,
      price: 5900,
      clothing: { season: "spring_autumn", color: "白", size: "M", brand: null },
      tagIds: [],
    });
    expect(await run(getItem("u1", item.id))).toEqual(item);
  });

  it("rejects invalid input", async () => {
    expect(await failure(createItem("u1", { name: "" }))).toMatchObject({ _tag: "InvalidInput" });
    expect(await failure(createItem("u1", { name: "x", purchasedAt: "yesterday" }))).toMatchObject({
      _tag: "InvalidInput",
    });
  });

  it("keeps each user's data apart", async () => {
    const place = await run(createLocation("u1", { name: "寝室" }));
    const item = await run(createItem("u1", { name: "本" }));

    expect(await failure(getItem("u2", item.id))).toMatchObject({
      _tag: "NotFound",
      entity: "item",
    });
    expect(await failure(updateItem("u2", item.id, { name: "x" }))).toMatchObject({
      _tag: "NotFound",
    });
    // u2 may not point its own item at u1's location.
    expect(await failure(createItem("u2", { name: "y", locationId: place.id }))).toMatchObject({
      _tag: "NotFound",
      entity: "location",
    });
    expect(await run(listItems("u2"))).toEqual([]);
  });

  it("updates present fields, clears nulls and upserts clothing", async () => {
    const item = await run(createItem("u1", { name: "コート", price: 100, description: "memo" }));

    const updated = await run(
      updateItem("u1", item.id, { price: null, quantity: 2, clothing: { color: "黒" } }),
    );

    expect(updated).toMatchObject({
      name: "コート",
      price: null,
      description: "memo",
      quantity: 2,
      clothing: { color: "黒", season: null },
    });
    expect(updated.updatedAt >= item.updatedAt).toBe(true);
    // An empty patch is fine.
    expect(await run(updateItem("u1", item.id, {}))).toMatchObject({ name: "コート" });
  });

  it("hides disposed items from the default list but keeps them", async () => {
    const keep = await run(createItem("u1", { name: "keep" }));
    const gone = await run(createItem("u1", { name: "gone" }));
    await run(disposeItem("u1", gone.id));

    expect((await run(listItems("u1"))).map((i) => i.id)).toEqual([keep.id]);
    expect((await run(listItems("u1", { status: "disposed" }))).map((i) => i.id)).toEqual([
      gone.id,
    ]);
    expect(await run(getItem("u1", gone.id))).toMatchObject({ status: "disposed" });
  });

  it("keeps btsu's purchase info, unit and restock level", async () => {
    const item = await run(
      createItem("u1", {
        name: "牛乳",
        quantity: 2,
        unit: "本",
        minQuantity: 1,
        price: 198,
        purchasedAt: "2026-12-01",
        purchaseStore: "近所のスーパー",
      }),
    );
    expect(item).toMatchObject({
      unit: "本",
      minQuantity: 1,
      price: 198,
      priceCurrency: "JPY",
      purchaseStore: "近所のスーパー",
    });
    expect(
      await run(updateItem("u1", item.id, { priceCurrency: "USD", unit: null })),
    ).toMatchObject({
      priceCurrency: "USD",
      unit: null,
    });
  });

  it("holds fields to btsu's and huku's own limits", async () => {
    for (const bad of [
      { name: "x", unit: "" },
      { name: "x", unit: "a".repeat(21) },
      { name: "x", quantity: -1 },
      { name: "x", minQuantity: -1 },
      { name: "x", price: -5 },
      { name: "x", priceCurrency: "yen" },
      { name: "x", purchaseStore: "" },
      { name: "x", clothing: { brand: "" } },
      { name: "x", clothing: { notes: "a".repeat(2001) } },
      { name: "a".repeat(201) },
    ]) {
      expect(await failure(createItem("u1", bad))).toMatchObject({ _tag: "InvalidInput" });
    }
  });

  it("records how and when an item was disposed of", async () => {
    const sold = await run(createItem("u1", { name: "本" }));
    expect(sold).toMatchObject({ disposalReason: null, disposalDate: null });
    const done = await run(disposeItem("u1", sold.id, { reason: "sold", date: "2026-12-05" }));
    expect(done).toMatchObject({
      status: "disposed",
      disposalReason: "sold",
      disposalDate: "2026-12-05",
    });

    // The default is discarded, today.
    const other = await run(createItem("u1", { name: "靴" }));
    const gone = await run(disposeItem("u1", other.id));
    expect(gone.disposalReason).toBe("discarded");
    expect(gone.disposalDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    expect(await failure(disposeItem("u1", other.id, { reason: "stolen" }))).toMatchObject({
      _tag: "InvalidInput",
    });
  });

  it("changes status along btsu's transitions only", async () => {
    const item = await run(createItem("u1", { name: "傘" }));
    expect(item.status).toBe("active");

    expect(await run(updateItem("u1", item.id, { status: "lost" }))).toMatchObject({
      status: "lost",
    });
    expect(await run(updateItem("u1", item.id, { status: "active" }))).toMatchObject({
      status: "active",
    });
    // Same status is a no-op, not an error.
    await run(updateItem("u1", item.id, { status: "active" }));
    // Lending needs a loan record: not a plain edit, in either direction.
    expect(await failure(updateItem("u1", item.id, { status: "lent" }))).toMatchObject({
      _tag: "InvalidInput",
    });
    expect(await failure(createItem("u1", { name: "x", status: "lent" }))).toMatchObject({
      _tag: "InvalidInput",
    });

    // `disposed` is terminal.
    await run(disposeItem("u1", item.id));
    expect(await failure(updateItem("u1", item.id, { status: "active" }))).toMatchObject({
      _tag: "InvalidInput",
    });
    await run(disposeItem("u1", item.id)); // already disposed: still fine
  });

  it("lists clothes: items with clothing details, not disposed", async () => {
    const shirt = await run(createItem("u1", { name: "shirt", clothing: { color: "白" } }));
    const old = await run(createItem("u1", { name: "old", clothing: {} }));
    await run(createItem("u1", { name: "kettle" }));
    await run(createItem("u2", { name: "theirs", clothing: {} }));
    await run(disposeItem("u1", old.id));

    const clothes = await run(listClothes("u1"));

    expect(clothes.map((c) => c.id)).toEqual([shirt.id]);
    expect(clothes[0]).toMatchObject({ name: "shirt", clothing: { color: "白", season: null } });
    expect(clothes[0]?.clothing).not.toHaveProperty("itemId");
  });

  it("filters by location", async () => {
    const a = await run(createLocation("u1", { name: "A" }));
    const b = await run(createLocation("u1", { name: "B", parentId: a.id }));
    const inA = await run(createItem("u1", { name: "in A", locationId: a.id }));
    await run(createItem("u1", { name: "in B", locationId: b.id }));

    expect((await run(listItems("u1", { locationId: a.id }))).map((i) => i.id)).toEqual([inA.id]);
  });

  it("replaces tags and refuses another user's tag", async () => {
    const item = await run(createItem("u1", { name: "x" }));
    const t1 = await run(createTag("u1", { name: "one" }));
    const t2 = await run(createTag("u1", { name: "two" }));
    const foreign = await run(createTag("u2", { name: "theirs" }));

    await run(setItemTags("u1", item.id, [t1.id, t2.id]));
    expect((await run(getItem("u1", item.id))).tagIds.sort()).toEqual([t1.id, t2.id].sort());
    await run(setItemTags("u1", item.id, [t2.id]));
    expect((await run(getItem("u1", item.id))).tagIds).toEqual([t2.id]);

    expect(await failure(setItemTags("u1", item.id, [foreign.id]))).toMatchObject({
      _tag: "NotFound",
      entity: "tag",
    });
    // The failed call changed nothing.
    expect((await run(getItem("u1", item.id))).tagIds).toEqual([t2.id]);
  });
});

describe("outfits and wear logs", () => {
  it("creates, lists and re-assembles an outfit", async () => {
    const shirt = await run(createItem("u1", { name: "shirt" }));
    const pants = await run(createItem("u1", { name: "pants" }));

    const outfit = await run(createOutfit("u1", { name: "休日", itemIds: [shirt.id, pants.id] }));
    expect(outfit.itemIds.sort()).toEqual([shirt.id, pants.id].sort());

    const updated = await run(setOutfitItems("u1", outfit.id, [shirt.id]));
    expect(updated.itemIds).toEqual([shirt.id]);
    expect(await run(listOutfits("u1"))).toEqual([updated]);
    expect(await run(listOutfits("u2"))).toEqual([]);
  });

  it("refuses an outfit that includes another user's item", async () => {
    const theirs = await run(createItem("u2", { name: "theirs" }));

    expect(await failure(createOutfit("u1", { name: "x", itemIds: [theirs.id] }))).toMatchObject({
      _tag: "NotFound",
      entity: "item",
    });
    expect(await run(listOutfits("u1"))).toEqual([]);
  });

  it("counts wears from the logs", async () => {
    const shirt = await run(createItem("u1", { name: "shirt" }));
    const pants = await run(createItem("u1", { name: "pants" }));
    const outfit = await run(createOutfit("u1", { name: "o", itemIds: [shirt.id, pants.id] }));

    await run(logOutfitWear("u1", outfit.id, "2026-12-06"));
    const extra = await run(logWear("u1", { itemId: shirt.id, wornOn: "2026-12-09" }));

    const stats = Object.fromEntries((await run(wearStats("u1"))).map((s) => [s.itemId, s]));
    expect(stats[shirt.id]).toMatchObject({ wearCount: 2, lastWornOn: "2026-12-09" });
    expect(stats[pants.id]).toMatchObject({ wearCount: 1, lastWornOn: "2026-12-06" });

    await run(removeWearLog("u1", extra.id));
    expect((await run(wearStats("u1"))).find((s) => s.itemId === shirt.id)?.wearCount).toBe(1);
    expect(await failure(removeWearLog("u2", extra.id))).toMatchObject({ _tag: "NotFound" });
    expect(await failure(logWear("u1", { itemId: shirt.id, wornOn: "12/06" }))).toMatchObject({
      _tag: "InvalidInput",
    });
  });
});

describe("events", () => {
  it("normalizes times to UTC and lists a range in order", async () => {
    const late = await run(
      createEvent("u1", { title: "late", startsAt: "2026-12-13T12:00:00+09:00" }),
    );
    const early = await run(
      createEvent("u1", { title: "early", startsAt: "2026-12-12T00:00:00Z" }),
    );
    await run(createEvent("u1", { title: "other month", startsAt: "2027-01-05T00:00:00Z" }));

    expect(late.startsAt).toBe("2026-12-13T03:00:00.000Z");
    const december = await run(
      listEvents("u1", { from: "2026-12-01T00:00:00Z", to: "2027-01-01T00:00:00Z" }),
    );
    expect(december.map((e) => e.id)).toEqual([early.id, late.id]);
    expect(await run(listEvents("u2"))).toEqual([]);
  });

  it("rejects bad times and a reversed range", async () => {
    expect(await failure(createEvent("u1", { title: "x", startsAt: "soon" }))).toMatchObject({
      _tag: "InvalidInput",
    });
    expect(
      await failure(
        createEvent("u1", {
          title: "x",
          startsAt: "2026-12-13T10:00:00Z",
          endsAt: "2026-12-13T09:00:00Z",
        }),
      ),
    ).toMatchObject({ _tag: "InvalidInput" });

    const event = await run(createEvent("u1", { title: "x", startsAt: "2026-12-13T10:00:00Z" }));
    // Moving only the end before the existing start is caught too.
    expect(
      await failure(updateEvent("u1", event.id, { endsAt: "2026-12-13T09:00:00Z" })),
    ).toMatchObject({
      _tag: "InvalidInput",
    });
  });

  it("updates fields and clears a nullable one", async () => {
    const event = await run(
      createEvent("u1", { title: "ランチ", startsAt: "2026-12-13T03:00:00Z", place: "渋谷" }),
    );

    const updated = await run(updateEvent("u1", event.id, { place: null, remindBeforeMin: 60 }));

    expect(updated).toMatchObject({ title: "ランチ", place: null, remindBeforeMin: 60 });
    expect(await failure(updateEvent("u2", event.id, { title: "x" }))).toMatchObject({
      _tag: "NotFound",
    });
  });

  it("plans outfits and keeps packed flags when the list changes", async () => {
    const charger = await run(createItem("u1", { name: "charger" }));
    const umbrella = await run(createItem("u1", { name: "umbrella" }));
    const outfit = await run(createOutfit("u1", { name: "o", itemIds: [] }));
    const event = await run(
      createEvent("u1", {
        title: "trip",
        startsAt: "2026-12-20T00:00:00Z",
        outfitIds: [outfit.id],
        itemIds: [charger.id],
      }),
    );
    expect(event).toMatchObject({
      outfitIds: [outfit.id],
      packing: [{ itemId: charger.id, packed: false }],
    });

    await run(setPacked("u1", event.id, charger.id, true));
    const next = await run(setPackingList("u1", event.id, [charger.id, umbrella.id]));
    expect(Object.fromEntries(next.packing.map((p) => [p.itemId, p.packed]))).toEqual({
      [charger.id]: true,
      [umbrella.id]: false,
    });

    const trimmed = await run(setPackingList("u1", event.id, [umbrella.id]));
    expect(trimmed.packing).toEqual([{ itemId: umbrella.id, packed: false }]);
    expect((await run(setPackingList("u1", event.id, []))).packing).toEqual([]);
    expect(await failure(setPacked("u1", event.id, charger.id, true))).toMatchObject({
      _tag: "NotFound",
    });
  });

  it("refuses another user's outfit and cascades when an outfit is deleted", async () => {
    const mine = await run(createOutfit("u1", { name: "mine" }));
    const theirs = await run(createOutfit("u2", { name: "theirs" }));
    const event = await run(
      createEvent("u1", { title: "e", startsAt: "2026-12-20T00:00:00Z", outfitIds: [mine.id] }),
    );

    expect(await failure(setEventOutfits("u1", event.id, [theirs.id]))).toMatchObject({
      _tag: "NotFound",
      entity: "outfit",
    });
    expect((await run(getEvent("u1", event.id))).outfitIds).toEqual([mine.id]);

    await run(deleteOutfit("u1", mine.id));
    expect((await run(getEvent("u1", event.id))).outfitIds).toEqual([]);
    expect(await failure(getOutfit("u1", mine.id))).toMatchObject({ _tag: "NotFound" });
  });
});

describe("D1's 100 bound-parameter limit", () => {
  const many = async (n: number) => {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) ids.push((await run(createItem("u1", { name: `item ${i}` }))).id);
    return ids;
  };

  it("handles a packing list, tags and an outfit of 120 items", async () => {
    const ids = await many(120);
    const event = await run(createEvent("u1", { title: "move", startsAt: "2026-12-20T00:00:00Z" }));

    const packed = await run(setPackingList("u1", event.id, ids));
    expect(packed.packing).toHaveLength(120);
    // Shrinking drops the 20 that are no longer listed, in bounded statements.
    expect((await run(setPackingList("u1", event.id, ids.slice(0, 100)))).packing).toHaveLength(
      100,
    );
    expect((await run(setPackingList("u1", event.id, []))).packing).toHaveLength(0);

    const outfit = await run(createOutfit("u1", { name: "all", itemIds: ids }));
    expect(outfit.itemIds).toHaveLength(120);
    const worn = await run(logOutfitWear("u1", outfit.id, "2026-12-06"));
    expect(worn).toHaveLength(120);

    const tags = [];
    for (let i = 0; i < 101; i++) tags.push((await run(createTag("u1", { name: `t${i}` }))).id);
    expect(await run(setItemTags("u1", ids[0], tags))).toHaveLength(101);
    expect((await run(getItem("u1", ids[0]))).tagIds).toHaveLength(101);
  });

  it("still reports the one id that isn't yours among many", async () => {
    const mine = await many(100);
    const theirs = await run(createItem("u2", { name: "theirs" }));
    const event = await run(createEvent("u1", { title: "x", startsAt: "2026-12-20T00:00:00Z" }));

    expect(await failure(setPackingList("u1", event.id, [...mine, theirs.id]))).toMatchObject({
      _tag: "NotFound",
      id: theirs.id,
    });
  });
});

describe("date-only values", () => {
  it("rejects impossible calendar days but accepts real ones", async () => {
    const item = await run(createItem("u1", { name: "x" }));
    for (const wornOn of ["2026-02-30", "2026-99-99", "2027-02-29", "2026-00-10"]) {
      expect(await failure(logWear("u1", { itemId: item.id, wornOn }))).toMatchObject({
        _tag: "InvalidInput",
      });
    }
    expect(await failure(createItem("u1", { name: "y", purchasedAt: "2026-02-30" }))).toMatchObject(
      {
        _tag: "InvalidInput",
      },
    );
    await run(logWear("u1", { itemId: item.id, wornOn: "2028-02-29" }));
  });
});

describe("status vocabulary", () => {
  it("is btsu's ITEM_STATUSES", async () => {
    const { ITEM_STATUSES } = await import("@utakatakyosui/btsu/models");
    const { items } = await import("@schema");
    expect([...(items.status.enumValues ?? [])]).toEqual([...ITEM_STATUSES]);
  });
});
