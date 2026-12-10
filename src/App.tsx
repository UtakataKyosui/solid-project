import { isServer } from "@solidjs/web";
import { configureServerFunctionsClient } from "@solidjs/web/server-functions/client";
import { QueryClientProvider } from "@tanstack/solid-query";
import { RouterProvider } from "@tanstack/solid-router";

import { flightReporter } from "./lib/flight";
import { createQueryClient } from "./lib/queries";
import { createAppRouter } from "./router";
import "./App.css";

// One Query cache for the browser session. QueryClientProvider primes it from
// the server's streamed hydration entries and subscribes solid-query's named
// flight-data source ("sq"), so single-flight payloads after mutations land
// here with no hand-rolled consumer. (Subscribing is also the opt-in: while
// mounted, every mutation asks the server to fold refreshed data into its own
// response — see src/server-config.ts for the server half.)
const queryClient = createQueryClient();

// The report leg of scoped collection (src/lib/flight.ts): flight-eligible
// mutation requests carry this cache's inventory so the server can skip what
// the client already holds. Client-only — this module also evaluates on the
// server (the graph is shared with setup.tsx), where there is no transport to
// configure. The explicit `/client` entry matters: the bare
// `@solidjs/web/server-functions` resolves to the server build in SSR/worker
// bundles, which has no `configureServerFunctionsClient` export.
//
// A static build served from elsewhere — the Tauri app, whose webview origin
// is tauri://localhost — targets the deployed server by absolute URL
// (VITE_SERVER_URL); that server must list the webview origin in its
// ALLOWED_ORIGINS (see src/server-config.ts).
if (!isServer) {
  configureServerFunctionsClient({
    ...(import.meta.env.VITE_SERVER_URL && {
      endpoint: new URL("/_server", import.meta.env.VITE_SERVER_URL).href,
    }),
    prepareRequest: flightReporter(queryClient),
  });
}

// Creating the router IS the hydration boot: it primes and commits matches
// from the server's hydration registry — no load before hydrate, no loader
// re-runs.
const router = createAppRouter(queryClient);

// Under SSR, src/setup.tsx renders a per-request pairing in App's place, so
// this tree must mirror the one setup returns.
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
