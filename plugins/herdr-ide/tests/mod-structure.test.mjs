// How a mod is built (.devbook/architecture/adr/0003-mods.md): it imports only from its own folder, and
// main.js draws and connects, so its size may only go down.
//   node --test plugins/herdr-ide/tests/mod-structure.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods");
const mods = fs.readdirSync(MODS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

// Every module a file names: `import … from`, `export … from`, a bare `import "…"` and `import("…")`.
const NAMED = /(?:^|[;\n])\s*(?:import|export)\b[^;"'`]*?\bfrom\s*["']([^"']+)["']|(?:^|[;\n])\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/g;
export const importsOf = (source) => [...source.matchAll(NAMED)].map((m) => m[1] ?? m[2] ?? m[3]);

// The relative or absolute imports of `file` that leave `folder`.
export const escaping = (folder, file, source) => importsOf(source)
  .filter((name) => /^(\.{1,2}\/|\/|file:|[A-Za-z]:)/.test(name))
  .filter((name) => !name.startsWith(".") || !path.resolve(path.dirname(file), name).startsWith(folder + path.sep));

test("an import that leaves the mod's folder is seen in every form", () => {
  const folder = path.resolve("/mods/a"), file = path.join(folder, "main.js");
  const source = [
    'import { a } from "./a.js";', 'import {\n  b,\n} from "../b/b.js";', 'export { c } from "../c.js";', 'import "../d.js";',
    'const e = await import("../e.js");', 'import { exec } from "herdr";', 'import f from "file:///f.js";', 'import g from "./sub/../../ab/g.js";',
  ].join("\n");
  assert.deepEqual(escaping(folder, file, source), ["../b/b.js", "../c.js", "../d.js", "../e.js", "file:///f.js", "./sub/../../ab/g.js"]);
});

for (const mod of mods) {
  test(`mods/${mod} imports only from its own folder`, () => {
    const folder = path.join(MODS, mod);
    for (const entry of fs.readdirSync(folder, { recursive: true })) {
      const file = path.join(folder, String(entry));
      if (!/\.m?js$/.test(file) || /\.test\.mjs$/.test(file)) continue;
      assert.deepEqual(escaping(folder, file, fs.readFileSync(file, "utf8")), [], `${path.relative(MODS, file)}: herdr loads a mod by itself. Copy the file through shared-files.json.`);
    }
  });
}

// The methods of a file's classes that a field of the same name replaces: `this.mark = …` beside
// `mark(f) {` leaves no method to call. A bound method (`this.x = this.x.bind(this)`) is not one.
export const replaced = (source) => {
  const methods = new Set([...source.matchAll(/^ {2}(?:async )?([A-Za-z_]\w*)\([^\n]*\) \{/gm)].map((m) => m[1]));
  return [...new Set([...source.matchAll(/\bthis\.([A-Za-z_]\w*)\s*=(?![=>])/g)].map((m) => m[1]))].filter((n) => methods.has(n) && !source.includes(`this.${n}.bind(`));
};

test("a field with a method's name is seen", () => {
  assert.deepEqual(replaced("class A {\n  mark(f) {\n    this.mark = f;\n  }\n  other() {\n    return this.other === 1;\n  }\n}"), ["mark"]);
});

for (const mod of mods) {
  test(`mods/${mod}/main.js gives no field a method's name`, () => {
    assert.deepEqual(replaced(fs.readFileSync(path.join(MODS, mod, "main.js"), "utf8").replace(/\r\n/g, "\n")), []);
  });
}

// The most lines each main.js may have: its size on 25 December 2026. Lower a number when the file
// shrinks; never raise one: move the logic into a module beside it. A mod not listed gets NEW_MOD.
const NEW_MOD = 400;
const LIMITS = {
  "backlog-agents": 447,
  "backlog-area": 1608,
  "backlog-artifacts": 485,
  "backlog-changes": 1382,
  "backlog-chat": 4074,
  "backlog-delivery": 645,
  "backlog-devbook": 1770,
  "backlog-evidence": 835,
  "backlog-notify": 503,
  "backlog-projects": 753,
  "backlog-queue": 342,
  "backlog-reviews": 1111,
  "backlog-session": 866,
  "backlog-topbar": 479,
  "backlog-usage": 1955,
};

for (const mod of mods) {
  test(`mods/${mod}/main.js stays within its line limit`, () => {
    const lines = fs.readFileSync(path.join(MODS, mod, "main.js"), "utf8").trimEnd().split("\n").length;
    const limit = LIMITS[mod] ?? NEW_MOD;
    assert.ok(lines <= limit, `${lines} lines, at most ${limit}: move logic into a module beside main.js`);
  });
}

test("the line limits name only mods there are", () => {
  assert.deepEqual(Object.keys(LIMITS).filter((mod) => !mods.includes(mod)), []);
});
