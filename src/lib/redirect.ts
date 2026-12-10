// The `?redirect=` target of the sign-in page. Only same-origin paths are
// followed, so a crafted link can't bounce a freshly signed-in user to
// another site. The target is resolved against a fixed origin the way a
// browser would (which drops embedded tabs/newlines, so "/\t/evil.test"
// becomes "//evil.test"), and only a same-origin result is returned, as
// path + search + hash.
const BASE = "http://app.invalid";

export function safeRedirect(target: unknown): string {
  if (typeof target !== "string" || !target.startsWith("/")) return "/";
  try {
    const url = new URL(target, BASE);
    if (url.origin !== BASE) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
