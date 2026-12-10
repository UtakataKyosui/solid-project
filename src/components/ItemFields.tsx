import { For } from "solid-js";

import { SEASON_LABELS, SEASONS, EDITABLE_STATUSES, STATUS_LABELS, pathLabel } from "../lib/labels";
import type { Category, Clothing, Item, Location } from "../lib/inventory";
import { Field } from "./Field";
import { Input } from "./ui/input";
import { Select } from "./ui/select";

// The fields the add and edit forms share. Uncontrolled inputs: the form is
// read with FormData on submit (src/lib/item-form.ts), `item` only supplies the
// starting values.
export function ItemFields(props: {
  item?: Item;
  locations: Location[];
  categories: Category[];
  /** Offer the status picker (edit only). */
  withStatus?: boolean;
}) {
  return (
    <>
      <Field label="名前">
        <Input name="name" required defaultValue={props.item?.name ?? ""} />
      </Field>
      <div class="grid grid-cols-2 gap-3">
        <Field label="置き場所">
          <Select name="locationId">
            <option value="">未設定</option>
            <For each={props.locations}>
              {(location) => (
                <option value={location.id} selected={props.item?.locationId === location.id}>
                  {pathLabel(props.locations, location.id)}
                </option>
              )}
            </For>
          </Select>
        </Field>
        <Field label="カテゴリ">
          <Select name="categoryId">
            <option value="">未設定</option>
            <For each={props.categories}>
              {(category) => (
                <option value={category.id} selected={props.item?.categoryId === category.id}>
                  {pathLabel(props.categories, category.id)}
                </option>
              )}
            </For>
          </Select>
        </Field>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <Field label="数量">
          <Input
            name="quantity"
            type="number"
            min="0"
            step="1"
            defaultValue={String(props.item?.quantity ?? 1)}
          />
        </Field>
        <Field label="価格（円）">
          <Input
            name="price"
            type="number"
            min="0"
            step="1"
            defaultValue={String(props.item?.price ?? "")}
          />
        </Field>
        <Field label="購入日">
          <Input name="purchasedAt" type="date" defaultValue={props.item?.purchasedAt ?? ""} />
        </Field>
      </div>
      {props.withStatus && (
        <Field label="状態">
          <Select name="status">
            <For each={EDITABLE_STATUSES}>
              {(status) => (
                <option value={status} selected={props.item?.status === status}>
                  {STATUS_LABELS[status]}
                </option>
              )}
            </For>
          </Select>
        </Field>
      )}
      <Field label="メモ">
        <Input name="notes" defaultValue={props.item?.notes ?? ""} />
      </Field>
    </>
  );
}

export function ClothingFields(props: { clothing?: Clothing | null }) {
  return (
    <>
      <div class="grid grid-cols-2 gap-3">
        <Field label="季節">
          <Select name="season">
            <option value="">未設定</option>
            <For each={SEASONS}>
              {(season) => (
                <option value={season} selected={props.clothing?.season === season}>
                  {SEASON_LABELS[season]}
                </option>
              )}
            </For>
          </Select>
        </Field>
        <Field label="色">
          <Input name="color" defaultValue={props.clothing?.color ?? ""} />
        </Field>
        <Field label="サイズ">
          <Input name="size" defaultValue={props.clothing?.size ?? ""} />
        </Field>
        <Field label="ブランド">
          <Input name="brand" defaultValue={props.clothing?.brand ?? ""} />
        </Field>
      </div>
      <Field label="素材">
        <Input name="material" defaultValue={props.clothing?.material ?? ""} />
      </Field>
      <Field label="お手入れ">
        <Input name="careNote" defaultValue={props.clothing?.careNote ?? ""} />
      </Field>
    </>
  );
}
