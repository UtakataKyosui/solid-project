import { describe, expect, it } from "vite-plus/test";

import { checked, compact, integer, integerOrNull, text, textOrNull } from "./forms";

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("forms", () => {
  it("treats blank text as not given", () => {
    const data = form([
      ["a", "  hello "],
      ["b", "   "],
    ]);
    expect(text(data, "a")).toBe("hello");
    expect(text(data, "b")).toBeUndefined();
    expect(text(data, "missing")).toBeUndefined();
    expect(textOrNull(data, "b")).toBeNull();
    expect(textOrNull(data, "a")).toBe("hello");
  });

  it("reads numbers, passing bad input on as NaN for the server to reject", () => {
    const data = form([
      ["n", " 12 "],
      ["bad", "twelve"],
      ["blank", ""],
    ]);
    expect(integer(data, "n")).toBe(12);
    expect(integer(data, "bad")).toBeNaN();
    expect(integer(data, "blank")).toBeUndefined();
    expect(integerOrNull(data, "blank")).toBeNull();
    expect(integerOrNull(data, "n")).toBe(12);
  });

  it("collects every checked box", () => {
    const data = form([
      ["ids", "a"],
      ["ids", "b"],
      ["other", "x"],
    ]);
    expect(checked(data, "ids")).toEqual(["a", "b"]);
    expect(checked(data, "none")).toEqual([]);
  });
});

describe("compact", () => {
  it("drops undefined properties but keeps null and falsy values", () => {
    expect(compact({ a: undefined, b: null, c: 0, d: "", e: false, f: "x" })).toEqual({
      b: null,
      c: 0,
      d: "",
      e: false,
      f: "x",
    });
    expect(compact({ a: undefined })).not.toHaveProperty("a");
  });
});
