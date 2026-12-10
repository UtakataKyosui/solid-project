// Dates in the UI. Timestamps are stored as UTC ISO strings (see
// src/server/schedule.ts); people read and type them in one fixed zone.
//
// The zone is fixed, not the viewer's: the server renders the first paint, and
// a page formatted in the server's zone then re-rendered in the browser's would
// hydrate with different text. Change APP_TIME_ZONE (and OFFSET with it) to
// move the whole app.
export const APP_TIME_ZONE = "Asia/Tokyo";
/** The UTC offset of APP_TIME_ZONE (no daylight saving there). */
const OFFSET = "+09:00";

const parts = (date: Date, options: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, hourCycle: "h23", ...options })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );

/** `YYYY-MM-DD` of an instant, in the app's zone. */
export function dayOf(instant: string | Date): string {
  const p = parts(typeof instant === "string" ? new Date(instant) : instant, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return `${p.year}-${p.month}-${p.day}`;
}

/** Today's date in the app's zone — read it inside a handler, not while rendering. */
export const today = () => dayOf(new Date());

/** `2026/12/13(日) 12:00`, for lists. */
export function formatDateTime(iso: string, allDay = false): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("ja-JP", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).format(date);
  if (allDay) return day;
  const p = parts(date, { hour: "2-digit", minute: "2-digit" });
  return `${day} ${p.hour}:${p.minute}`;
}

/** A UTC ISO string as the value of an `<input type="datetime-local">`. */
export function toDateTimeInput(iso: string): string {
  const p = parts(new Date(iso), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * The value of an `<input type="datetime-local">` (`2026-12-13T12:00`) as an
 * ISO string with the app's offset; the server normalizes it to UTC.
 */
export function fromDateTimeInput(value: string): string {
  return `${value}:00${OFFSET}`;
}

/** The start of a `YYYY-MM-DD` day in the app's zone, as an ISO string with its offset. */
export const startOfDay = (day: string) => `${day}T00:00:00${OFFSET}`;
