// An item form (add or edit) → the server function's input. The two forms
// share their fields; they differ in what a blank field means: on add it is
// left out, on edit it clears the stored value (`null`).
import { compact, integer, integerOrNull, text, textOrNull } from "./forms";
import type { ClothingInput, NewItemInput } from "./inventory";
import { isSeason, isStatus } from "./labels";

type Mode = "add" | "edit";

export function readClothing(data: FormData, mode: Mode): ClothingInput {
  const str = mode === "edit" ? textOrNull : text;
  const season = str(data, "season");
  return compact({
    // Blank clears on edit (`null`); a value that isn't a season is ignored.
    season: isSeason(season) ? season : season === null ? null : undefined,
    color: str(data, "color"),
    size: str(data, "size"),
    brand: str(data, "brand"),
    material: str(data, "material"),
    notes: str(data, "clothingNotes"),
  });
}

export function readItem(data: FormData, mode: Mode): NewItemInput {
  const str = mode === "edit" ? textOrNull : text;
  const num = mode === "edit" ? integerOrNull : integer;
  const status = text(data, "status");
  const isClothing = data.get("isClothing") === "on" || data.get("hasClothing") === "1";
  return compact({
    name: text(data, "name") ?? "",
    description: str(data, "description"),
    locationId: str(data, "locationId"),
    categoryId: str(data, "categoryId"),
    // A blank quantity is never "no quantity": leave it as it was.
    quantity: integer(data, "quantity"),
    unit: str(data, "unit"),
    minQuantity: num(data, "minQuantity"),
    // Only the edit form has a status picker.
    status: isStatus(status) ? status : undefined,
    price: num(data, "price"),
    // Without an amount a currency means nothing, and a blank one is JPY.
    priceCurrency: text(data, "priceCurrency")?.toUpperCase(),
    purchasedAt: str(data, "purchasedAt"),
    purchaseStore: str(data, "purchaseStore"),
    ...(isClothing && { clothing: readClothing(data, mode) }),
  });
}
