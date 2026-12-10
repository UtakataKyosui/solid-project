// The `?redirect=` target of the sign-in page. Only same-origin paths are
// followed, so a crafted link can't bounce a freshly signed-in user to
// another site ("//evil.test" and "/\evil.test" are protocol-relative).
export function safeRedirect(target: unknown): string {
  if (typeof target !== "string") return "/";
  if (!target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) return "/";
  return target;
}
