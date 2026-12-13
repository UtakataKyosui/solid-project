/**
 * The suggestion inbox against the real SQLite stand-in (see test-db.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Effect } from "effect";

vi.mock("void/db", async () => (await import("./test-db")).queryModule());
vi.mock("@schema", async () => (await import("./test-db")).queryModule());

import { createItem, getItem, listItems } from "./inventory";
import { listRoutines } from "./routines";
import {
  MAX_PENDING,
  acceptSuggestion,
  createSuggestion,
  dismissSuggestion,
  getSuggestion,
  listSuggestions,
} from "./suggestions";
import { listOutfits } from "./wardrobe";
import { beforeNextStatement, execRaw, resetDb } from "./test-db";

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);
const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect));

const claude = { id: "client-claude", name: "Claude" };
const chat = { id: "chat" };

beforeEach(() => resetDb());

describe("suggestions", () => {
  it("stores a proposal as pending without changing anything", async () => {
    const suggestion = await run(
      createSuggestion("u1", claude, {
        kind: "add_item",
        payload: { name: "トイレットペーパー", quantity: 12 },
        reason: "定期的に買っているのに登録がない",
      }),
    );

    expect(suggestion).toMatchObject({
      kind: "add_item",
      status: "pending",
      source: "client-claude",
      sourceName: "Claude",
      payload: { name: "トイレットペーパー", quantity: 12 },
      targetId: null,
      resultId: null,
    });
    expect(await run(listItems("u1"))).toEqual([]);
  });

  it("accepts once: creates the item and records it", async () => {
    const proposed = await run(
      createSuggestion("u1", claude, {
        kind: "add_item",
        payload: { name: "洗剤", quantity: 2 },
        reason: "在庫管理したい",
      }),
    );

    const accepted = await run(acceptSuggestion("u1", proposed.id));
    expect(accepted.status).toBe("accepted");
    expect(accepted.resolvedAt).not.toBeNull();
    const item = await run(getItem("u1", accepted.resultId!));
    expect(item).toMatchObject({ name: "洗剤", quantity: 2 });

    const again = await failure(acceptSuggestion("u1", proposed.id));
    expect(again._tag).toBe("SuggestionResolved");
    expect(await run(listItems("u1"))).toHaveLength(1);
  });

  it("stays accepted when the change landed but the read after it failed", async () => {
    const proposed = await run(
      createSuggestion("u1", claude, {
        kind: "add_item",
        payload: { name: "洗剤", quantity: 2 },
        reason: "在庫管理したい",
      }),
    );
    // The insert commits; the read-back that follows it fails.
    beforeNextStatement(/^insert into "items"/, () =>
      beforeNextStatement(/from "items"/, () => {
        throw new Error("network error");
      }),
    );

    const accepted = await run(acceptSuggestion("u1", proposed.id));
    expect(accepted).toMatchObject({ status: "accepted", resultId: proposed.id });
    expect((await failure(acceptSuggestion("u1", proposed.id)))._tag).toBe("SuggestionResolved");
    expect(await run(listItems("u1"))).toHaveLength(1);
  });

  it("releases a discard that would change the reason when the change did not land", async () => {
    const soap = await run(createItem("u1", { name: "石けん", quantity: 1 }));
    await run(
      acceptSuggestion(
        "u1",
        (
          await run(
            createSuggestion("u1", chat, {
              kind: "discard",
              targetId: soap.id,
              payload: { reason: "discarded" },
              reason: "古い",
            }),
          )
        ).id,
      ),
    );
    const regive = await run(
      createSuggestion("u1", chat, {
        kind: "discard",
        targetId: soap.id,
        payload: { reason: "given" },
        reason: "実は譲った",
      }),
    );
    beforeNextStatement(/^update "items"/, () => {
      throw new Error("network error");
    });

    await failure(acceptSuggestion("u1", regive.id));
    expect(await run(getSuggestion("u1", regive.id))).toMatchObject({ status: "pending" });
    expect((await run(getItem("u1", soap.id))).disposalReason).toBe("discarded");

    await run(acceptSuggestion("u1", regive.id));
    expect((await run(getItem("u1", soap.id))).disposalReason).toBe("given");
  });

  it("restocks and discards an owned item, and refuses someone else's", async () => {
    const soap = await run(createItem("u1", { name: "石けん", quantity: 0, minQuantity: 1 }));
    const restock = await run(
      createSuggestion("u1", chat, {
        kind: "restock",
        targetId: soap.id,
        payload: { quantity: 3 },
        reason: "在庫が0",
      }),
    );
    expect(restock.targetName).toBe("石けん");
    await run(acceptSuggestion("u1", restock.id));
    expect((await run(getItem("u1", soap.id))).quantity).toBe(3);

    const discard = await run(
      createSuggestion("u1", chat, {
        kind: "discard",
        targetId: soap.id,
        payload: { reason: "given" },
        reason: "使っていない",
      }),
    );
    await run(acceptSuggestion("u1", discard.id));
    expect(await run(getItem("u1", soap.id))).toMatchObject({
      status: "disposed",
      disposalReason: "given",
    });

    const foreign = await failure(
      createSuggestion("u2", chat, {
        kind: "restock",
        targetId: soap.id,
        payload: { quantity: 1 },
        reason: "x",
      }),
    );
    expect(foreign._tag).toBe("NotFound");
  });

  it("adds an outfit and a routine", async () => {
    const shirt = await run(createItem("u1", { name: "白シャツ" }));
    const outfit = await run(
      createSuggestion("u1", claude, {
        kind: "add_outfit",
        payload: { name: "通勤", itemIds: [shirt.id] },
        reason: "よく一緒に着ている",
      }),
    );
    const routine = await run(
      createSuggestion("u1", claude, {
        kind: "add_routine",
        payload: {
          title: "シーツ洗濯",
          schedule: {
            startDate: "2026-12-19",
            timeZone: "Asia/Tokyo",
            recurrence: { frequency: "weekly", interval: 1, weekdays: [6] },
          },
        },
        reason: "毎週末にやっている",
      }),
    );

    await run(acceptSuggestion("u1", outfit.id));
    await run(acceptSuggestion("u1", routine.id));
    expect((await run(listOutfits("u1"))).map((o) => o.name)).toEqual(["通勤"]);
    expect((await run(listRoutines("u1"))).map((r) => r.title)).toEqual(["シーツ洗濯"]);
  });

  it("puts a suggestion back to pending when its change fails", async () => {
    const proposed = await run(
      createSuggestion("u1", claude, {
        kind: "add_routine",
        payload: { title: "壊れた予定", schedule: { startDate: "2026-12-19" } },
        reason: "x",
      }),
    );
    const error = await failure(acceptSuggestion("u1", proposed.id));
    expect(error._tag).toBe("InvalidInput");
    expect((await run(getSuggestion("u1", proposed.id))).status).toBe("pending");

    await run(dismissSuggestion("u1", proposed.id));
    expect((await run(getSuggestion("u1", proposed.id))).status).toBe("dismissed");
  });

  it("lists a page whose suggestions name more items than D1 binds at once", async () => {
    const proposeRestocks = async (count: number) => {
      for (let n = 0; n < count; n++) {
        const item = await run(createItem("u1", { name: `item ${n}`, quantity: 0 }));
        await run(
          createSuggestion("u1", claude, {
            kind: "restock",
            targetId: item.id,
            payload: { quantity: 1 },
            reason: "切れている",
          }),
        );
      }
    };
    await proposeRestocks(MAX_PENDING);
    for (const suggestion of await run(listSuggestions("u1", { status: "pending" }))) {
      await run(dismissSuggestion("u1", suggestion.id));
    }
    await proposeRestocks(MAX_PENDING);

    const page = await run(listSuggestions("u1", { limit: 100 }));
    expect(page).toHaveLength(100);
    expect(page.every((suggestion) => suggestion.targetName?.startsWith("item "))).toBe(true);
  });

  it("keeps the pending cap when another proposal lands at the same moment", async () => {
    const propose = (name: string) =>
      createSuggestion("u1", claude, { kind: "add_item", payload: { name }, reason: "x" });
    for (let i = 0; i < MAX_PENDING - 1; i++) await run(propose(`物${i}`));
    // Another agent's proposal lands just before this one is written.
    beforeNextStatement(/^insert into "suggestions"/, () =>
      execRaw(
        `INSERT INTO suggestions (id, user_id, kind, payload, reason, source, status, created_at)
         VALUES ('other', 'u1', 'add_item', '{"name":"同時"}', 'x', 'client-other', 'pending', '0')`,
      ),
    );

    expect((await failure(propose("あふれる")))._tag).toBe("InvalidInput");
    expect(await run(listSuggestions("u1", { status: "pending", limit: 100 }))).toHaveLength(
      MAX_PENDING,
    );
    // Room again once one is resolved.
    await run(dismissSuggestion("u1", "other"));
    expect((await run(propose("入る"))).status).toBe("pending");
  });

  it("refuses a malformed proposal", async () => {
    const noName = await failure(
      createSuggestion("u1", claude, { kind: "add_item", payload: {}, reason: "x" }),
    );
    expect(noName._tag).toBe("InvalidInput");
    const noTarget = await failure(
      createSuggestion("u1", claude, { kind: "restock", payload: { quantity: 1 }, reason: "x" }),
    );
    expect(noTarget._tag).toBe("InvalidInput");
    const tooLong = await failure(
      createSuggestion("u1", claude, {
        kind: "add_item",
        payload: { name: "x", description: "あ".repeat(5000) },
        reason: "x",
      }),
    );
    expect(tooLong._tag).toBe("InvalidInput");
  });

  it("lists by status and source, per user, and caps the pending count", async () => {
    for (let i = 0; i < MAX_PENDING; i++) {
      await run(
        createSuggestion("u1", i % 2 ? claude : chat, {
          kind: "add_item",
          payload: { name: `物${i}` },
          reason: "x",
        }),
      );
    }
    const full = await failure(
      createSuggestion("u1", claude, {
        kind: "add_item",
        payload: { name: "多すぎ" },
        reason: "x",
      }),
    );
    expect(full._tag).toBe("InvalidInput");

    expect(await run(listSuggestions("u1", { source: "client-claude", limit: 100 }))).toHaveLength(
      MAX_PENDING / 2,
    );
    expect(await run(listSuggestions("u2"))).toEqual([]);
    expect(
      (await failure(getSuggestion("u2", (await run(listSuggestions("u1")))[0]!.id)))._tag,
    ).toBe("NotFound");
  });
});
