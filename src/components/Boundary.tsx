import { type JSX } from "@solidjs/web";
import { Errored, Loading } from "solid-js";

import { Button } from "./ui/button";

// Every data-dependent section gets one: reads suspend to the nearest
// <Loading> (streamed under SSR), and a failed read lands in <Errored> with a
// retry instead of taking the page down.
export function Boundary(props: { loading?: JSX.Element; children: JSX.Element }) {
  return (
    <Errored
      fallback={(error, reset) => (
        <div
          role="alert"
          class="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          <span>{error instanceof Error ? error.message : String(error)}</span>
          <Button variant="outline" size="sm" onClick={reset}>
            もう一度
          </Button>
        </div>
      )}
    >
      <Loading fallback={props.loading ?? <p class="text-sm text-muted-foreground">読み込み中…</p>}>
        {props.children}
      </Loading>
    </Errored>
  );
}
