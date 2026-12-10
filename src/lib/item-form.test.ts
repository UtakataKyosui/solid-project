import { describe, expect, it } from "vite-plus/test";

import { readItem } from "./item-form";
import { pathLabel } from "./labels";

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
};

describe("readItem", () => {
  it("leaves blank fields out on add", () => {
    const input = readItem(form({ name: " 本 ", locationId: "", quantity: "2", price: "" }), "add");
    expect(input).toMatchObject({ name: "本", quantity: 2 });
    expect(input.locationId).toBeUndefined();
    expect(input.price).toBeUndefined();
    expect(input).not.toHaveProperty("clothing");
  });

  it("clears blank fields with null on edit, but never the quantity", () => {
    const input = readItem(
      form({ name: "本", locationId: "", price: "", description: "", quantity: "" }),
      "edit",
    );
    expect(input).toMatchObject({ locationId: null, price: null, description: null });
    expect(input.quantity).toBeUndefined();
  });

  it("reads purchase info, unit and restock level, upper-casing the currency", () => {
    const input = readItem(
      form({
        name: "牛乳",
        unit: "本",
        minQuantity: "1",
        price: "198",
        priceCurrency: "jpy",
        purchaseStore: "スーパー",
      }),
      "add",
    );
    expect(input).toMatchObject({
      unit: "本",
      minQuantity: 1,
      price: 198,
      priceCurrency: "JPY",
      purchaseStore: "スーパー",
    });
    const edit = readItem(
      form({ name: "牛乳", unit: "", minQuantity: "", purchaseStore: "" }),
      "edit",
    );
    expect(edit).toMatchObject({ unit: null, minQuantity: null, purchaseStore: null });
    expect(edit).not.toHaveProperty("priceCurrency");
  });

  it("reads the status picker, ignoring a value that isn't a status", () => {
    expect(readItem(form({ name: "x", status: "lent" }), "edit").status).toBe("lent");
    expect(readItem(form({ name: "x", status: "gone" }), "edit").status).toBeUndefined();
    expect(readItem(form({ name: "x" }), "add").status).toBeUndefined();
  });

  it("reads clothing details when asked for, ignoring a season that isn't one", () => {
    const add = readItem(
      form({ name: "x", isClothing: "on", season: "summer", color: "白" }),
      "add",
    );
    expect(add.clothing).toMatchObject({ season: "summer", color: "白" });
    expect(add.clothing?.size).toBeUndefined();

    const edit = readItem(
      form({ name: "x", hasClothing: "1", season: "monsoon", size: "" }),
      "edit",
    );
    expect(edit.clothing?.season).toBeUndefined();
    expect(edit.clothing?.size).toBeNull();
  });
});

describe("pathLabel", () => {
  const nodes = [
    { id: "a", parentId: null, name: "寝室" },
    { id: "b", parentId: "a", name: "クローゼット" },
    { id: "loop1", parentId: "loop2", name: "x" },
    { id: "loop2", parentId: "loop1", name: "y" },
  ];
  it("joins the ancestors and survives a cycle", () => {
    expect(pathLabel(nodes, "b")).toBe("寝室 › クローゼット");
    expect(pathLabel(nodes, "a")).toBe("寝室");
    expect(pathLabel(nodes, null)).toBe("");
    expect(pathLabel(nodes, "gone")).toBe("");
    expect(pathLabel(nodes, "loop1")).toBe("y › x");
  });
});
