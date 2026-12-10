import { createSignal } from "solid-js";

import { buttonVariants } from "./ui/button";

// A plain <button> styled with the Solid UI variants: the wrapped <Button>
// adds a props-merge scope, which would break this component's one-rerun
// budget (see Counter.test.tsx).
export default function Counter() {
  const [count, setCount] = createSignal(0);
  return (
    <button class={buttonVariants()} onClick={() => setCount(count() + 1)} type="button">
      Clicks: {count()}
    </button>
  );
}
