// Reading `FormData` into the shapes the server functions take. A blank field
// is "not given": `text`/`integer` return `undefined` for it (an add form
// leaves the field out), the `...OrNull` forms return `null` (an edit form
// clears the stored value).

/** A trimmed, non-empty string field, or `undefined`. */
export function text(data: FormData, key: string): string | undefined {
  const value = data.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export const textOrNull = (data: FormData, key: string): string | null => text(data, key) ?? null;

/**
 * A numeric field. Anything that isn't a whole number comes through as `NaN`,
 * which the server's schema rejects with a message — better than dropping the
 * input silently.
 */
export function integer(data: FormData, key: string): number | undefined {
  const value = text(data, key);
  return value === undefined ? undefined : Number(value);
}

export const integerOrNull = (data: FormData, key: string): number | null =>
  integer(data, key) ?? null;

/** Every checked value of a checkbox group. */
export function checked(data: FormData, key: string): string[] {
  return data.getAll(key).filter((value): value is string => typeof value === "string");
}

/**
 * Drops the `undefined` properties. Server function arguments cross the wire
 * as JSON, and the client refuses an argument holding `undefined` (JSON would
 * silently drop it); a blank field is "not given", so leave the key out.
 */
export function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
