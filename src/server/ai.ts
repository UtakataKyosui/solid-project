// Mastra agent backed by Cloudflare Workers AI, as a server-only module. The
// model goes through the Workers AI binding that Void exposes as `ai`
// (`void/ai`), so no account ID or API token is needed at runtime; importing
// `void/ai` is also what makes Void enable the binding in dev and preview.
//
// Like db.ts, every operation is an Effect: a failed model call lands in the
// error channel as a tagged error.
import "server-only";
import { Agent } from "@mastra/core/agent";
import { Effect, Schema } from "effect";
import { ai } from "void/ai";
import { createWorkersAI } from "workers-ai-provider";

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** A Workers AI call through Mastra failed. */
export class AiError extends Schema.TaggedError<AiError>()("AiError", {
  cause: Schema.Unknown,
}) {
  override get message() {
    return `ai: generation failed — ${String(this.cause)}`;
  }
}

let assistant: Agent | undefined;

// Built on first use rather than at module load: the binding behind `ai` is
// only readable while a request is running.
function getAssistant() {
  assistant ??= new Agent({
    id: "assistant",
    name: "Assistant",
    instructions: "You are a helpful assistant. Answer concisely.",
    // `ai` implements the `run` call the provider makes; its type just omits
    // the rest of Cloudflare's `Ai` surface.
    model: createWorkersAI({ binding: ai as never })(MODEL),
  });
  return assistant;
}

export const generate = (prompt: string): Effect.Effect<string, AiError> =>
  Effect.tryPromise({
    try: async () => (await getAssistant().generate(prompt)).text,
    catch: (cause) => new AiError({ cause }),
  });
