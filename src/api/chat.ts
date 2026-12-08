// POST /api/chat: one prompt in, the Mastra agent's answer out.
import { Effect } from "effect";
import type { APIHandler } from "filesystem-routing/api";
import * as v from "valibot";

import { generate } from "../server/ai";

const Body = v.object({ prompt: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(4000)) });

export const POST: APIHandler = async (event) => {
  const body = v.safeParse(Body, await event.request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "prompt is required" }, { status: 400 });

  return Effect.runPromise(
    generate(body.output.prompt).pipe(
      Effect.map((text) => Response.json({ text })),
      Effect.catchTag("AiError", (e) =>
        Effect.succeed(Response.json({ error: e.message }, { status: 502 })),
      ),
    ),
  );
};
