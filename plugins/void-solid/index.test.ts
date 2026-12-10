import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { scaffoldRoutes, stubAliases, voidSolid } from "./index";

const names = (plugins: unknown[]): string[] =>
  (plugins.flat(Infinity) as { name?: string }[]).filter(Boolean).map((p) => p.name ?? "");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "void-solid-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("scaffoldRoutes creates the three route files", () => {
  const created = scaffoldRoutes(root);

  expect(created.map((f) => f.slice(root.length + 1)).sort()).toEqual([
    "routes/[...path].ts",
    "routes/_solid.ts",
    "routes/index.ts",
  ]);
  expect(readFileSync(join(root, "routes/_solid.ts"), "utf8")).toContain(
    "virtual:solid-ssr-handler",
  );
  expect(readFileSync(join(root, "routes/index.ts"), "utf8")).toContain('from "./_solid"');
});

test("scaffoldRoutes never overwrites an existing file", () => {
  scaffoldRoutes(root);
  writeFileSync(join(root, "routes/index.ts"), "// mine\n");

  expect(scaffoldRoutes(root)).toEqual([]);
  expect(readFileSync(join(root, "routes/index.ts"), "utf8")).toBe("// mine\n");
});

test("with void off: stubs the Workers-only modules, no Void plugins", () => {
  const list = names(voidSolid({ void: false, beforeSolid: [{ name: "mark" }] }));

  expect(list[0]).toBe("void-solid:stubs");
  expect(list).not.toContain("void-solid:routes");
  expect(list.indexOf("mark")).toBeGreaterThan(0);
  for (const { find, replacement } of stubAliases) {
    expect(existsSync(replacement)).toBe(true);
    expect(find).toBeInstanceOf(RegExp);
  }
  expect(stubAliases.some(({ find }) => find.test("void/env"))).toBe(true);
  expect(stubAliases.some(({ find }) => find.test("void/db"))).toBe(true);
  expect(stubAliases.some(({ find }) => find.test("void/auth"))).toBe(true);
  expect(stubAliases.some(({ find }) => find.test("@schema"))).toBe(true);
});

test("with void on: routes glue, then Void, then beforeSolid, then Solid", () => {
  const list = names(voidSolid({ beforeSolid: [{ name: "mark" }] }));
  const mark = list.indexOf("mark");

  expect(list[0]).toBe("void-solid:routes");
  expect(list).not.toContain("void-solid:stubs");
  // Void's plugins sit between the route glue and the marker; Solid's after it.
  expect(mark).toBeGreaterThan(1);
  expect(mark).toBeLessThan(list.length - 1);
});

test("scaffoldRoutes: false drops the route glue plugin", () => {
  expect(names(voidSolid({ scaffoldRoutes: false }))).not.toContain("void-solid:routes");
});
