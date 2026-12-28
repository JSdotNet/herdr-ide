// Filing the IDE's errors as issues, against a GitHub that lives in this file: nothing here runs gh.
//   node --test plugins/herdr-ide/tests/error-file.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { issueOf, markerOf } from "../scripts/error-draft.mjs";
import { NEW_PER_DAY, fileIssues, isUnedited } from "../scripts/error-file.mjs";
import { ghAs, run } from "../scripts/report-errors.mjs";

const NOW = new Date("2026-12-20T12:00:00Z");
const later = (hours) => new Date(NOW.getTime() + hours * 3_600_000);
const error = (more) => ({
  component: "mods/backlog-queue", operation: "refresh", kind: "TypeError", message: "x is not a function", frames: [],
  count: 2, firstSeen: "2026-12-20T10:00:00.000Z", lastSeen: "2026-12-20T11:00:00.000Z", state: "drafted",
  pluginVersion: "1.2.3", herdrVersion: "0.1.21", system: "Windows 10.0", records: [], ...more,
});

// `fail(method, url)` answers a failure for a call, or nothing. `label: false` is an account that may not label.
// `merges`: what GitHub merged, newest first, each with the version it brought.
const HERE = "https://api.github.com/repos/JSdotNet/herdr-ide";
function github({ issues = [], merges = [{ at: "2026-12-20T10:29:00Z", version: "1.2.3" }], fail = () => null, label = true } = {}) {
  const calls = [];
  const comments = [];
  const gh = async (args) => {
    assert.deepEqual(args.slice(0, 3), ["api", "--hostname", "github.com"]);
    const rest = args.slice(3).filter((a) => a !== "--paginate" && a !== "--slurp");
    const url = rest.shift();
    const fields = {};
    let method = "GET";
    for (let i = 0; i < rest.length; i += 2) {
      if (rest[i] === "-X") method = rest[i + 1];
      else {
        assert.equal(rest[i], "-f");
        const at = rest[i + 1].indexOf("=");
        const [key, value] = [rest[i + 1].slice(0, at), rest[i + 1].slice(at + 1)];
        if (key === "labels[]") (fields.labels ??= []).push(value);
        else fields[key] = value;
      }
    }
    calls.push(`${method} ${url.replace("repos/JSdotNet/herdr-ide/", "").split("?")[0]}`);
    const failure = fail(method, url);
    if (failure && !failure.after) return { ok: false, stdout: "", stderr: "", ...failure };
    const answer = (value) => (failure ? { ok: false, stdout: "", stderr: "", ...failure } : { ok: true, code: 0, stdout: JSON.stringify(value), stderr: "", error: null });
    const number = Number(/\/issues\/(\d+)/.exec(url)?.[1]);
    if (url === "user") return answer({ login: "jane" });
    if (url.includes("/commits?")) {
      const until = new Date(decodeURIComponent(/until=([^&]+)/.exec(url)[1]));
      const branch = { sha: "9.9.9", committer: { login: "jane" }, commit: { message: "Merge main into x, herdr-ide 9.9.9" } };
      return answer([branch, ...merges.filter((m) => new Date(m.at) <= until)
        .map((m) => ({ sha: m.version, committer: { login: "web-flow" }, commit: { message: "Merge pull request #5 from x/y\n\ntext" } }))]);
    }
    if (url.includes("/contents/")) return answer({ content: Buffer.from(JSON.stringify({ version: /ref=(.+)$/.exec(url)[1] })).toString("base64") });
    if (url.includes("/comments") && method === "GET") return answer([comments.filter((c) => c.number === number)]);
    if (url.endsWith("/comments")) return answer(comments.push({ number, ...fields }));
    if (method === "PATCH") return answer(Object.assign(issues.find((i) => i.number === number), fields));
    if (method === "POST") {
      const made = { number: issues.length + 1, state: "open", user: "jane", repository_url: HERE, ...fields, labels: label ? fields.labels : [] };
      issues.push(made);
      return answer(made);
    }
    if (number) return answer(issues.find((i) => i.number === number));
    const by = /labels=herdr-error/.test(url) ? (i) => (i.labels ?? []).includes("herdr-error") : (i) => i.user === /creator=(\w+)/.exec(url)[1];
    return answer([issues.filter(by)]);
  };
  return { gh, issues, comments, calls, writes: () => calls.filter((c) => !c.startsWith("GET")) };
}

