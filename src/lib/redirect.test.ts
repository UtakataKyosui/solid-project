import { describe, expect, it } from "vite-plus/test";

import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps same-origin paths, with search and hash", () => {
    expect(safeRedirect("/items")).toBe("/items");
    expect(safeRedirect("/items?q=a#top")).toBe("/items?q=a#top");
  });

  it("falls back to / for anything else", () => {
    for (const bad of [
      undefined,
      1,
      "",
      "items",
      "//evil.test",
      "/\\evil.test",
      "https://evil.test",
      "/\t/evil.test",
      "/\n/evil.test",
    ]) {
      expect(safeRedirect(bad)).toBe("/");
    }
  });
});
