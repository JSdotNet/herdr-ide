//   node --test plugins/herdr-ide/mods/backlog-chat/color.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fade, hexToHsl, hslToHex } from "./color.js";

test("a hex colour goes to the dial and back", () => {
  assert.deepEqual(hexToHsl("#ff0000"), [0, 100, 50]);
  assert.deepEqual(hexToHsl("#808080"), [0, 0, 50]);
  assert.equal(hslToHex(120, 100, 50), "#00ff00");
  assert.equal(hslToHex(...hexToHsl("#0000ff")), "#0000ff");
});

test("only a hex colour is faded", () => {
  assert.equal(fade("#112233", "26"), "#11223326");
  assert.equal(fade("#112233ff", "26"), "#11223326");
  assert.equal(fade("red", "26"), "red");
});
