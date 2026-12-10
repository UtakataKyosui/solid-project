import { type JSX } from "@solidjs/web";

// A label wrapped around its control, so the two are tied without ids.
export function Field(props: { label: string; class?: string; children: JSX.Element }) {
  return (
    <label class={`grid gap-1.5 text-sm font-medium ${props.class ?? ""}`}>
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}
