// The OAuth provider's login page (`loginPage` in /auth.ts): hands the signed
// authorization request on to the /login page. See src/lib/oauth-query.ts.
import { defineHandler } from "void";

import { bridgeOAuthRedirect } from "../../src/lib/oauth-query";

export const GET = defineHandler((c) => bridgeOAuthRedirect(c.req.raw, "/login"));
