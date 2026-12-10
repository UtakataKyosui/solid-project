// Guards the Cloudflare deploy config against the failure
//   "deploy: the existing Worker has dashboard-managed routes or visibility
//    that Void cannot safely republish."
//
// Void keeps a Worker's routes / workers_dev / preview_urls as they are on
// Cloudflare unless the config states them. To do that it needs a record of the
// last published values, which lives only in the git-ignored
// `.void-wrangler.jsonc`. A fresh CI checkout has no such record, so a deploy
// to an existing Worker stops. Stating the three values in `void.config.ts`
// (`cloudflare` block) removes the need for the record.
//
// Usage: node scripts/check-deploy-config.mjs   (run from the repository root)
import { existsSync, readFileSync } from "node:fs";

const LOCK = "void.lock.json";
const problems = [];

if (!existsSync(LOCK)) {
  problems.push(
    `${LOCK} is missing. Run \`pnpm exec void deploy --platform cloudflare\` once locally and commit it.`,
  );
} else {
  let lock;
  try {
    lock = JSON.parse(readFileSync(LOCK, "utf8"));
  } catch (error) {
    problems.push(`${LOCK} is not valid JSON: ${error.message}`);
  }

  if (lock) {
    for (const part of ["source", "resolved"]) {
      const config = lock[part];
      if (config === null || typeof config !== "object") {
        problems.push(`${LOCK}: "${part}" is missing.`);
        continue;
      }
      if (typeof config.workers_dev !== "boolean") {
        problems.push(`${LOCK}: "${part}.workers_dev" must be a boolean.`);
      }
      if (typeof config.preview_urls !== "boolean") {
        problems.push(`${LOCK}: "${part}.preview_urls" must be a boolean.`);
      }
      if (config.routes === undefined && config.route === undefined) {
        problems.push(`${LOCK}: "${part}" must declare "routes" (use [] for none).`);
      }
    }

    // `void.lock.json` mirrors the `cloudflare` block of void.config.ts and is
    // rewritten by `void prepare`. A stale lock means the config was edited
    // without regenerating it.
    if (lock.text !== undefined && lock.resolved !== undefined) {
      try {
        if (JSON.stringify(JSON.parse(lock.text)) !== JSON.stringify(lock.resolved)) {
          problems.push(`${LOCK}: "text" and "resolved" disagree. Run \`pnpm exec void prepare\`.`);
        }
      } catch {
        // `text` can start with `// void:` provenance comment lines (JSONC); skip.
      }
    }
  }
}

if (problems.length > 0) {
  console.error("Deploy config check failed:\n");
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error(
    "\nFix: in void.config.ts set `cloudflare.workers_dev`, `cloudflare.preview_urls` and\n" +
      "`cloudflare.routes` to the Worker's CURRENT values on Cloudflare, then run\n" +
      "`pnpm exec void prepare` and commit void.config.ts and void.lock.json.",
  );
  process.exit(1);
}
console.log("Deploy config OK: routes, workers_dev and preview_urls are explicit.");
