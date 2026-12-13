// A real SQLite database for the query-layer tests, standing in for Void's
// Cloudflare D1: `node:sqlite` in memory, the migrations from db/migrations
// applied as written, foreign keys on (as in D1), and a Drizzle client in front
// whose `batch` is atomic like D1's and which refuses more than 100 bound
// parameters per statement, the D1 cap SQLite itself doesn't have.
//
// The tests mock both `void/db` and `@schema` with `queryModule()` (the client,
// Drizzle's operators and db/schema.ts in one module — the vite config aliases
// the two specifiers to the same stub file, so they share one mock), and the
// code under test runs unchanged. `resetDb()` gives each test an empty database
// holding two users, "u1" and "u2".
//
// drizzle-orm is Void's dependency, not ours, so it is resolved from Void's own
// location: the same copy `void/schema-d1` builds the tables with.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const migrationsDir = join(import.meta.dirname, "../../db/migrations");
const fromVoid = createRequire(createRequire(import.meta.url).resolve("void"));

let current: DatabaseSync;

function openDatabase(): DatabaseSync {
  const sqlite = new DatabaseSync(":memory:");
  const files = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    for (const statement of readFileSync(join(migrationsDir, file), "utf8").split(
      "--> statement-breakpoint",
    )) {
      sqlite.exec(statement);
    }
  }
  sqlite.exec(
    "INSERT INTO users (id, name, title) VALUES ('u1', 'One', 'first'), ('u2', 'Two', 'second')",
  );
  return sqlite;
}

type Method = "run" | "all" | "values" | "get";
interface ProxyQuery {
  sql: string;
  params: unknown[];
  method: Method;
}

/** D1 rejects a statement with more than 100 bound parameters; SQLite itself allows far more. */
const D1_MAX_BOUND_PARAMETERS = 100;

/** Hooks that run once, just before the next statement whose SQL they match. */
const pending: { match: RegExp; run: () => void }[] = [];

/**
 * Runs `run` once, right before the next statement whose SQL matches `match`,
 * so a test can make another writer land between a read and a write.
 */
export function beforeNextStatement(match: RegExp, run: () => void): void {
  pending.push({ match, run });
}

/** Runs raw SQL against the test database, as another writer would. */
export function execRaw(sql: string): void {
  current.exec(sql);
}

function execute({ sql, params, method }: ProxyQuery): { rows: unknown[] } {
  const hook = pending.findIndex((entry) => entry.match.test(sql));
  if (hook !== -1) pending.splice(hook, 1)[0]!.run();
  if (params.length > D1_MAX_BOUND_PARAMETERS) {
    throw new Error(
      `too many SQL variables: ${params.length} bound parameters (D1 allows ${D1_MAX_BOUND_PARAMETERS})`,
    );
  }
  const statement = current.prepare(sql);
  if (method === "run") {
    statement.run(...(params as never[]));
    return { rows: [] };
  }
  statement.setReturnArrays(true);
  const args = params as never[];
  return method === "get"
    ? { rows: (statement.get(...args) as unknown[] | undefined) ?? [] }
    : { rows: statement.all(...args) };
}

/** A fresh, migrated database with users "u1" and "u2". */
export function resetDb(): void {
  pending.length = 0;
  current?.close();
  current = openDatabase();
}

/** Stands in for `void/db` and `@schema`: the client, Drizzle's operators and the tables. */
export async function queryModule() {
  const load = (specifier: string) =>
    import(/* @vite-ignore */ pathToFileURL(fromVoid.resolve(specifier)).href);
  const operators = await load("drizzle-orm");
  const { drizzle } = await load("drizzle-orm/sqlite-proxy");

  const db = drizzle(
    async (sql: string, params: unknown[], method: Method) => execute({ sql, params, method }),
    async (queries: ProxyQuery[]) => {
      current.exec("BEGIN");
      try {
        const results = queries.map(execute);
        current.exec("COMMIT");
        return results;
      } catch (error) {
        current.exec("ROLLBACK");
        throw error;
      }
    },
  );
  return { ...operators, ...(await import("../../db/schema")), db };
}
