// What check-names.mjs reports, and what it leaves alone. Skipped where TypeScript is not installed.
//   node --test tools/check-names/check-names.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TSC, faultsFrom, faultsIn } from "./check-names.mjs";

const skip = !fs.existsSync(TSC) && "TypeScript is not installed";

function faults(t, files) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "names-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), text);
  }
  return faultsIn(folder).map(({ file, line, message }) => `${file}:${line} ${message}`);
}

test("each kind of fault is reported at its line", { skip }, (t) => {
  const found = faults(t, {
    "mods/a/b.js": "export const one = 1;\n",
    "mods/a/main.js": [
      'import { exec } from "herdr";', 'import { two } from "./b.js";', 'import { three } from "./gone.js";', 'import x from "left-pad";',
      "export const run = (cx) => exec(nme, ctx, two, three, x);", "export const late = () => setTimeout(run, 1);", "const fixed = 1;", "export const set = () => { fixed = 2; };",
    ].join("\n"),
  });
  assert.deepEqual(found.map((f) => f.split(" ")[0]), ["mods/a/main.js:2", "mods/a/main.js:3", "mods/a/main.js:4", "mods/a/main.js:5", "mods/a/main.js:5", "mods/a/main.js:6", "mods/a/main.js:8"], found.join("\n"));
});

test("what each place offers, and code TypeScript cannot type, is no fault", { skip }, (t) => {
  assert.deepEqual(faults(t, {
    "mods/a/main.js": 'import { View } from "gpui-kit";\nexport const f = ({ env } = {}) => [View, env, fetch, localStorage, window, process?.env];\nexport const g = () => f({ env: 1, more: 2 }).nothing;\n',
    "scripts/a.mjs": 'import fs from "node:fs";\nimport { f } from "../mods/a/main.js";\nsetTimeout(() => console.log(fs, f, Buffer, new URL("a:b")), 1);\n',
  }), []);
});

test("a run that checked nothing is an error, not a pass", () => {
  for (const ran of [
    { status: 1, stdout: "", stderr: "Cannot find module 'tsc'" },
    { status: 1, stdout: "error TS5023: Unknown compiler option 'x'.\n", stderr: "" },
    { status: null, stdout: "", stderr: "" },
  ]) assert.throws(() => faultsFrom(ran, "/"), /did not check the files/);
  assert.deepEqual(faultsFrom({ status: 0, stdout: "", stderr: "" }, "/"), []);
  const stdout = "mods/a (1)/main.js(5,9): error TS2304: Cannot find name 'x'.\nmods/b.js(6,1): error TS2339: Property 'y' does not exist.\n";
  assert.deepEqual(faultsFrom({ status: 2, stdout, stderr: "" }, "/"), [{ file: "mods/a (1)/main.js", line: 5, message: "Cannot find name 'x'." }]);
});
