// The Backlog mods' self-update: mods/backlog-area/mods-update.js, and scripts/install-mods.mjs end
// to end into temp folders (a fake plugin, a git repo standing in for GitHub, a fake checker).
//   node --test plugins/herdr-ide/tests/install-mods.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  STAMP_FILE,
  appHomeFrom,
  copyOrder,
  installedPluginFrom,
  localSourceOf,
  lockEntriesFrom,
  newestPluginIn,
  stampFrom,
  stampPath,
  stampText,
  targetOf,
  updateState,
  updateText,
} from "../mods/backlog-area/mods-update.js";
import { compareVersions } from "../mods/backlog-area/versions.js";
import { install } from "../scripts/install-mods.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(ROOT, "scripts", "install-mods.mjs");
const SHA = "0123456789abcdef0123456789abcdef01234567";

test("a temporary folder that cannot be removed is a fault, not a crash", (t) => {
  const plugin = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-"));
  t.after(() => fs.rmSync(plugin, { recursive: true, force: true }));
  fs.mkdirSync(path.join(plugin, ".claude-plugin"));
  fs.writeFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), '{ "version": "1.2.3" }');
  fs.writeFileSync(path.join(plugin, "mods.lock.json"), "[]");
  const { rmSync } = fs;
  let left = null;
  const mocked = t.mock.method(fs, "rmSync", (folder) => { left = folder; throw new Error("EBUSY"); });
  const faults = [];
  const summary = install({ plugin, home: path.join(plugin, "home"), herdrApp: "none", onFault: (f) => faults.push(f) });
  mocked.mock.restore();
  rmSync(left, { recursive: true, force: true });
  assert.equal(summary.stamped, true);
  assert.deepEqual(faults, [{ mod: null, message: "The temporary folder could not be removed: EBUSY" }]);
});

// --- 1. The pure module ---------------------------------------------------------------------------

test("compareVersions orders x.y.z numerically and ignores a prerelease", () => {
  assert.equal(compareVersions("0.17.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.9.9", "0.17.0"), -1);
  assert.equal(compareVersions("1.2.3", "v1.2.3"), 0);
  assert.equal(compareVersions("1.2.3-beta.1", "1.2.3"), 0);
  assert.equal(compareVersions("1.10.0", "1.9.0"), 1);
  assert.equal(compareVersions("nonsense", "0.0.1"), -1);
  assert.equal(compareVersions("0.0.1", null), 1);
});

test("installedPluginFrom picks the newest herdr-ide install of any marketplace", () => {
  const text = JSON.stringify({
    version: 2,
    plugins: {
      "backlog-tools@jsdotnet-backlog": [{ scope: "user", installPath: "C:\\x\\tools\\9.0.0", version: "9.0.0" }],
      "herdr-ide@jsdotnet-backlog": [
        { scope: "user", installPath: "C:\\Users\\me\\.claude\\plugins\\cache\\jsdotnet-backlog\\herdr-ide\\0.15.1", version: "0.15.1" },
      ],
      "herdr-ide@jsdotnet-herdr": [
        { scope: "project", installPath: "C:\\Users\\me\\.claude\\plugins\\cache\\jsdotnet-herdr\\herdr-ide\\0.17.0\\", version: "0.17.0" },
      ],
      "herdr-ide@other": [{ scope: "user", installPath: "/x/old", version: "0.2.0" }, { scope: "user", version: "5.0.0" }],
    },
  });
  assert.deepEqual(installedPluginFrom(text), {
    version: "0.17.0",
    installPath: "C:/Users/me/.claude/plugins/cache/jsdotnet-herdr/herdr-ide/0.17.0",
  });
  assert.equal(installedPluginFrom(JSON.stringify({ plugins: { "backlog-tools@x": [] } })), null);
  assert.equal(installedPluginFrom("not json"), null);
  assert.equal(installedPluginFrom(null), null);
});

