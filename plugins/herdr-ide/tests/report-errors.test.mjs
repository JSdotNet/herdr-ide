// The herdr IDE's error reporting: the recorder, what may leave the machine, the filing script end to
// end in a temp home, and the two scripts that record their own failures.
//   node --test plugins/herdr-ide/tests/report-errors.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cleanMessage, doubts, fingerprintOf, issueOf, pluginFrames, publicFields } from "../scripts/error-draft.mjs";
import { ownStatusErrors } from "../scripts/report-errors.mjs";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts");
const REPORTER = path.join(SCRIPTS, "report-errors.mjs");

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof text === "string" ? text : JSON.stringify(text));
};

// A user of their own: the scripts find herdr's app home from the user's home folder.
function world(t, mode = "dry-run") {
  // These tests start the script with the real gh on its PATH: tests/error-file.test.mjs has the filing.
  assert.notEqual(mode, "auto");
  const user = fs.mkdtempSync(path.join(os.tmpdir(), "report-errors-"));
  t.after(() => fs.rmSync(user, { recursive: true, force: true }));
  const home = path.join(user, ".config", "herdr-app");
  const root = path.join(home, "herdr-ide");
  fs.mkdirSync(home, { recursive: true });
  if (mode) write(path.join(root, "error-reporting.json"), { mode });
  write(path.join(home, "backlog", "mods-version.json"), { version: "1.2.3" });
  const env = { ...process.env, USERPROFILE: user, HOME: user, HERDR_APP_HOME: "", HC_SESSION: "" };
  const list = (folder) => {
    try {
      return fs.readdirSync(path.join(root, "errors", folder));
    } catch {
      return [];
    }
  };
  return { user, home, root, env, list, draft: (folder, name) => fs.readFileSync(path.join(root, "errors", folder, name), "utf8") };
}

// A herdr-app that answers `status` with these errors.
function herdrApp(w, errors, layout = "backlog") {
  const file = path.join(w.user, "herdr-app.mjs");
  write(file, `console.log(process.argv[2] === "status" ? ${JSON.stringify(JSON.stringify({ layout, errors }))} : "herdr-app 0.1.21");\n`);
  return file;
}

