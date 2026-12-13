import { defaultParseSearch, defaultStringifySearch } from "@tanstack/solid-router";
import { describe, expect, it } from "vite-plus/test";

import { bridgeOAuthRedirect, packOAuthQuery, unpackOAuthQuery } from "./oauth-query";

// What Better Auth's OAuth provider puts on its login and consent redirects:
// repeated `ba_param` keys, numbers, spaces and a signature.
const SIGNED =
  "response_type=code&client_id=abc123&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback" +
  "&scope=life%3Aread+life%3Apropose&state=12345678901234567890&code_challenge=-Xy_0e5" +
  "&exp=1781320000&ba_iat=1781319400000&ba_param=ba_iat&ba_param=ba_param&ba_param=client_id&sig=AbC-_d";

describe("oauth query packing", () => {
  it("round-trips the signed query exactly", () => {
    expect(unpackOAuthQuery(packOAuthQuery(SIGNED))).toBe(SIGNED);
  });

  it("survives the router's search parsing and canonical rewrite unchanged", () => {
    // The router reads values as JSON where it can and writes them back; the
    // packed value has to come out as the same string.
    const packed = packOAuthQuery(SIGNED);
    const parsed = defaultParseSearch(`?oauth=${packed}`);
    expect(parsed).toEqual({ oauth: packed });
    expect(defaultStringifySearch(parsed)).toBe(`?oauth=${packed}`);
  });

  it("refuses anything that isn't a packed signed query", () => {
    for (const bad of [undefined, 1, "", "q.", "q.!!!", SIGNED, packOAuthQuery("client_id=a")]) {
      expect(unpackOAuthQuery(bad)).toBeUndefined();
    }
  });
});

describe("bridgeOAuthRedirect", () => {
  it("sends the provider's redirect on to the page with the query packed", () => {
    const response = bridgeOAuthRedirect(
      new Request(`https://app.example/oauth/sign-in?${SIGNED}`),
      "/login",
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://app.example/login");
    expect(unpackOAuthQuery(location.searchParams.get("oauth"))).toBe(SIGNED);
  });

  it("drops a query that carries no signature", () => {
    const response = bridgeOAuthRedirect(
      new Request("https://app.example/oauth/approve?client_id=a"),
      "/oauth/consent",
    );
    expect(response.headers.get("location")).toBe("https://app.example/oauth/consent");
  });
});
