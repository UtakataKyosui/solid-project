import { Effect } from "effect";
import { describe, expect, it, vi } from "vite-plus/test";

const run = vi.fn();
vi.mock("void/ai", () => ({ ai: { run } }));

const { AiError, generate } = await import("./ai");

describe("generate", () => {
  it("answers through the Workers AI binding", async () => {
    run.mockResolvedValueOnce({
      response: "hello from workers ai",
      usage: { prompt_tokens: 3, completion_tokens: 4 },
    });

    const text = await Effect.runPromise(generate("hi"));

    expect(text).toBe("hello from workers ai");
    expect(run).toHaveBeenCalledWith(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      expect.objectContaining({ messages: expect.any(Array) }),
      expect.anything(),
    );
  });

  it("surfaces a failed model call as AiError", async () => {
    run.mockRejectedValueOnce(new Error("boom"));

    const error = await Effect.runPromise(Effect.flip(generate("hi")));

    expect(error).toBeInstanceOf(AiError);
  });
});
