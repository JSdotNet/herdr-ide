// node --test plugins/herdr-ide/mods/backlog-delivery/open-link.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkCommand, openBacklogLink } from "./open-link.js";

const DEVBOOK = "backlog://window/devbook?chapter=.devbook%2Farc42%2F05%20view.md&scope=JSdotNet%2FBacklog";

test("a backlog:// link goes whole to the platform's opener, past no shell", () => {
  assert.deepEqual(linkCommand("windows", DEVBOOK), { command: "rundll32", args: ["url.dll,FileProtocolHandler", DEVBOOK] });
  assert.deepEqual(linkCommand("win32", "backlog://window/sessions").args[1], "backlog://window/sessions");
  assert.deepEqual(linkCommand("darwin", DEVBOOK), { command: "open", args: [DEVBOOK] });
  assert.deepEqual(linkCommand("linux", DEVBOOK), { command: "xdg-open", args: [DEVBOOK] });
});

test("anything but a plain backlog:// link gets no opener", () => {
  for (const link of ["https://example.com", "file:///C:/x.exe", "C:\\x.exe", "backlog://window/a b", 'backlog://window/"x', "", null]) assert.equal(linkCommand("windows", link), null, String(link));
});

test("opening runs the opener, and a failure is thrown with its words", async () => {
  const calls = [];
  const exec = async (command, args) => { calls.push([command, ...args]); return { code: 0 }; };
  await openBacklogLink({ exec, platform: "windows" }, "backlog://window/sessions");
  assert.deepEqual(calls, [["rundll32", "url.dll,FileProtocolHandler", "backlog://window/sessions"]]);
  await assert.rejects(openBacklogLink({ exec: async () => ({ code: 3, stderr: "no app" }), platform: "linux" }, "backlog://window/sessions"), /no app/);
  await assert.rejects(openBacklogLink({ exec, platform: "windows" }, "https://example.com"), /not a link/);
});
