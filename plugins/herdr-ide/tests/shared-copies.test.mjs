// A mod imports only from its own folder once herdr loads it, so what mods, scripts and skills of this
// plugin share is copied. The copies must not drift: each is its original, line endings aside.
// shared-files.json lists them, and scripts/copy-shared-files.mjs writes them.
//   node --test plugins/herdr-ide/tests/shared-copies.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PLUGIN as ROOT, copyStale, readList, staleCopies } from "../scripts/copy-shared-files.mjs";

const text = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const list = readList();

for (const { original, copies } of list) {
  for (const copy of copies) {
    test(`${copy} is ${original}, unchanged`, () => {
      assert.equal(text(copy), text(original), `edit ${original} and run node plugins/herdr-ide/scripts/copy-shared-files.mjs`);
    });
  }
}

test("a file is listed once, as an original or as a copy", () => {
  const all = list.flatMap(({ original, copies }) => [original, ...copies]);
  assert.deepEqual(all.filter((file, i) => all.indexOf(file) !== i), []);
});

// Read from the folders, so a mod that starts calling Backlog is held to the one client unlisted.
test("every mod that calls Backlog holds the one client and its settings, unchanged", () => {
  const mods = fs.readdirSync(path.join(ROOT, "mods")).map((mod) => `mods/${mod}`);
  const has = (mod, file) => fs.existsSync(path.join(ROOT, mod, file));
  const calling = mods.filter((mod) => has(mod, "main.js") && text(`${mod}/main.js`).includes("new BacklogClient("));
  assert.ok(calling.length > 0);
  for (const file of ["sources.js", "sources-settings.js"]) {
    const holding = mods.filter((mod) => has(mod, file));
    assert.deepEqual(calling.filter((mod) => !holding.includes(mod)), [], `${file} is missing`);
    for (const mod of holding) assert.equal(text(`${mod}/${file}`), text(`mods/backlog-area/${file}`), `${mod}/${file}`);
  }
  assert.deepEqual(mods.filter((mod) => has(mod, "backlog.js")), []);
});

// Every mod imports the Backlog theme as ./backlog-theme.js, so each local mod in mods.lock.json
// carries theme/backlog-theme.js, which theme/generate.mjs writes and copies.
const localMods = JSON.parse(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"))
  .filter((entry) => entry.kind === "mod" && entry.source.startsWith("local:"))
  .map((entry) => entry.source.slice("local:".length));
for (const mod of localMods) {
  test(`${mod}/backlog-theme.js is theme/backlog-theme.js, unchanged`, () => {
    assert.equal(text(`${mod}/backlog-theme.js`), text("theme/backlog-theme.js"), "run node plugins/herdr-ide/theme/generate.mjs");
  });
}

test("two equal code files are an original and its copy, so none is shared without being listed", () => {
  const listed = new Set(list.flatMap(({ original, copies }) => [original, ...copies]));
  const seen = new Map();
  for (const folder of ["mods", "scripts", "skills", "hooks"]) {
    for (const entry of fs.readdirSync(path.join(ROOT, folder), { recursive: true })) {
      const file = `${folder}/${String(entry).replace(/\\/g, "/")}`;
      if (!/\.m?js$/.test(file) || file.endsWith("/backlog-theme.js")) continue;
      const same = seen.get(text(file));
      if (!same) seen.set(text(file), file);
      else assert.ok(listed.has(same) && listed.has(file), `${file} equals ${same}: add them to shared-files.json`);
    }
  }
});

test("the copy script writes a stale and a missing copy, and leaves the rest alone", () => {
  const plugin = fs.mkdtempSync(path.join(os.tmpdir(), "shared-files-"));
  try {
    const write = (file, content) => {
      fs.mkdirSync(path.dirname(path.join(plugin, file)), { recursive: true });
      fs.writeFileSync(path.join(plugin, file), content);
    };
    write("shared-files.json", JSON.stringify([{ original: "mods/a/x.js", copies: ["mods/b/x.js", "mods/c/x.js", "mods/d/x.js"] }]));
    write("mods/a/x.js", "new\n");
    write("mods/b/x.js", "old\n");
    write("mods/c/x.js", "new\r\n");
    write("mods/d/main.js", "");
    assert.deepEqual(copyStale(plugin).map((s) => s.copy), ["mods/b/x.js", "mods/d/x.js"]);
    assert.equal(fs.readFileSync(path.join(plugin, "mods/b/x.js"), "utf8"), "new\n");
    assert.equal(fs.readFileSync(path.join(plugin, "mods/c/x.js"), "utf8"), "new\r\n");
    assert.deepEqual(staleCopies(plugin), []);
  } finally {
    fs.rmSync(plugin, { recursive: true, force: true });
  }
});