const file = (hub, errors, more = {}) => fileIssues({ errors, never: [], filed: { day: "", count: 0 }, names: [], save: () => {}, now: NOW, ...hub, ...more });
const closed = (fingerprint, more) => ({
  number: 1, state: "closed", state_reason: "completed", closed_at: "2026-12-20T10:30:00Z", body: `${markerOf(fingerprint)}\nx`, labels: ["herdr-error"], repository_url: HERE, ...more,
});

test("a draft becomes one labelled issue, and the next run leaves it", async () => {
  const hub = github();
  const errors = { aaa: error() };
  assert.deepEqual((await file(hub, errors)).opened, [1]);
  assert.equal(hub.issues[0].title, "mods/backlog-queue: TypeError in refresh");
  assert.deepEqual(hub.issues[0].labels, ["bug", "herdr-error"]);
  assert.ok(hub.issues[0].body.startsWith(markerOf("aaa")));
  hub.calls.length = 0;
  await file(hub, errors, { now: later(48) });
  assert.deepEqual(hub.calls, [], "nothing new was seen");
});

test("only a draft is filed, and not once a name in it became private", async () => {
  const hub = github();
  const errors = { held: error({ state: "held" }), wait: error({ state: "waiting" }), named: error({ message: "acme is not a function" }) };
  assert.deepEqual((await file(hub, errors, { names: ["Acme"] })).doubtful, ["named"]);
  assert.deepEqual(hub.calls, []);
});

test("at most five issues a day are opened or reopened", async () => {
  const hub = github({ issues: [closed("e9")] });
  const errors = Object.fromEntries([...Array(7).keys()].map((n) => [`e${n}`, error()]));
  const filed = { day: "", count: 0 };
  const did = await file(hub, { ...errors, e9: error() }, { filed });
  assert.equal(did.opened.length, NEW_PER_DAY);
  assert.equal(did.left, 3);
  assert.equal((await file(hub, errors, { filed })).opened.length, 0);
  assert.equal(filed.count, NEW_PER_DAY);
  // A returned error counts the same.
  const known = { e9: error({ issue: { number: 1, count: 1, at: "2026-12-18T00:00:00.000Z" } }) };
  assert.equal((await file(hub, known, { filed })).left, 1);
  assert.equal(hub.issues[0].state, "closed");
});

test("a repeat updates the count once a day, and never a text somebody edited", async () => {
  const hub = github();
  const errors = { aaa: error() };
  await file(hub, errors);
  errors.aaa.count = 9;
  assert.deepEqual((await file(hub, errors, { now: later(1) })).updated, []);
  assert.deepEqual((await file(hub, errors, { now: later(25) })).updated, [1]);
  assert.match(hub.issues[0].body, /9 times/);
  // GitHub may hand the text back with other line ends.
  hub.issues[0].body = hub.issues[0].body.replace(/\n/g, "\r\n");
  errors.aaa.count = 10;
  assert.deepEqual((await file(hub, errors, { now: later(50) })).updated, [1]);
  hub.issues[0].body += "\nWhat I found: ...";
  errors.aaa.count = 11;
  assert.deepEqual((await file(hub, errors, { now: later(75) })).updated, []);
  assert.match(hub.issues[0].body, /What I found/);
});

test("an issue with the marker is taken, not doubled; a stranger's without the label is not", async () => {
  const hub = github({ issues: [closed("aaa", { state: "open" }), { number: 2, state: "open", body: markerOf("bbb"), labels: [], user: "stranger" }] });
  const errors = { aaa: error(), bbb: error() };
  assert.deepEqual((await file(hub, errors)).opened, [3]);
  assert.equal(errors.aaa.issue.number, 1);
  assert.equal(errors.bbb.issue.number, 3);
});

test("a completed issue is reopened only for an error seen after it, in a version that has the fix", async () => {
  for (const [why, issue, more, reopened] of [
    ["the version of the fix", {}, {}, true],
    ["a later version", {}, { pluginVersion: "1.10.0" }, true],
    ["an older installation", {}, { pluginVersion: "1.2.2" }, false],
    ["no version known", {}, { pluginVersion: null }, false],
    ["a version with more behind it", {}, { pluginVersion: "1.2.3-jane's-laptop" }, false],
    ["last seen before it closed", { closed_at: "2026-12-20T11:30:00Z" }, {}, false],
    ["closed as not planned", { state_reason: "not_planned" }, {}, false],
    ["closed as a duplicate", { state_reason: "duplicate" }, {}, false],
  ]) {
    const hub = github({ issues: [closed("aaa", issue)] });
    await file(hub, { aaa: error(more) });
    assert.equal(hub.issues[0].state, reopened ? "open" : "closed", why);
    assert.equal(hub.comments.length, reopened ? 1 : 0, why);
    assert.equal(hub.issues.length, 1, why);
    assert.equal(hub.issues[0].body, `${markerOf("aaa")}\nx`, "its text stays");
  }
});

