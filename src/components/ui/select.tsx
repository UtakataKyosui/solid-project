import { type ComponentProps } from "@solidjs/web";

import { cn } from "@/lib/utils";

// A native <select> in the same shape as Input: the platform's own picker is
// what phones want, and it submits with the form like any other field.
const Select = (props: ComponentProps<"select">) => (
  <select
    data-slot="select"
    {...props}
    class={cn(
      "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
      props.class,
    )}
  />
);

export { Select };
