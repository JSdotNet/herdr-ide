// The mods' floating menus against the surfaces that block the mouse.
//   node --test plugins/herdr-ide/tests/floating-menus.test.mjs
//
// herdr hands a hover, a tooltip and a press on a plain absolute element to what lies under it too.
// gpui-base's Popup and Popover block the mouse over their content, so a menu is drawn as one of
// them. A shadow is what tells a floating surface from a badge or a painted layer here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods");

function modSources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return modSources(full);
    return /\.m?js$/.test(e.name) && !/\.test\.m?js$/.test(e.name) ? [full] : [];
  });
}

test("no mod draws a floating menu as a plain absolute element", () => {
  // One chain: from `.absolute()` to a shadow with no statement end between them.
  const floating = /\.absolute\(\)[^;]*?\.shadow_\w+\(/g;
  const found = modSources(MODS).flatMap((file) => {
    const text = fs.readFileSync(file, "utf8");
    return [...text.matchAll(floating)].map((m) =>
      `${path.relative(MODS, file).replaceAll("\\", "/")}:${text.slice(0, m.index).split("\n").length}`);
  });
  assert.deepEqual(found, []);
});