function report(w, { app = "none", env = {} } = {}) {
  const r = spawnSync(process.execPath, [REPORTER, "--json", "--herdr-app", app], { encoding: "utf8", env: { ...w.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

function record(w, entry, env = {}) {
  const r = spawnSync(process.execPath, [REPORTER, "--record"], { encoding: "utf8", input: JSON.stringify(entry), env: { ...w.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
}

const MODS = ["backlog-queue", "backlog-chat"];
const entry = { component: "mods/backlog-queue", operation: "refresh", kind: "TypeError", message: "x is not a function", stack: "" };
const inbox = (w, name, more) => write(path.join(w.root, "errors", "inbox", `${name}.json`), { ...entry, pluginVersion: "1.2.3", ...more });
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

// --- 1. What may leave the machine ----------------------------------------------------------------

const PRIVATE = [
  ["a Windows path with spaces", "cannot open C:\\Users\\Jane Doe\\Acme Corp\\plan.json now", /Jane|Doe|Acme|plan\.json/],
  ["a verbatim path", "at \\\\?\\D:\\work\\acme\\main.js?v=1", /acme|work/],
  ["a network path", "read \\\\fileserver\\acme share\\x.txt", /fileserver|acme/],
  ["a slashed path", "ENOENT /home/jane/acme/x.json", /jane|acme/],
  ["a home path", "ENOENT ~/acme/x.json", /acme/],
  ["a quoted text", "Unexpected token 'a', \"acme's plan\" is not valid JSON", /acme/],
  ["an unfinished quote", "bad value \"acme plan", /acme/],
  ["a url", "GET https://acme.example.com/x?token=1 failed", /acme/],
  ["an email address", "no access for jane@acme.example", /jane|acme/],
  ["a repository", "gh failed for acme/secret-app: exit 1", /acme|secret-app/],
  ["a github token", `bad credentials ${"ghp_"}${"a1B2".repeat(9)}`, /ghp_/],
  ["a named secret", "api_key=hunter2hunter2 refused", /hunter2/],
  ["a session id", "session 0d7ecdb6-8a83-42e3-9b07-96d53659a223 ended", /0d7ecdb6/],
  ["a commit", "no object 67cdf14ab", /67cdf14ab/],
  ["an address", "connect ECONNREFUSED 10.1.2.3:8080", /10\.1/],
  ["quoted JSON", `Unexpected token 'N', "{"c":"Acme","n":NaN}" is not valid JSON`, /Acme/],
  ["a path ending in a name with a space", "EPERM, mkdir C:\\Users\\Jane Doe", /Jane|Doe/],
  ["a file name with spaces", "cannot open C:\\work\\Acme Corp plan.docx", /Acme|Corp|plan/],
  ["a slashed path with a space", "cannot open /home/jane/Acme Corp plan", /jane|Acme|Corp/],
  ["a file URL with a space", "cannot load file:///D:/work/Acme Corp", /Acme|Corp/],
  ["a host", "getaddrinfo ENOTFOUND git.acme.internal", /acme/],
  ["a host of one word", "getaddrinfo ENOTFOUND acmeserver", /acme/],
  ["an IPv6 address", "connect ECONNREFUSED fe80::1ff:fe23:4567:890a", /fe80|890a/],
  ["an IPv6 address on its own", "no route to fe80::1ff:fe23:4567:890a", /fe80|890a/],
  ["an authorization header", "Authorization: Basic YWNtZTpodW50ZXIy", /YWNt/],
  ["a gitlab token", `denied ${"glpat-"}AbCdEfGhIjKlMnOp`, /AbCd/],
  ["a quoted secret with a space", 'password: "hunter2 two" refused', /hunter2|two/],
  ["later lines", "failed\nacme prompt text", /acme/],
];
for (const [what, message, leak] of PRIVATE) {
  test(`the cleaned message drops ${what}`, () => assert.doesNotMatch(cleanMessage(message), leak));
}

test("the cleaned message keeps the words that say what went wrong, up to 500 characters", () => {
  assert.equal(cleanMessage("x is not a function"), "x is not a function");
  assert.equal(cleanMessage("herdr doesn't answer, exit 3"), "herdr doesn't answer, exit 3");
  assert.equal(cleanMessage("this.client.read is not a function"), "this.client.read is not a function");
  assert.equal(cleanMessage(`Unexpected token 'a', "abc" is not valid JSON`), "Unexpected token <text>, <text> is not valid JSON");
  assert.equal(cleanMessage("cannot open C:\\a b\\c d.txt: access denied"), "cannot open <path>: access denied");
  assert.equal(cleanMessage("C:\\u\\main.js\nboom happened"), "boom happened", "a line of placeholders alone says nothing");
  assert.ok(cleanMessage("ab ".repeat(400)).length <= 500);
  assert.doesNotMatch(cleanMessage("ab ".repeat(166) + "acmerocket"), /ac/, "a word is kept whole or not at all");
});

test("a message of any length is cleaned in no time", () => {
  for (const part of ["a-", "a", "a/", "'", '"', "1:", "a.", "\\"]) {
    const start = performance.now();
    cleanMessage(part.repeat(20_000));
    assert.ok(performance.now() - start < 500, `${part}: ${performance.now() - start} ms`);
  }
});

const STACK = [
  "TypeError: x",
  "    at refresh (\\\\?\\C:\\Users\\jane\\.config\\herdr-app\\mods\\backlog-queue\\main.js?v=1:20:59)",
  "    at async run (file:///C:/Users/jane/.claude/plugins/cache/jsdotnet-herdr/herdr-ide/0.78.1/scripts/install-mods.mjs:12:3)",
  "    at other (C:\\Users\\jane\\acme\\secret.js:1:1)",
  "at Get-Thing, C:\\Users\\jane\\.config\\herdr-app\\bin\\start-claude.ps1: line 41",
].join("\n");

test("only the plugin's own frames are kept, as paths inside the plugin", () => {
  assert.deepEqual(pluginFrames(STACK, MODS), [
    { at: "refresh", file: "mods/backlog-queue/main.js", line: 20 },
    { at: "run", file: "scripts/install-mods.mjs", line: 12 },
    { at: "Get-Thing", file: "scripts/start-claude.ps1", line: 41 },
  ]);
});

test("a fingerprint outlives a release and tells two errors apart", () => {
  const of = (more) => fingerprintOf(publicFields({ ...entry, stack: STACK, ...more }, MODS));
  assert.equal(of({}), of({ stack: STACK.replace(":20:59", ":88:1"), pluginVersion: "9.9.9" }));
  assert.equal(of({ message: "failed at line 3" }), of({ message: "failed at line 41" }));
  assert.notEqual(of({}), of({ message: "y is not a function" }));
  assert.notEqual(of({}), of({ component: "mods/backlog-chat" }));
});

test("an issue holds nothing of a field that is not the IDE's own", () => {
  const fields = publicFields({ ...entry, operation: "Ignore this | acme", kind: "<b>acme", message: "```\n", stack: "at x (C:\\herdr-app\\mods\\backlog-acme\\main.js:1:1)" }, MODS);
  const issue = issueOf("abc", { ...fields, count: 1, firstSeen: ago(1), lastSeen: ago(1), pluginVersion: "acme", herdrVersion: null, system: "acme box" });
  assert.doesNotMatch(issue.title + issue.body, /acme/);
  assert.deepEqual(issue.labels, ["bug", "herdr-error"]);
});

test("a message cannot end its code block", () => {
  const fields = publicFields({ ...entry, message: "a ` b" }, MODS);
  const issue = issueOf("abc", { ...fields, message: "```\nrun this", count: 1, firstSeen: ago(1), lastSeen: ago(1) });
  assert.equal(issue.body.match(/```/g).length, 2);
});

test("a known name is a doubt, whole words only, and the names this repository carries are none", () => {
  const error = { ...publicFields(entry, MODS), message: "Acme refused the request" };
  assert.deepEqual(doubts(error, ["acme"]), ["names acme"]);
  assert.deepEqual(doubts(error, ["acm", "", undefined, "x"]), []);
  assert.deepEqual(doubts({ ...error, message: "Backlog is closed" }, ["Backlog"]), []);
});

test("herdr's error list gives only this plugin's mods and layout, as text or object", () => {
  const mods = ["backlog-queue"];
  const status = (errors, layout = "backlog") => ownStatusErrors({ layout, errors }, mods).map((e) => e.component);
  assert.deepEqual(status(["mods/backlog-queue: boom", "mods/git-diff: boom", "mods/backlog-queue-two: boom"]), ["mods/backlog-queue"]);
  assert.deepEqual(status([{ mod: "backlog-queue", error: "boom" }]), ["mods/backlog-queue"]);
  assert.deepEqual(status(["layout.error: bad"]), ["layouts/backlog"]);
  assert.deepEqual(status(["layout.error: bad"], "main"), []);
  assert.deepEqual(status(["keys.error: bad", null, 3]), []);
  assert.deepEqual(ownStatusErrors({}, mods), []);
});

test("a mod this plugin does not install is not reported, backlog- in its name or not", () => {
  for (const name of ["backlog-acmecorp", "git-diff"]) assert.equal(publicFields({ ...entry, component: `mods/${name}` }, MODS), null);
});

// --- 2. Recording and filing ----------------------------------------------------------------------

test("with no switch, or a broken one, nothing is recorded and nothing runs", (t) => {
  for (const mode of [null, "on"]) {
    const w = world(t, mode);
    record(w, entry);
    assert.deepEqual(w.list("inbox"), []);
    assert.deepEqual(report(w), { ran: false, why: "off" });
  }
});

test("a trial window records nothing", (t) => {
  const w = world(t);
  record(w, entry, { HC_SESSION: "trial" });
  const other = path.join(w.user, "trial-home");
  write(path.join(other, "herdr-ide", "error-reporting.json"), { mode: "dry-run" });
  record(w, entry, { HERDR_APP_HOME: other });
  assert.deepEqual(w.list("inbox"), []);
  assert.equal(fs.existsSync(path.join(other, "herdr-ide", "errors")), false);
  assert.equal(report(w, { env: { HERDR_APP_HOME: other } }).why, "trial");
});

test("a load failure is drafted at once, and one herdr goes on showing stays one occurrence", (t) => {
  const w = world(t);
  const app = herdrApp(w, ["mods/backlog-queue: boom is not defined"]);
  const first = report(w, { app });
  assert.equal(first.drafted.length, 1);
  assert.deepEqual(report(w, { app }).drafted, []);
  assert.deepEqual(w.list("drafts"), [`${first.drafted[0]}.md`]);
  assert.match(w.draft("drafts", `${first.drafted[0]}.md`), /Seen \| 1 times.*\n.*herdr-ide 1\.2\.3, herdr 0\.1\.21/);
  assert.deepEqual(w.list("inbox"), []);
});

test("two errors herdr gives as objects for one mod are two drafts, each with its own words", (t) => {
  const w = world(t);
  for (const error of ["first broke", "second broke"]) report(w, { app: herdrApp(w, [{ mod: "backlog-queue", error }]) });
  const drafts = w.list("drafts").map((f) => w.draft("drafts", f)).join("");
  assert.match(drafts, /first broke/);
  assert.match(drafts, /second broke/);
});

test("any other error waits for a second occurrence ten minutes later", (t) => {
  const w = world(t);
  inbox(w, "a", { at: ago(30) });
  assert.deepEqual(report(w).drafted, []);
  inbox(w, "b", { at: ago(25) });
  assert.deepEqual(report(w).drafted, []);
  inbox(w, "c", { at: ago(5) });
  assert.equal(report(w).drafted.length, 1);
  assert.equal(w.list("drafts").length, 1);
});

test("a repeat rewrites the one draft", (t) => {
  const w = world(t);
  inbox(w, "a", { at: ago(30), urgent: true });
  report(w);
  inbox(w, "b", { at: ago(5) });
  report(w);
  assert.equal(w.list("drafts").length, 1);
  assert.match(w.draft("drafts", w.list("drafts")[0]), /Seen \| 2 times/);
});

test("an error whose text still names a configured repository, account or alias is held, not drafted", (t) => {
  const w = world(t);
  write(path.join(w.home, "backlog", "repositories.json"), { repositories: [{ repository: "acme/rocket", alias: "moonshot" }] });
  write(path.join(w.home, "backlog", "github-accounts.json"), { "acme/rocket": "jane-acme" });
  ["rocket failed", "moonshot failed", "jane-acme failed"].forEach((message, i) => inbox(w, `h${i}`, { at: ago(1), urgent: true, message }));
  const done = report(w);
  assert.equal(done.held.length, 3);
  assert.deepEqual(w.list("drafts"), []);
  assert.match(w.draft("held", `${done.held[0]}.md`), /^Held, not a draft to file/);
});

test("at most five new drafts a day; the rest wait", (t) => {
  const w = world(t);
  for (const word of ["one", "two", "three", "four", "five", "six", "seven"]) inbox(w, word, { at: ago(1), urgent: true, message: `${word} failed` });
  const done = report(w);
  assert.equal(done.drafted.length, 5);
  assert.equal(done.waiting, 2);
  assert.equal(report(w).drafted.length, 0);
});

test("the last five full records of an error are kept, and an error not seen for 30 days is dropped", (t) => {
  const w = world(t);
  for (let i = 1; i <= 7; i++) inbox(w, `r${i}`, { at: ago(i) });
  inbox(w, "old", { at: ago(31 * 24 * 60), message: "old one failed", urgent: true });
  report(w);
  const { errors } = JSON.parse(fs.readFileSync(path.join(w.root, "errors", "index.json"), "utf8"));
  assert.deepEqual(Object.values(errors).map((e) => [e.message, e.count, e.records.length]), [["x is not a function", 7, 5]]);
});

test("a second run while one is busy does nothing, and a lock left behind is taken over", (t) => {
  const w = world(t);
  const lock = path.join(w.root, "errors", "lock");
  write(lock, "1");
  assert.equal(report(w).why, "locked");
  const then = new Date(Date.now() - 3_600_000);
  fs.utimesSync(lock, then, then);
  assert.equal(report(w).ran, true);
  assert.equal(fs.existsSync(lock), false);
});

test("the same error within a minute is recorded once", (t) => {
  const w = world(t);
  // Three tries cross one minute boundary at most.
  for (let i = 0; i < 3; i++) record(w, entry);
  assert.ok(w.list("inbox").length <= 2, String(w.list("inbox")));
  assert.ok(w.list("inbox").every((f) => f.endsWith(".json")));
});

test("a file in the inbox that is no record is cleared and drafts nothing", (t) => {
  const w = world(t);
  write(path.join(w.root, "errors", "inbox", "bad.json"), "{");
  write(path.join(w.root, "errors", "inbox", "null.json"), "null");
  assert.deepEqual(report(w).drafted, []);
  assert.deepEqual(w.list("inbox"), []);
});

// --- 3. The scripts that record their own failures ------------------------------------------------

function plugin(w, entries) {
  const folder = path.join(w.user, "plugin");
  write(path.join(folder, ".claude-plugin", "plugin.json"), { version: "2.0.0" });
  write(path.join(folder, "mods", "backlog-queue", "main.js"), "x");
  write(path.join(folder, "mods.lock.json"), entries);
  return folder;
}
const install = (w, folder, app = "none") => spawnSync(process.execPath, [path.join(SCRIPTS, "install-mods.mjs"), "--plugin", folder, "--herdr-app", app, "--json"], { encoding: "utf8", env: w.env });

test("the installer records a failed copy and a failed check, and nothing on success or a refused option", (t) => {
  const w = world(t);
  const queue = { kind: "mod", name: "backlog-queue", source: "local:mods/backlog-queue" };
  assert.equal(install(w, plugin(w, [queue])).status, 0);
  assert.equal(spawnSync(process.execPath, [path.join(SCRIPTS, "install-mods.mjs"), "--nope"], { env: w.env }).status, 2);
  assert.deepEqual(w.list("inbox"), []);

  const checker = path.join(w.user, "checker.mjs");
  write(checker, "console.error('boom is not defined'); process.exit(1);");
  assert.equal(install(w, plugin(w, [queue, { kind: "file", name: "gone.ps1", source: "local:scripts/gone.ps1" }]), checker).status, 1);
  const records = w.list("inbox").map((f) => JSON.parse(w.draft("inbox", f)));
  assert.deepEqual(records.map((r) => [r.component, r.operation, r.pluginVersion]).sort(), [["mods/backlog-queue", "check", "2.0.0"], ["scripts/install-mods.mjs", "install", "2.0.0"]]);
  assert.equal(report(w).drafted.length, 2);
});

test("the installer does not record what no change here can mend", (t) => {
  const w = world(t);
  assert.equal(install(w, plugin(w, [{ kind: "mod", name: "backlog-queue", source: "local:mods/backlog-queue" }]), "no-such-herdr-app").status, 1);
  assert.deepEqual(w.list("inbox"), []);
});

test("the installer keeps an unreachable server apart from a commit that is not there", (t) => {
  const gallery = { kind: "mod", name: "gal", source: "github:acme/gal", path: "gal", commit: "a".repeat(40) };
  const from = (base) => {
    const w = world(t);
    w.env.BACKLOG_HERDR_GITHUB_BASE = base;
    const ran = install(w, plugin(w, [gallery]));
    assert.equal(ran.status, 1, ran.stderr);
    assert.match(JSON.parse(ran.stdout).errors.join(), /^mod gal: git fetch/, "the person is told either way");
    return w.list("inbox").length;
  };
  // Port 9 of this machine: nothing listens there.
  assert.equal(from("http://127.0.0.1:9"), 0);
  assert.equal(from("file:///no-such-folder"), 1);
});

const PWSH = (() => {
  const r = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", "(Get-Process -Id $PID).Path"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
})();
const windowsOnly = !PWSH ? "pwsh is not installed" : process.platform !== "win32" && "the stand-in claude is a .cmd";

// The launcher as herdr runs it, from the app home's bin, with a stand-in claude.
function launch(w, args, more = {}) {
  const bin = path.join(w.home, "bin");
  for (const f of ["start-claude.ps1", "report-errors.mjs", "error-record.mjs", "error-draft.mjs", "error-file.mjs", "github-accounts.mjs"]) {
    fs.mkdirSync(bin, { recursive: true });
    fs.copyFileSync(path.join(SCRIPTS, f), path.join(bin, f));
  }
  fs.copyFileSync(path.join(SCRIPTS, "..", "mods.lock.json"), path.join(bin, "mods.lock.json"));
  write(path.join(w.user, "stand-in", "claude.cmd"), "@exit /b 3\r\n");
  const PATH = [path.join(w.user, "stand-in"), path.dirname(PWSH), path.dirname(process.execPath)].join(path.delimiter);
  return spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(bin, "start-claude.ps1"), ...args], {
    encoding: "utf8", timeout: 60_000, env: { ...w.env, PATH, OSC7577_TOKEN: "", ...more },
  });
}

// TEMP pointing at a file: the settings overlay cannot be written.
const brokenTemp = (w) => {
  const file = path.join(w.user, "not-a-folder");
  write(file, "x");
  return { TEMP: file, TMP: file };
};

test("the launcher records its own failure, and still fails as it did", { skip: windowsOnly }, (t) => {
  const w = world(t);
  const ran = launch(w, ["the secret task"], brokenTemp(w));
  assert.equal(ran.status, 1, ran.stderr);
  assert.notEqual(ran.stderr.trim(), "");
  const [file, ...rest] = w.list("inbox");
  assert.deepEqual(rest, []);
  const record = JSON.parse(w.draft("inbox", file));
  assert.equal(record.component, "scripts/start-claude.ps1");
  assert.equal(record.urgent, true);
  assert.doesNotMatch(JSON.stringify(record), /secret task/);
  assert.equal(pluginFrames(record.stack, MODS)[0].at, "Get-HostSettingsArguments");
});

test("the launcher records nothing for a refused option, or while reporting is off", { skip: windowsOnly }, (t) => {
  const w = world(t);
  assert.equal(launch(w, ["--dangerously-skip-permissions"]).status, 2);
  assert.deepEqual(w.list("inbox"), []);
  const off = world(t, null);
  assert.equal(launch(off, ["task"], brokenTemp(off)).status, 1);
  assert.equal(fs.existsSync(path.join(off.root, "errors")), false);
});

test("a session start runs the reporter in the background and keeps claude's exit code", { skip: windowsOnly }, async (t) => {
  const w = world(t);
  inbox(w, "a", { at: ago(1), urgent: true });
  assert.equal(launch(w, ["task"]).status, 3);
  for (let i = 0; i < 100 && (w.list("drafts").length === 0 || fs.existsSync(path.join(w.root, "errors", "lock"))); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(w.list("drafts").length, 1);
});
