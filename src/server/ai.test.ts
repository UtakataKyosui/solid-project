import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { AiError, generate } = await import("./ai");

const fetchMock = vi.fn();

beforeEach(() => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "acct-123";
  process.env.CLOUDFLARE_API_KEY = "token-abc";
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_KEY;
});

describe("generate", () => {
  it("answers through the Workers AI OpenAI-compatible endpoint", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        id: "chatcmpl-1",
        object: "chat.completion",
        created: 0,
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "hello from workers ai" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
      }),
    );

    const text = await Effect.runPromise(generate("hi"));

    expect(text).toBe("hello from workers ai");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://api.cloudflare.com/client/v4/accounts/acct-123/ai/v1/chat/completions",
    );
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token-abc");
  });

  it("surfaces a failed model call as AiError", async () => {
    fetchMock.mockRejectedValue(new Error("boom"));

    const error = await Effect.runPromise(Effect.flip(generate("hi")));

    expect(error).toBeInstanceOf(AiError);
  });
});