test("newestPluginIn picks the newest install across the Claude folders, the first folder's on a tie", async () => {
  const installed = (folder, version) => JSON.stringify({
    version: 2,
    plugins: { "herdr-ide@jsdotnet-herdr": [{ scope: "user", installPath: `${folder}/plugins/cache/herdr-ide/${version}`, version }] },
  });
  const files = {
    "C:/Users/me/.claude/plugins/installed_plugins.json": installed("C:/Users/me/.claude", "0.17.0"),
    "D:/accounts/work/plugins/installed_plugins.json": installed("D:/accounts/work", "0.18.0"),
    "D:/accounts/tie/plugins/installed_plugins.json": installed("D:/accounts/tie", "0.18.0"),
    "D:/accounts/none/plugins/installed_plugins.json": JSON.stringify({ plugins: {} }),
  };
  const read = async (file) => {
    if (file.startsWith("D:/accounts/broken/")) throw new Error("refused");
    return files[file] ?? null;
  };
  const newest = async (...folders) => (await newestPluginIn(folders, read))?.installPath ?? null;
  const home = "C:/Users/me/.claude";
  const work = "D:/accounts/work/plugins/cache/herdr-ide/0.18.0";

  // Only an account's folder holds the plugin: ~/.claude has no file.
  assert.equal(await newest("C:/Users/other/.claude", "D:/accounts/work"), work);
  assert.equal(await newest(home, "D:/accounts/work"), work);
  assert.equal(await newest("D:/accounts/work", home), work);
  assert.equal(await newest(home, "D:/accounts/work", "D:/accounts/tie"), work);
  // A folder that cannot be read, or holds no herdr-ide, leaves the others.
  assert.equal(await newest("D:/accounts/broken", "D:/accounts/none", "D:/accounts/work"), work);
  assert.equal(await newest("D:/accounts/broken", "D:/accounts/none"), null);
});

test("the stamp reads back what stampText wrote, and nothing else", () => {
  const text = stampText({ version: "0.17.0", at: "2026-12-08T10:00:00.000Z" });
  assert.deepEqual(stampFrom(text), { version: "0.17.0", at: "2026-12-08T10:00:00.000Z" });
  assert.equal(stampFrom(null), null);
  assert.equal(stampFrom("{"), null);
  assert.equal(stampFrom(JSON.stringify({ version: "latest" })), null);
  assert.equal(stampPath("C:\\Users\\me\\.config\\herdr-app\\"), `C:/Users/me/.config/herdr-app/${STAMP_FILE}`);
});

test("updateState offers a newer plugin, or any plugin over no stamp, and nothing else", () => {
  const plugin = { version: "0.17.0", installPath: "/p" };
  assert.deepEqual(updateState(plugin, null), { available: true, installed: null, offered: "0.17.0" });
  assert.deepEqual(updateState(plugin, { version: "0.16.2" }), { available: true, installed: "0.16.2", offered: "0.17.0" });
  assert.deepEqual(updateState(plugin, { version: "0.17.0" }), { available: false, installed: "0.17.0", offered: "0.17.0" });
  assert.deepEqual(updateState(plugin, { version: "0.18.0" }), { available: false, installed: "0.18.0", offered: "0.17.0" });
  assert.deepEqual(updateState(null, { version: "0.17.0" }), { available: false, installed: "0.17.0", offered: null });
  assert.deepEqual(updateState(null, null), { available: false, installed: null, offered: null });
});

test("updateText says what the state is in one line, and offers Update only while available", () => {
  const plugin = { version: "0.17.0", installPath: "/p" };
  assert.equal(updateText(updateState(plugin, null)), "Mods 0.17.0 available — installed version unknown");
  assert.equal(updateText(updateState(plugin, { version: "0.16.2" })), "Mods 0.17.0 available — installed 0.16.2");
  assert.equal(updateText(updateState(plugin, { version: "0.17.0" })), "Mods up to date (0.17.0)");
  assert.equal(updateText(updateState(plugin, { version: "0.18.0" })), "Mods up to date (0.18.0)");
  assert.equal(updateText(updateState(null, { version: "0.17.0" })), "Mods 0.17.0 installed — no herdr-ide plugin found");
  assert.equal(updateText(updateState(null, null)), "Mods version unknown: no herdr-ide plugin found");
});

test("appHomeFrom keeps agent-settings' rule", () => {
  assert.equal(appHomeFrom({ HERDR_APP_HOME: "D:\\h\\" }, "C:\\Users\\me"), "D:/h");
  assert.equal(appHomeFrom({}, "C:\\Users\\me"), "C:/Users/me/.config/herdr-app");
});

