// The mods' gpui-kit calls against the style methods that take a number.
//   node --test plugins/backlog-herdr/tests/gpui-number-args.test.mjs
//
// herdr-app's binding refuses a missing number — `div().flex_shrink()` throws "expected a number,
// got nil" and the whole view stops rendering — while node and `herdr-app check` both accept it.
// The names below are the methods gpui-kit.d.ts declares as (value: number) on an element; the
// no-argument forms herdr also has are spelled apart (flex_shrink_0, flex_grow_1), so an empty
// call to one of these names is always the bug.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods");

const NUMBER_METHODS = [
  "aria_level", "close_delay", "column_count", "flex_grow", "flex_shrink", "font_weight",
  "frame_budget", "opacity", "open_delay", "row_count", "tab_index",
];

function modSources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return modSources(full);
    return /\.m?js$/.test(e.name) && !/\.test\.m?js$/.test(e.name) ? [full] : [];
  });
}

test("no mod calls a number-taking gpui-kit style method without its number", () => {
  const empty = new RegExp(`\\.(${NUMBER_METHODS.join("|")})\\(\\s*\\)`, "g");
  const found = modSources(MODS).flatMap((file) =>
    fs.readFileSync(file, "utf8").split(/\r?\n/).flatMap((text, i) =>
      [...text.matchAll(empty)].map((m) => `${path.relative(MODS, file).replaceAll("\\", "/")}:${i + 1} .${m[1]}()`)));
  assert.deepEqual(found, []);
});

// herdr-app's colour parser takes a theme colour or a #rgb, #rrggbb or #rrggbbaa literal, and throws
// "`transparent` is not a color value" on a CSS name — the overlay then shows "This view could not
// be rendered". Clear is "#00000000".
test("no mod passes a CSS colour name where herdr takes a colour literal", () => {
  const named = /\b(?:bg|border_color|text_color|color)\([^)]*["'](transparent|white|black|red|none)["']/g;
  const found = modSources(MODS).flatMap((file) =>
    fs.readFileSync(file, "utf8").split(/\r?\n/).flatMap((text, i) =>
      [...text.matchAll(named)].map((m) => `${path.relative(MODS, file).replaceAll("\\", "/")}:${i + 1} "${m[1]}"`)));
  assert.deepEqual(found, []);
});
