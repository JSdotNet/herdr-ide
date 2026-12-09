// node --test plugins/backlog-herdr/mods/backlog-chat/screen.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanScreen, promptGone, pickMono, MONO_FACES, widestLine } from "./screen.js";

// Terminal t1d, 2026-12-08: Claude died on a permission prompt, pwsh drew its prompt over the
// box, and the mouse and focus reports Claude had turned on were typed into it.
const LEFT = [
  " Bash command",
  " Read plugin version and list assets",
  " Do you want to proceed?",
  " ❯ 1. Yes",
  " jobsc   ~    [I[555;148;44M[555;148;43M[555;147;43M",
].join("\n");

const ASKING = [
  " Bash command",
  " Do you want to proceed?",
  " ❯ 1. Yes",
  "   2. Yes, and don't ask again for this command",
  "   3. No",
  "",
  " Esc to cancel · Tab to amend",
].join("\n");

test("leaked mouse and focus reports are cut from the screen", () => {
  assert.equal(cleanScreen(" jobsc ~ [I[555;148;44M[555;148;43M\x1b[<35;10;4M\x1b[O"), " jobsc ~ ");
  assert.equal(cleanScreen("a \x1b[31mred\x1b[0m word"), "a red word");
});

test("text that only looks like a report stays", () => {
  assert.equal(cleanScreen("see [I] and [1;2] here"), "see [I] and [1;2] here");
});

test("a prompt Claude still shows is not gone", () => {
  assert.equal(promptGone(ASKING), false);
});

test("a prompt a shell drew over is gone", () => {
  assert.equal(promptGone(LEFT), true);
  assert.equal(promptGone(" Do you want to proceed?\n ❯ 1. Yes\nPS C:\\Users\\me> "), true);
});

test("a prompt still drawing (its options, no footer yet) is not gone", () => {
  assert.equal(promptGone(" Do you want to proceed?\n ❯ 1. Yes\n   2. No"), false);
});

test("no screen is not a gone prompt", () => {
  assert.equal(promptGone(""), false);
  assert.equal(promptGone(null), false);
});

// The user's screenshot 2026-12-09: Fira Code not installed, so the screen card fell back to a
// proportional face and its columns no longer lined up.
test("the first installed monospace face is picked, in the order given", () => {
  assert.equal(pickMono(["Arial", "Consolas", "Cascadia Mono"], "Fira Code"), "Cascadia Mono");
  assert.equal(pickMono(["Consolas", "Courier New"], "Fira Code"), "Consolas");
  assert.equal(pickMono(["Fira Code", "Consolas"], "Fira Code"), "Fira Code");
});

test("Backlog's own face leads, and is the answer when none is installed", () => {
  assert.equal(MONO_FACES[0], "Fira Code");
  assert.equal(pickMono(["Arial", "Segoe UI"], "Fira Code"), "Fira Code");
  assert.equal(pickMono(null, "Fira Code"), "Fira Code");
});

test("the widest line counts characters, not UTF-16 units, and ignores a trailing CR", () => {
  assert.equal(widestLine(" a\n  bcd\r\n e"), 5);
  assert.equal(widestLine("❯ 1. Yes\n│ x │ \u{1F600}"), 8);
  assert.equal(widestLine(""), 0);
  assert.equal(widestLine(null), 0);
});
