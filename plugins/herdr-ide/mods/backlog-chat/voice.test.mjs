// node --test plugins/herdr-ide/mods/backlog-chat/voice.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { voiceNote, voiceScript } from "./voice.js";

test("the keys are pressed only after the window in front was checked, and each is let go", () => {
  const script = voiceScript();
  assert.ok(script.indexOf("-ne 'herdr-app'") > 0);
  assert.ok(script.indexOf("-ne 'herdr-app'") < script.indexOf("$u::keybd_event"));
  const presses = [...script.matchAll(/\$u::keybd_event\((0x\w+), 0, (\d)/g)].map(([, key, flags]) => [key, Number(flags) & 2 ? "up" : "down"]);
  assert.deepEqual(presses, [["0x5B", "down"], ["0x48", "down"], ["0x48", "up"], ["0x5B", "up"]]);
});

// Runs the real script for an app that is never in front, so no key is pressed.
test("with another window in front Windows PowerShell exits 3", { skip: process.platform !== "win32" }, () => {
  const run = spawnSync("powershell", ["-NoProfile", "-Command", voiceScript("no-such-app")], { encoding: "utf8" });
  assert.equal(run.status, 3, run.stderr);
});

test("a note only when voice typing did not start", () => {
  assert.equal(voiceNote({ code: 0 }), null);
  assert.match(voiceNote({ code: 3 }), /another window was in front/);
  assert.match(voiceNote({ code: 1, stderr: " denied \n" }), /: denied$/);
  assert.match(voiceNote({ code: -1 }), /exit -1/);
});