test("the real mods.lock.json passes lockEntriesFrom", () => {
  const entries = lockEntriesFrom(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"));
  assert.ok(entries.length > 0);
  for (const e of entries.filter((x) => x.source.startsWith("local:"))) {
    assert.ok(fs.existsSync(localSourceOf(e, ROOT)), `${e.name}: ${e.source} exists`);
  }
  assert.equal(copyOrder(entries).at(-1).name, "backlog-area");
});

test("the real mods.lock.json names every mods/ folder once, and each holds a mod.json that parses", () => {
  const locked = lockEntriesFrom(fs.readFileSync(path.join(ROOT, "mods.lock.json"), "utf8"))
    .filter((e) => e.kind === "mod" && e.source.startsWith("local:mods/"));
  for (const e of locked) assert.equal(e.source, `local:mods/${e.name}`, `${e.name}: source names its own folder`);
  const folders = fs.readdirSync(path.join(ROOT, "mods"), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);
  assert.deepEqual(locked.map((e) => e.name).sort(), folders.sort(), "mods/ folders and the lock's local mods");
  for (const name of folders) {
    const file = path.join(ROOT, "mods", name, "mod.json");
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(file, "utf8")), `mods/${name}/mod.json parses`);
  }
});

test("lockEntriesFrom names the entry that breaks the README's rules", () => {
  const bad = (entry, pattern) => assert.throws(() => lockEntriesFrom(JSON.stringify([entry])), pattern);
  assert.throws(() => lockEntriesFrom("{"), /not JSON/);
  assert.throws(() => lockEntriesFrom("{}"), /not a list/);
  bad("x", /entry 1 is not an object/);
  bad({ kind: "theme", name: "a", source: "local:a" }, /entry 1 \(a\): kind/);
  bad({ kind: "mod", name: "../a", source: "local:a" }, /plain name/);
  bad({ kind: "mod", name: "a/b", source: "local:a" }, /plain name/);
  bad({ kind: "mod", name: "a" }, /source is missing/);
  bad({ kind: "mod", name: "a", source: "local:../outside" }, /inside the plugin folder/);
  bad({ kind: "mod", name: "a", source: "local:/abs" }, /inside the plugin folder/);
  bad({ kind: "mod", name: "a", source: "local:C:/abs" }, /inside the plugin folder/);
  bad({ kind: "mod", name: "a", source: "local:mods\\a" }, /inside the plugin folder/);
  bad({ kind: "mod", name: "a", source: "local:mods/a", commit: SHA }, /github sources only/);
  bad({ kind: "mod", name: "a", source: "npm:a" }, /github:<owner>\/<repo> or local/);
  bad({ kind: "mod", name: "a", source: "github:o/r", commit: SHA }, /needs a path/);
  bad({ kind: "mod", name: "a", source: "github:o/r", path: "../x", commit: SHA }, /needs a path/);
  bad({ kind: "mod", name: "a", source: "github:o/r", path: "mods/a", commit: "abc123" }, /40-character/);
  bad({ kind: "mod", name: "a", source: "github:o/r", path: "mods/a", commit: SHA.toUpperCase() }, /40-character/);
  assert.throws(() => lockEntriesFrom(JSON.stringify([
    { kind: "mod", name: "a", source: "local:a" },
    { kind: "mod", name: "a", source: "local:b" },
  ])), /entry 2 \(a\): a second mod named a/);
  // The same name under two kinds is two entries.
  assert.equal(lockEntriesFrom(JSON.stringify([
    { kind: "mod", name: "a", source: "local:a" },
    { kind: "file", name: "a", source: "local:b" },
  ])).length, 2);
  const [gh] = lockEntriesFrom(JSON.stringify([{ kind: "mod", name: "g", source: "github:own-er/re.po", path: "mods/g", commit: SHA }]));
  assert.equal(gh.owner, "own-er");
  assert.equal(gh.repo, "re.po");
});

test("targetOf and localSourceOf place each kind, and refuse an escaping path", () => {
  assert.equal(targetOf({ kind: "mod", name: "m" }, "H:\\home\\"), "H:/home/mods/m");
  assert.equal(targetOf({ kind: "layout", name: "backlog" }, "/h"), "/h/layouts/backlog.json");
  assert.equal(targetOf({ kind: "file", name: "start-claude.ps1" }, "/h"), "/h/bin/start-claude.ps1");
  assert.throws(() => targetOf({ kind: "x", name: "m" }, "/h"));
  assert.equal(localSourceOf({ name: "m", source: "local:mods/m" }, "C:\\p\\"), "C:/p/mods/m");
  assert.throws(() => localSourceOf({ name: "m", source: "local:../m" }, "/p"), /not a path inside/);
  assert.throws(() => localSourceOf({ name: "m", source: "local:mods/../../m" }, "/p"), /not a path inside/);
  assert.throws(() => localSourceOf({ name: "m", source: "github:o/r" }, "/p"), /not a path inside/);
});

