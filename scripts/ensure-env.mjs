// Makes sure the local .env has a SESSION_SECRET. Void reads server values from
// a single root .env (gitignored), so a fresh clone or worktree has none and
// `vp dev` fails until one exists. An existing value is never touched.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const file = resolve(import.meta.dirname, "..", ".env");
const text = existsSync(file) ? readFileSync(file, "utf8") : "";

const hasSecret = text.split(/\r?\n/).some((line) => {
  const match = /^\s*(?:export\s+)?SESSION_SECRET\s*=\s*(.*)$/.exec(line);
  return match !== null && match[1].trim().replace(/^(["'])(.*)\1$/, "$2") !== "";
});

if (hasSecret) {
  console.log("SESSION_SECRET already set in .env");
} else {
  // A blank `SESSION_SECRET=` line would shadow the new one, so drop it.
  const kept = text
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:export\s+)?SESSION_SECRET\s*=\s*(?:["']{2})?\s*$/.test(line))
    .join("\n")
    .replace(/\n*$/, "");
  const secret = randomBytes(32).toString("base64");
  writeFileSync(file, `${kept}${kept ? "\n" : ""}SESSION_SECRET=${secret}\n`, { mode: 0o600 });
  console.log("Added a generated SESSION_SECRET to .env");
}