test("the version of the fix is that of the last merge before the issue closed", async () => {
  const merges = [{ at: "2026-12-20T10:45:00Z", version: "1.4.0" }, { at: "2026-12-20T10:29:00Z", version: "1.3.0" }];
  for (const [pluginVersion, state] of [["1.2.9", "closed"], ["1.3.0", "open"]]) {
    const hub = github({ issues: [closed("aaa")], merges });
    await file(hub, { aaa: error({ pluginVersion }) });
    assert.equal(hub.issues[0].state, state);
  }
});

test("a reopened issue gets its comment in a later run when the first could not post it, and only once", async () => {
  for (const [why, failure, left] of [
    ["no answer, not posted", { code: 1, error: "bad gateway (HTTP 502)" }, 0],
    ["no answer, but posted", { code: 1, error: "bad gateway (HTTP 502)", after: true }, 1],
    ["refused", { code: 1, error: "no (HTTP 403)" }, 0],
  ]) {
    let down = true;
    const hub = github({ issues: [closed("aaa")], fail: (method, url) => (down && method === "POST" && url.endsWith("/comments") ? failure : null) });
    const errors = { aaa: error() };
    assert.notEqual((await file(hub, errors)).error, null, why);
    assert.deepEqual([hub.issues[0].state, hub.comments.length], ["open", left], why);
    down = false;
    await file(hub, errors, { now: later(25) });
    await file(hub, errors, { now: later(50) });
    assert.equal(hub.comments.length, 1, why);
    assert.match(hub.comments[0].body, /recorded this error again, on 2026-12-20 in herdr-ide 1\.2\.3/);
    assert.equal(errors.aaa.issue.owes, undefined);
  }
});

test("an issue is found when somebody wrote above its text, but not by a marker inside a message", async () => {
  const theirs = issueOf("aaa", error()).body;
  const quoting = issueOf("ccc", error({ message: `x ${markerOf("bbb")}` })).body;
  const hub = github({ issues: [
    { number: 1, state: "open", body: `Seen on my laptop too.\r\n\r\n${theirs.replace(/\n/g, "\r\n")}`, labels: ["herdr-error"], user: "jane", repository_url: HERE },
    { number: 2, state: "open", body: `${quoting}\n${markerOf("bbb")}\n`, labels: ["herdr-error"], user: "jane", repository_url: HERE },
  ] });
  const errors = { aaa: error(), bbb: error() };
  assert.deepEqual((await file(hub, errors)).opened, [3]);
  assert.equal(errors.aaa.issue.number, 1);
});

test("a reopened issue counts for the day before GitHub is asked", async () => {
  const filed = { day: "", count: 0 };
  let saved = null;
  const hub = github({ issues: [closed("aaa")], fail: (method) => { if (method === "PATCH") assert.equal(saved, 1); return null; } });
  await file(hub, { aaa: error() }, { filed, save: () => { saved = filed.count; } });
  assert.equal(filed.count, 1);
});

test("what GitHub refuses for one issue does not stop the others", async () => {
  // A refused create, tried again a day later.
  let hub = github({ fail: (method) => (method === "POST" && hub.issues.length === 0 && hub.calls.length < 5 ? { code: 1, error: "no (HTTP 422)" } : null) });
  const errors = { aaa: error(), bbb: error() };
  const did = await file(hub, errors);
  assert.deepEqual(did.opened, [1]);
  assert.match(did.error, /422/);
  assert.equal(errors.bbb.issue.number, 1);
  assert.deepEqual((await file(hub, errors, { now: later(2) })).opened, []);
  assert.deepEqual((await file(hub, errors, { now: later(25) })).opened, [2]);
  // A refused reopen gives its place in the day back.
  hub = github({ issues: [closed("aaa")], fail: (method) => (method === "PATCH" ? { code: 1, error: "no (HTTP 403)" } : null) });
  const filed = { day: "", count: 0 };
  assert.deepEqual((await file(hub, { aaa: error(), bbb: error() }, { filed })).opened, [2]);
  assert.equal(filed.count, 1);
  // A rate limit holds for all of them.
  hub = github({ fail: (method) => (method === "POST" ? { code: 1, error: "API rate limit exceeded (HTTP 403)" } : null) });
  await file(hub, { aaa: error(), bbb: error() });
  assert.equal(hub.writes().length, 1);
});

