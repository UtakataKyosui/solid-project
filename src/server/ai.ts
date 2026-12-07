// Mastra agent on Cloudflare Workers AI, as a server-only module. Mastra's
// model router calls Workers AI's OpenAI-compatible endpoint with an account
// ID and an API token, both read through `void/env`.
//
// Like db.ts, every operation is an Effect: a failed model call lands in the
// error channel as a tagged error.
import "server-only";
import { Agent } from "@mastra/core/agent";
import { Effect, Schema } from "effect";
import { env } from "void/env";

const MODEL = "cloudflare-workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** A Workers AI call through Mastra failed. */
export class AiError extends Schema.TaggedError<AiError>()("AiError", {
  cause: Schema.Unknown,
}) {
  override get message() {
    return `ai: generation failed — ${String(this.cause)}`;
  }
}

let assistant: Agent | undefined;

// Built on first use rather than at module load: Workers expose env only
// while a request is running.
function getAssistant() {
  if (!assistant) {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID;
    const apiKey = env.CLOUDFLARE_API_KEY;
    if (!accountId || !apiKey) {
      throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_KEY must be set");
    }
    assistant = new Agent({
      id: "assistant",
      name: "Assistant",
      instructions: "You are a helpful assistant. Answer concisely.",
      model: {
        id: MODEL,
        url: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
        apiKey,
      },
    });
  }
  return assistant;
}

export const generate = (prompt: string): Effect.Effect<string, AiError> =>
  Effect.tryPromise({
    try: async () => (await getAssistant().generate(prompt)).text,
    catch: (cause) => new AiError({ cause }),
  });
