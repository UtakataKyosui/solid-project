// The signed authorization request an MCP client's sign-in carries through
// /login and /oauth/consent.
//
// Better Auth's OAuth provider sends the browser to the login and consent
// pages with its signed query (`…&ba_param=…&ba_param=…&sig=…`) and expects
// the same query back, byte for byte, when the user signs in or consents.
// TanStack Router rewrites a page's search into its own JSON form on load
// (repeated keys become a JSON array), which would break the signature. So
// the provider sends the browser to a Void route first (routes/oauth/*.ts),
// which packs the whole query into one opaque `oauth` value the router leaves
// alone, and the pages unpack it when they call the server.

// A leading letter keeps the router from trying to read the value as JSON.
const PREFIX = "q.";

/** `search` (without the "?") as one URL-safe value. */
export function packOAuthQuery(search: string): string {
  // A URL's search is ASCII (everything else is percent-encoded), so btoa is safe.
  return PREFIX + btoa(search).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The signed query packed by `packOAuthQuery`, or undefined if `value` isn't one. */
export function unpackOAuthQuery(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith(PREFIX)) return undefined;
  try {
    const query = atob(value.slice(PREFIX.length).replace(/-/g, "+").replace(/_/g, "/"));
    return new URLSearchParams(query).has("sig") ? query : undefined;
  } catch {
    return undefined;
  }
}

/** The packed query on the current page, read from the address bar. */
export function currentOAuthQuery(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return unpackOAuthQuery(new URLSearchParams(window.location.search).get("oauth"));
}

/**
 * Where the OAuth provider's redirect to `request` should go instead: `page`
 * with the request's signed query packed into `oauth`.
 */
export function bridgeOAuthRedirect(request: Request, page: string): Response {
  const url = new URL(request.url);
  const target = new URL(page, url.origin);
  if (url.searchParams.has("sig"))
    target.searchParams.set("oauth", packOAuthQuery(url.search.slice(1)));
  return new Response(null, { status: 302, headers: { Location: target.toString() } });
}