test("an issue that was deleted or moved away is never filed again, and nothing else is touched", async () => {
  for (const moved of [false, true]) {
    const other = { number: 3, state: "open", body: "somebody's", labels: [], repository_url: HERE };
    const hub = github({ issues: [other], fail: (_method, url) => (url.endsWith("/issues/7") ? (moved ? { ok: true, code: 0, stdout: JSON.stringify({ ...closed("aaa"), number: 3, state: "open", repository_url: "https://api.github.com/repos/JSdotNet/Backlog" }) } : { code: 1, error: "gone (HTTP 410)" }) : null) });
    const errors = { aaa: error({ issue: { number: 7, count: 1, at: "2026-12-01T00:00:00Z" } }), bbb: error() };
    const never = [];
    assert.equal((await file(hub, errors, { never })).opened.length, 1);
    assert.deepEqual(never, ["aaa"]);
    assert.equal(errors.aaa, undefined);
    assert.equal(other.body, "somebody's");
  }
});

test("an account that may not label finds its own issue, and an update that got no answer is not taken for an edit", async () => {
  let lost = false;
  const hub = github({ label: false, fail: (method) => (method === "PATCH" && lost ? { after: true, code: null, error: "no answer" } : null) });
  const errors = { aaa: error() };
  await file(hub, errors);
  assert.ok(isUnedited(hub.issues[0].body));
  // The index forgot it.
  delete errors.aaa.issue;
  hub.issues.push({ number: 9, state: "open", body: markerOf("aaa"), pull_request: {}, user: "jane", labels: ["herdr-error"] });
  errors.aaa.count = 5;
  lost = true;
  assert.match((await file(hub, errors, { now: later(48) })).error, /no answer/);
  lost = false;
  errors.aaa.count = 9;
  await file(hub, errors, { now: later(96) });
  assert.match(hub.issues[0].body, /9 times/);
  assert.equal(hub.issues.length, 2);
});

test("an issue whose create got no answer is looked for before another is opened", async () => {
  for (const label of [true, false]) {
    let lost = true;
    const hub = github({ label, fail: (method) => (method === "POST" && lost ? { after: true, code: null, error: "gh did not end within 60 seconds." } : null) });
    const errors = { aaa: error() };
    const filed = { day: "", count: 0 };
    assert.match((await file(hub, errors, { filed })).error, /did not end/);
    assert.equal(filed.count, 1);
    lost = false;
    hub.calls.length = 0;
    await file(hub, errors, { filed, now: later(0.1) });
    assert.deepEqual(hub.calls, [], "not within ten minutes");
    assert.deepEqual((await file(hub, errors, { filed, now: later(1) })).opened, []);
    assert.equal(hub.issues.length, 1);
    assert.equal(errors.aaa.issue.number, 1);
  }
});

test("a 502 may have opened it, a refusal has not", async () => {
  for (const [status, tried] of [["HTTP 502", true], ["HTTP 422", false]]) {
    const hub = github({ fail: (method) => (method === "POST" ? { code: 1, error: `gh api failed: gh: no (${status})` } : null) });
    const errors = { aaa: error() };
    const filed = { day: "", count: 0 };
    await file(hub, errors, { filed });
    assert.equal(Boolean(errors.aaa.issue), tried, status);
    assert.equal(filed.count, tried ? 1 : 0, status);
  }
});

test("the attempt is saved before GitHub is asked to open an issue", async () => {
  const errors = { aaa: error() };
  let saved = null;
  const hub = github({ fail: (method) => { if (method === "POST") assert.equal(JSON.parse(saved).aaa.issue.tried, NOW.toISOString()); return null; } });
  await file(hub, errors, { save: () => { saved = JSON.stringify(errors); } });
  assert.equal(JSON.parse(saved).aaa.issue.number, 1);
});

test("without GitHub the first failure ends the run, and a late run starts no call", async () => {
  const away = github({ fail: () => ({ code: 1, error: "error connecting to api.github.com" }) });
  const errors = { aaa: error(), bbb: error() };
  assert.match((await file(away, errors)).error, /connecting/);
  assert.equal(away.calls.length, 1);
  assert.equal(errors.aaa.issue, undefined);
  let t = 0;
  const slow = github();
  assert.match((await file(slow, errors, { clock: () => (t += 20_000) })).error, /out of time/);
  assert.equal(slow.issues.length, 0);
});

// --- the whole script, in a home of its own ---------------------------------------------------------

