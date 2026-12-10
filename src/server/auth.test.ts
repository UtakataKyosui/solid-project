// The gate in front of the data server functions, against a stubbed `void/auth`
// session: who is signed in decides whether the query runs and as whom.
import { Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

let signedIn: { id: string } | null = null;
vi.mock("void/auth", () => ({ getUser: () => signedIn }));

const { requireUserId, runForUser } = await import("./auth");

beforeEach(() => {
  signedIn = null;
});

describe("requireUserId", () => {
  it("is the signed-in user's id", async () => {
    signedIn = { id: "u1" };
    expect(await Effect.runPromise(requireUserId)).toBe("u1");
  });

  it("fails with Unauthorized when nobody is signed in", async () => {
    const error = await Effect.runPromise(Effect.flip(requireUserId));
    expect(error._tag).toBe("Unauthorized");
  });
});

describe("runForUser", () => {
  it("runs the query as the signed-in user", async () => {
    signedIn = { id: "u2" };
    expect(await runForUser((userId) => Effect.succeed(`hello ${userId}`))).toBe("hello u2");
  });

  it("never runs the query for a visitor, and rejects with a plain Error", async () => {
    const run = vi.fn(() => Effect.succeed("secret"));
    await expect(runForUser(run)).rejects.toThrow("Sign in to use this");
    expect(run).not.toHaveBeenCalled();
  });
});