// --- 2. The script end to end ---------------------------------------------------------------------

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

// A temp world: a GitHub stand-in holding gallery/repo with mods/gal at a commit, a plugin whose
// lock names a local mod, backlog-area, a layout, a file and that github mod, and an app home
// with a stale file in the local mod and a sibling mod the lock does not name.
function world() {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), "install-mods-test-"));
  const github = path.join(top, "github");
  const repo = path.join(github, "gallery", "repo.git");
  write(path.join(repo, "mods", "gal", "main.js"), "export default 1;\n");
  write(path.join(repo, "mods", "gal", "mod.json"), "{}\n");
  write(path.join(repo, "mods", "other", "main.js"), "other\n");
  git(repo, "init", "-q");
  git(repo, "-c", "user.email=t@t", "-c", "user.name=t", "add", ".");
  git(repo, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "gal");
  const commit = git(repo, "rev-parse", "HEAD");

  const plugin = path.join(top, "plugin");
  write(path.join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "herdr-ide", version: "9.1.0" }));
  write(path.join(plugin, "mods", "demo", "main.js"), "demo v2\n");
  write(path.join(plugin, "mods", "demo", "icons", "a.svg"), "<svg/>\n");
  write(path.join(plugin, "mods", "backlog-area", "main.js"), "area v2\n");
  write(path.join(plugin, "layouts", "backlog.json"), "{\"v\":2}\n");
  write(path.join(plugin, "scripts", "start-claude.ps1"), "# v2\n");
  write(path.join(plugin, "mods.lock.json"), JSON.stringify([
    { kind: "mod", name: "backlog-area", source: "local:mods/backlog-area" },
    { kind: "mod", name: "demo", source: "local:mods/demo" },
    { kind: "mod", name: "gal", source: "github:gallery/repo", path: "mods/gal", commit },
    { kind: "layout", name: "backlog", source: "local:layouts/backlog.json" },
    { kind: "file", name: "start-claude.ps1", source: "local:scripts/start-claude.ps1" },
  ]));

  const home = path.join(top, "home");
  write(path.join(home, "mods", "demo", "main.js"), "demo v1\n");
  write(path.join(home, "mods", "demo", "stale.js"), "gone in v2\n");
  write(path.join(home, "mods", "demo", "old", "deep.js"), "gone in v2\n");
  write(path.join(home, "mods", "unnamed", "main.js"), "not ours\n");
  write(path.join(home, "layouts", "other.json"), "{}\n");

  // The checker logs the order it saw the mods in and fails any mod named in FAIL_MOD.
  const checker = path.join(top, "checker.mjs");
  write(checker, [
    "import fs from 'node:fs'; import path from 'node:path';",
    "const [cmd, folder] = process.argv.slice(2);",
    "if (cmd !== 'check') process.exit(3);",
    "fs.appendFileSync(process.env.CHECK_LOG, path.basename(folder) + '\\n');",
    "if (path.basename(folder) === process.env.FAIL_MOD) { console.error('broken mod'); process.exit(1); }",
    "console.log('ok');",
  ].join("\n"));
  return { top, plugin, home, checker, commit, log: path.join(top, "checks.log") };
}

function runScript(w, env = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, "--plugin", w.plugin, "--home", w.home, "--herdr-app", w.checker, "--json"], {
    encoding: "utf8",
    env: { ...process.env, BACKLOG_HERDR_GITHUB_BASE: path.join(w.top, "github"), CHECK_LOG: w.log, FAIL_MOD: "", ...env },
  });
  return { code: r.status, summary: JSON.parse(r.stdout.trim()), stderr: r.stderr };
}

const read = (...parts) => fs.readFileSync(path.join(...parts), "utf8");

