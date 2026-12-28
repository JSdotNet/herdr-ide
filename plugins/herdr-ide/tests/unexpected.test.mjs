// What a mod reports of its own errors (mods/*/unexpected.js), from a catch block to an issue draft.
//   node --test plugins/herdr-ide/tests/unexpected.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// The plugin folder holds no package.json, so node reads a mod's .js as a module only from its text.
const source = fs.readFileSync(path.join(ROOT, "mods", "backlog-topbar", "unexpected.js"), "utf8");
const { isBug, unexpectedOf } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

// A stack as herdr's engine writes it.
const STACK = "    at map (native)\n    at refresh (\\\\?\\C:\\Users\\jane\\.config\\herdr-app\\mods\\backlog-queue\\main.js?v=1:100:7)\n    at spawn (eval_script:1282:22)\n";
const thrown = (Kind, message, stack = STACK) => Object.assign(new Kind(message), { stack });
const bug = () => thrown(TypeError, "cannot read property 'foo' of null");
const settle = () => new Promise((done) => setTimeout(done, 5));

function herdr({ on = true, checking = false, exec } = {}) {
  const calls = [];
  let at = 1_000_000;
  const host = {
    appHome: () => "C:/app", checking: () => checking, now: () => at,
    readTextFile: async (file) => (on && file === "C:/app/herdr-ide/error-reporting.json" ? JSON.stringify({ mode: on === true ? "dry-run" : on }) : null),
    exec: exec ?? (async (...args) => { calls.push(args); return { code: 0, stdout: "", stderr: "" }; }),
  };
  return { calls, unexpected: unexpectedOf("backlog-queue", host), wait: (ms) => { at += ms; } };
}

test("a bug is an error of the engine's own kind that passed a line of a mod", () => {
  assert.equal(isBug(bug()), true);
  assert.equal(isBug(thrown(ReferenceError, "nope is not defined")), true);
  assert.equal(isBug(new Error("The herdr mods grant may not call list_requests.")), false, "a refusal");
  assert.equal(isBug(thrown(SyntaxError, "Expected property name")), false, "a half-written JSON file");
  assert.equal(isBug(thrown(TypeError, "error sending request", "    at <anonymous> (eval_script:9:1)\n")), false, "Backlog is not running");
  assert.equal(isBug(thrown(TypeError, "`D:/claude-work` is outside every granted read root; add its directory to capabilities.fs.read in the manifest")), false);
  assert.equal(isBug(thrown(TypeError, "HTTP request GET http://127.0.0.1:9/ is not granted; add it to capabilities.network.hosts")), false);
  for (const other of [null, undefined, "text", {}]) assert.equal(isBug(other), false);
});

test("a bug is handed to the recorder under its mod and operation", async () => {
  const h = herdr();
  assert.equal(h.unexpected("read queue", bug()), undefined);
  await settle();
  assert.equal(h.calls.length, 1);
  const [program, args] = h.calls[0];
  assert.deepEqual([program, ...args.slice(0, 2)], ["node", "C:/app/bin/report-errors.mjs", "--entry"]);
  assert.deepEqual(JSON.parse(args[2]), { component: "mods/backlog-queue", operation: "read queue", kind: "TypeError", message: "cannot read property 'foo' of null", stack: STACK });
});

test("nothing starts with reporting off, during herdr's check, or for an expected failure", async () => {
  for (const [h, error] of [[herdr({ on: false }), bug()], [herdr({ on: "off" }), bug()], [herdr({ checking: true }), bug()], [herdr(), new Error("Backlog answered 500.")]]) {
    h.unexpected("read queue", error);
    await settle();
    assert.equal(h.calls.length, 0);
  }
});

test("an error that comes back every tick is said again only after five minutes", async () => {
  const h = herdr();
  for (let i = 0; i < 20; i++) h.unexpected("read queue", bug());
  h.unexpected("read plans", bug());
  await settle();
  assert.equal(h.calls.length, 2, "another operation is another error");
  h.wait(5 * 60_000);
  h.unexpected("read queue", bug());
  await settle();
  assert.equal(h.calls.length, 3);
});

test("a failure to report reaches nobody", async () => {
  for (const exec of [async () => { throw new Error("no node"); }, () => { throw new Error("no node"); }]) {
    herdr({ exec }).unexpected("read queue", bug());
    await settle();
  }
  const broken = unexpectedOf("backlog-queue", { appHome: () => { throw new Error("gone"); }, checking: () => { throw new Error("gone"); } });
  assert.doesNotThrow(() => broken("read queue", bug()));
});

