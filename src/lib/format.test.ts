import { describe, expect, it } from "vite-plus/test";

import { dayOf, formatDateTime, fromDateTimeInput, startOfDay, toDateTimeInput } from "./format";

describe("format (Asia/Tokyo)", () => {
  it("reads an instant's day in the app's zone, not UTC's", () => {
    // 20:00 UTC is already the next day in Tokyo.
    expect(dayOf("2026-12-12T20:00:00Z")).toBe("2026-12-13");
    expect(dayOf("2026-12-12T14:59:00Z")).toBe("2026-12-12");
  });

  it("round-trips a datetime-local value through the app's offset", () => {
    const iso = fromDateTimeInput("2026-12-13T12:00");
    expect(iso).toBe("2026-12-13T12:00:00+09:00");
    expect(new Date(iso).toISOString()).toBe("2026-12-13T03:00:00.000Z");
    expect(toDateTimeInput("2026-12-13T03:00:00.000Z")).toBe("2026-12-13T12:00");
  });

  it("formats for lists", () => {
    expect(formatDateTime("2026-12-13T03:00:00.000Z")).toBe("2026/12/13(日) 12:00");
    expect(formatDateTime("2026-12-13T03:00:00.000Z", true)).toBe("2026/12/13(日)");
  });

  it("starts a day at midnight in the app's zone", () => {
    expect(new Date(startOfDay("2026-12-13")).toISOString()).toBe("2026-12-12T15:00:00.000Z");
  });
});