test("every call of a run is made as the login it started with", async () => {
  const tokens = [];
  const gh = ghAs("jane-doe", { appHome: "/nowhere", env: {}, run: async (_command, args, { env }) => {
    if (args[0] === "auth") return { code: 0, stdout: `token of ${args.at(-1)}`, stderr: "" };
    tokens.push(env.GH_TOKEN);
    return { code: 0, stdout: "[]", stderr: "" };
  } });
  await gh(["api", "user"]);
  await gh(["api", "user"]);
  assert.deepEqual(tokens, ["token of jane-doe", "token of jane-doe"]);
});

test("a run files in auto only: not in dry-run, not off, and not in a trial window", async (t) => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), "filing-"));
  const before = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  t.after(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    fs.rmSync(user, { recursive: true, force: true });
  });
  process.env.USERPROFILE = user;
  process.env.HOME = user;
  const home = path.join(user, ".config", "herdr-app");
  const root = path.join(home, "herdr-ide");
  const mode = (value) => fs.writeFileSync(path.join(root, "error-reporting.json"), JSON.stringify({ mode: value }));
  fs.mkdirSync(path.join(root, "errors", "inbox"), { recursive: true });
  const at = NOW.toISOString();
  fs.writeFileSync(path.join(root, "errors", "inbox", "a.json"), JSON.stringify({ at, component: "mods/backlog-queue", operation: "load", kind: "Error", message: "no start", stack: "", urgent: true, pluginVersion: "1.2.3" }));
  const hub = github();
  const once = (env = {}) => run({ home, env, now: NOW, herdrApp: "none", gh: hub.gh });

  mode("off");
  assert.equal((await once()).ran, false);
  mode("dry-run");
  assert.equal((await once()).drafted.length, 1);
  mode("auto");
  assert.equal((await once({ HC_SESSION: "s" })).ran, false);
  assert.deepEqual(hub.calls, []);

  // Never as gh's active account: without a chosen one the draft waits.
  const accounts = path.join(home, "backlog", "github-accounts.json");
  fs.mkdirSync(path.dirname(accounts), { recursive: true });
  for (const choices of [null, { "acme/rocket": "jane-acme" }, { "JSdotNet/herdr-ide": "" }]) {
    if (choices) fs.writeFileSync(accounts, JSON.stringify(choices));
    assert.match((await once()).filing.error, /no GitHub account is chosen for JSdotNet\/herdr-ide/);
  }
  assert.deepEqual(hub.calls, []);
  fs.writeFileSync(accounts, JSON.stringify({ "jsdotnet/herdr-ide": "jane-doe" }));

  assert.deepEqual((await once()).filing.opened, [1], "a draft of the dry run is filed too");
  assert.deepEqual((await once()).filing.opened, []);
  assert.equal(hub.issues.length, 1);
  const index = () => JSON.parse(fs.readFileSync(path.join(root, "errors", "index.json"), "utf8"));
  assert.equal(index().filing.error, null);
  assert.equal(index().filed.count, 1);

  const drafts = path.join(root, "errors", "drafts");
  const inbox = (message) => fs.writeFileSync(path.join(root, "errors", "inbox", "b.json"), JSON.stringify({ at, component: "mods/backlog-queue", operation: "load", kind: "Error", message, stack: "", urgent: true, pluginVersion: "1.2.3" }));

  // A draft the person deleted is never filed, also when the error comes back.
  mode("dry-run");
  inbox("no luck");
  const [rejected] = (await once()).drafted;
  fs.rmSync(path.join(drafts, `${rejected}.md`));
  inbox("no luck");
  mode("auto");
  assert.deepEqual((await once()).filing.opened, []);
  inbox("no luck");
  assert.deepEqual((await once()).drafted, []);
  assert.deepEqual(index().never, [rejected]);

  // A name that became private meanwhile holds the draft; a names file that cannot be read holds them all.
  mode("dry-run");
  inbox("rocket broke");
  const [named] = (await once()).drafted;
  mode("auto");
  const repositories = path.join(home, "backlog", "repositories.json");
  fs.writeFileSync(repositories, '{ "repositories": [ { "repository": "acme/rock');
  assert.match((await once()).filing.error, /repositories\.json cannot be read/);
  fs.writeFileSync(repositories, JSON.stringify({ repositories: [{ repository: "acme/rocket" }] }));
  assert.deepEqual((await once()).filing.doubtful, [named]);
  assert.ok(fs.existsSync(path.join(root, "errors", "held", `${named}.md`)));
  assert.ok(!fs.existsSync(path.join(drafts, `${named}.md`)));
  assert.equal(hub.issues.length, 1);
  assert.equal(index().filed.count, 1);
});
