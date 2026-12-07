// Stand-in for `void/ai` where Void's Workers runtime is absent (the Tauri
// shell prerender and the unit tests; aliased in vite.config.ts). Nothing
// calls a model during those runs, so any call is a bug.
const unavailable = () => {
  throw new Error("ai: Workers AI is only available through Void");
};

export const ai = new Proxy({} as never, { get: unavailable });