test("the longest error still fits a Windows command line", async () => {
  for (const char of ["\\", '"', "\u0001", "é"]) {
    const h = herdr();
    h.unexpected("read queue", thrown(TypeError, char.repeat(50_000), `${STACK}${char.repeat(50_000)}`));
    await settle();
    const json = h.calls[0][1][2];
    const r = spawnSync(process.execPath, ["-e", "process.stdout.write(process.argv[1])", json], { encoding: "utf8" });
    assert.equal(r.error, undefined, JSON.stringify(char));
    assert.equal(r.stdout, json);
  }
});

test("messages that differ each time start at most ten programs in five minutes", async () => {
  const h = herdr();
  for (let i = 0; i < 100; i++) h.unexpected("read queue", thrown(TypeError, `row ${i} is not iterable`));
  await settle();
  assert.equal(h.calls.length, 10);
  h.wait(5 * 60_000);
  h.unexpected("read queue", thrown(TypeError, "row 200 is not iterable"));
  await settle();
  assert.equal(h.calls.length, 11);
});

// Every report in the mods: the reporter carries its own mod's name, and an operation that report-errors.mjs publishes.
test("each mod reports under its own name, with operations an issue may hold", () => {
  let reports = 0;
  for (const mod of fs.readdirSync(path.join(ROOT, "mods"))) {
    const before = reports;
    for (const file of fs.readdirSync(path.join(ROOT, "mods", mod)).filter((f) => f.endsWith(".js") && f !== "unexpected.js")) {
      const text = fs.readFileSync(path.join(ROOT, "mods", mod, file), "utf8");
      const named = [...text.matchAll(/unexpectedOf\("([^"]*)"/g)].map((m) => m[1]);
      const operations = [...text.matchAll(/\bunexpected\(([^,]*),/g)].map((m) => m[1]);
      if (operations.length || named.length) assert.deepEqual(named, [mod], `${mod}/${file}`);
      for (const operation of operations) assert.match(operation, /^"[a-z][a-z -]{0,59}"$/, `${mod}/${file}`);
      reports += operations.length;
    }
    assert.equal(reports > before, mod !== "backlog-shaping", `${mod} reports, and Shaping has nothing to catch`);
  }
});

test("a mod's bug, seen twice ten minutes apart, becomes a draft without the person's paths", async (t) => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), "unexpected-"));
  t.after(() => fs.rmSync(user, { recursive: true, force: true }));
  const home = path.join(user, ".config", "herdr-app");
  const errors = path.join(home, "herdr-ide", "errors");
  fs.mkdirSync(path.join(home, "herdr-ide"), { recursive: true });
  fs.writeFileSync(path.join(home, "herdr-ide", "error-reporting.json"), '{ "mode": "dry-run" }');
  const env = { ...process.env, USERPROFILE: user, HOME: user, HERDR_APP_HOME: "", HC_SESSION: "" };
  const run = (args) => spawnSync(process.execPath, [path.join(ROOT, "scripts", "report-errors.mjs"), ...args], { encoding: "utf8", env });
  let done;
  const unexpected = unexpectedOf("backlog-queue", {
    appHome: () => home, checking: () => false, readTextFile: async (file) => fs.readFileSync(file, "utf8"),
    exec: async (_program, args) => { done = run(args.slice(1)); return { code: done.status }; },
  });
  unexpected("read queue", bug());
  await settle();
  assert.equal(done.status, 0, done.stderr);
  const [name] = fs.readdirSync(path.join(errors, "inbox"));
  const first = JSON.parse(fs.readFileSync(path.join(errors, "inbox", name), "utf8"));
  first.at = new Date(Date.parse(first.at) - 11 * 60_000).toISOString();
  fs.writeFileSync(path.join(errors, "inbox", `earlier-${name}`), JSON.stringify(first));

  const r = run(["--json", "--herdr-app", "none"]);
  assert.equal(JSON.parse(r.stdout).drafted.length, 1, r.stdout + r.stderr);
  const draft = fs.readFileSync(path.join(errors, "drafts", fs.readdirSync(path.join(errors, "drafts"))[0]), "utf8");
  assert.match(draft, /^Title: mods\/backlog-queue: TypeError in read queue$/m);
  assert.match(draft, /at refresh \(mods\/backlog-queue\/main\.js:100\)/);
  assert.doesNotMatch(draft, /jane|Users/);
});