test("install-mods copies every entry, prunes the mod folders, checks, and stamps", () => {
  const w = world();
  try {
    const { code, summary, stderr } = runScript(w);
    assert.equal(code, 0, stderr + JSON.stringify(summary));
    assert.equal(summary.version, "9.1.0");
    assert.equal(summary.stamped, true);
    assert.deepEqual(summary.copied, ["mod:demo", "mod:gal", "layout:backlog", "file:start-claude.ps1", "mod:backlog-area"]);
    assert.deepEqual(summary.removed.sort(), ["demo/old/deep.js", "demo/stale.js"]);
    assert.deepEqual(summary.checks.map((c) => [c.name, c.ok]), [["demo", true], ["gal", true], ["backlog-area", true]]);

    assert.equal(read(w.home, "mods", "demo", "main.js"), "demo v2\n");
    assert.equal(read(w.home, "mods", "demo", "icons", "a.svg"), "<svg/>\n");
    assert.equal(fs.existsSync(path.join(w.home, "mods", "demo", "stale.js")), false);
    assert.equal(fs.existsSync(path.join(w.home, "mods", "demo", "old")), false);
    assert.equal(read(w.home, "mods", "gal", "main.js"), "export default 1;\n");
    assert.equal(fs.existsSync(path.join(w.home, "mods", "other")), false, "only the entry's path is taken");
    assert.equal(read(w.home, "mods", "backlog-area", "main.js"), "area v2\n");
    assert.equal(read(w.home, "layouts", "backlog.json"), "{\"v\":2}\n");
    assert.equal(read(w.home, "bin", "start-claude.ps1"), "# v2\n");
    assert.equal(read(w.home, "mods", "unnamed", "main.js"), "not ours\n", "a mod the lock does not name is left alone");
    assert.equal(read(w.home, "layouts", "other.json"), "{}\n");

    const stamp = stampFrom(read(w.home, ...STAMP_FILE.split("/")));
    assert.equal(stamp.version, "9.1.0");
    assert.ok(!Number.isNaN(Date.parse(stamp.at)));
    assert.equal(updateState({ version: "9.1.0" }, stamp).available, false);
  } finally {
    fs.rmSync(w.top, { recursive: true, force: true });
  }
});

test("install-mods does not stamp, and exits 1, when a check fails", () => {
  const w = world();
  try {
    write(path.join(w.home, ...STAMP_FILE.split("/")), stampText({ version: "9.0.0", at: "then" }));
    const { code, summary } = runScript(w, { FAIL_MOD: "gal" });
    assert.equal(code, 1);
    assert.equal(summary.stamped, false);
    assert.deepEqual(summary.checks.filter((c) => !c.ok).map((c) => [c.name, c.output]), [["gal", "broken mod"]]);
    assert.equal(stampFrom(read(w.home, ...STAMP_FILE.split("/"))).version, "9.0.0", "the old stamp stays, so the update stays on offer");
  } finally {
    fs.rmSync(w.top, { recursive: true, force: true });
  }
});

test("install-mods does not stamp when a github commit cannot be fetched", () => {
  const w = world();
  try {
    const lock = JSON.parse(read(w.plugin, "mods.lock.json"));
    lock.find((e) => e.name === "gal").commit = SHA;
    write(path.join(w.plugin, "mods.lock.json"), JSON.stringify(lock));
    const { code, summary } = runScript(w);
    assert.equal(code, 1);
    assert.equal(summary.stamped, false);
    assert.match(summary.errors.join("\n"), /mod gal: git fetch/);
    assert.ok(summary.copied.includes("mod:demo"), "the other entries are still copied");
    assert.equal(fs.existsSync(path.join(w.home, ...STAMP_FILE.split("/"))), false);
  } finally {
    fs.rmSync(w.top, { recursive: true, force: true });
  }
});

test("install-mods refuses a lock file that breaks the rules and copies nothing", () => {
  const w = world();
  try {
    write(path.join(w.plugin, "mods.lock.json"), JSON.stringify([{ kind: "mod", name: "demo", source: "local:../escape" }]));
    const { code, summary } = runScript(w);
    assert.equal(code, 1);
    assert.deepEqual(summary.copied, []);
    assert.match(summary.errors.join("\n"), /inside the plugin folder/);
    assert.equal(read(w.home, "mods", "demo", "main.js"), "demo v1\n");
  } finally {
    fs.rmSync(w.top, { recursive: true, force: true });
  }
});
