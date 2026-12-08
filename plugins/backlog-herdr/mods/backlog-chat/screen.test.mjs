// node --test plugins/backlog-herdr/mods/backlog-chat/screen.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanScreen, promptGone } from "./screen.js";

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
