// The IDE's own repository list: its file, its changes, what the dialog learns through git, and that
// no mod asks the Backlog app for it.
//   node --test plugins/herdr-ide/tests/repositories.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  REPOSITORIES_CHANGED, REPOSITORIES_TAB, SETTINGS_ASK, entryOf, folderOf, listFrom, listText, readList, repositoriesPath, shownOf, withChange, withRepository, withoutRepository,
} from "../mods/backlog-area/repositories.js";
import { folderProblem, inspect, offerOf } from "../mods/backlog-area/find-repositories.js";
import { SETTINGS_TAB, SETTINGS_TABS } from "../mods/backlog-area/buttons.js";

const MODS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods");
const SHOP = { repository: "acme/webshop", alias: "shop", folder: "D:/src/webshop", shown: true, scout: false };
const API = { repository: "acme/api", alias: "api", folder: null, shown: false, scout: true };

test("a list written is read back as itself", () => {
  assert.deepEqual(listFrom(listText([SHOP, API])), { state: "ok", repositories: [SHOP, API], problem: null });
  assert.deepEqual(listFrom(`\uFEFF${listText([SHOP])}`).repositories, [SHOP], "saved by an editor with a byte order mark");
});

test("a missing or broken file reads as empty and says which", async () => {
  assert.deepEqual(listFrom(null), { state: "missing", repositories: [], problem: null });
  for (const text of ["", "{ half", "[]", "null", '{"repositories":{}}']) {
    const got = listFrom(text);
    assert.deepEqual([got.state, got.repositories], ["broken", []], text);
    assert.ok(got.problem, text);
  }
  const seen = [];
  await readList({ appHome: "C:\\h\\", read: async (p) => { seen.push(p); return null; } });
  assert.deepEqual(seen, [repositoriesPath("C:/h")]);
  const locked = await readList({ appHome: "C:/h", read: async () => { throw new Error("locked"); } });
  assert.deepEqual([locked.state, locked.problem], ["broken", "locked"], "there, but not readable");
});

test("an entry that cannot be read is left out and named, never dropped without a word", () => {
  const got = listFrom(JSON.stringify({ repositories: [SHOP, { repository: "nope" }, { repository: "ACME/webshop" }, { repository: "acme/rel", folder: "src/rel" }] }));
  assert.deepEqual(got.repositories, [SHOP]);
  assert.match(got.problem, /"nope" is no owner\/name/);
  assert.match(got.problem, /ACME\/webshop is listed twice/);
  assert.match(got.problem, /src\/rel is not an absolute folder/);
});

test("an entry's defaults: the repository's own name, no folder, shown, the scout off", () => {
  assert.deepEqual(listFrom('{"repositories":[{"repository":"acme/api"}]}').repositories, [{ repository: "acme/api", alias: "api", folder: null, shown: true, scout: false }]);
});

test("adding, changing, hiding and removing a repository", () => {
  let list = withRepository([], { repository: " acme/webshop ", folder: "D:\\src\\webshop\\" });
  assert.deepEqual(list, [{ ...SHOP, alias: "webshop" }]);
  assert.throws(() => withRepository(list, { repository: "Acme/Webshop" }), /already in the list/);
  assert.throws(() => withRepository(list, { repository: "webshop" }), /no owner\/name/);
  list = withRepository(list, { repository: "acme/api" });
  list = withChange(list, "ACME/webshop", { alias: "shop", shown: false });
  assert.deepEqual(list[0], { ...SHOP, shown: false });
  assert.deepEqual(shownOf(list).map((r) => r.repository), ["acme/api"]);
  assert.equal(folderOf(list, "acme/WEBSHOP"), "D:/src/webshop", "a hidden one keeps its folder");
  assert.equal(withChange(list, "acme/webshop", { alias: "  " })[0].alias, "webshop");
  assert.equal(withChange(list, "acme/webshop", { folder: null })[0].folder, null);
  assert.throws(() => withChange(list, "acme/webshop", { folder: "src" }), /not an absolute folder/);
  assert.throws(() => withChange(list, "acme/gone", { shown: true }), /not in the list/);
  assert.deepEqual(withoutRepository(list, "Acme/API").map((r) => r.repository), ["acme/webshop"]);
  assert.equal(entryOf(list, "acme/gone"), null);
});

test("the scout is on only where the file says true", () => {
  const read = (scout) => listFrom(JSON.stringify({ repositories: [{ repository: "acme/api", scout }] })).repositories[0].scout;
  assert.equal(read(true), true);
  for (const value of [undefined, null, false, "true", 1, {}]) assert.equal(read(value), false, JSON.stringify(value));
});

test("every change to an entry keeps its Scout switch, and the switch changes nothing else", () => {
  const on = withChange([SHOP, API], "Acme/Webshop", { scout: true });
  assert.deepEqual(on, [{ ...SHOP, scout: true }, API]);
  for (const change of [{ alias: "store" }, { alias: "" }, { folder: "D:/src/other" }, { folder: null }, { shown: false }]) {
    const kept = listFrom(listText(withChange(on, "acme/webshop", change))).repositories;
    assert.equal(kept[0].scout, true, JSON.stringify(change));
  }
  assert.equal(withRepository(on, { repository: "acme/new" })[0].scout, true, "adding another");
  assert.equal(withoutRepository(on, "acme/api")[0].scout, true, "removing another");
  assert.deepEqual(withChange(on, "acme/webshop", { scout: false }), [SHOP, API]);
});

// herdr's exec, on real git.
const exec = async (command, args) => {
  try {
    return { code: 0, stdout: execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    return { code: 1, stdout: "", stderr: String(e.stderr ?? "") };
  }
};
const real = (p) => fs.realpathSync.native(p).replace(/\\/g, "/").toLowerCase();

test("git tells a clone by its origin, from a folder inside it and from a worktree; a plain folder is none", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "repositories-"));
  try {
    const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, stdio: "ignore" });
    const clone = path.join(dir, "webshop");
    fs.mkdirSync(path.join(clone, "src"), { recursive: true });
    git(clone, "init");
    assert.equal((await inspect(clone, { exec })).repository, null, "no origin yet");
    git(clone, "remote", "add", "origin", "git@github.com:acme/webshop.git");
    git(clone, "commit", "--allow-empty", "-m", "first");
    git(clone, "worktree", "add", path.join(dir, "tree"));
    for (const folder of [clone, path.join(clone, "src"), path.join(dir, "tree")]) {
      const got = await inspect(folder, { exec });
      assert.equal(got.repository, "acme/webshop", folder);
      assert.equal(real(got.clone), real(clone), folder);
    }
    fs.mkdirSync(path.join(dir, "plain"));
    assert.deepEqual(await inspect(path.join(dir, "plain"), { exec }), { clone: null, repository: null, reason: "is no git clone." });
    assert.deepEqual(await inspect(path.join(dir, "gone"), { exec }), { clone: null, repository: null, reason: "is not there, or cannot be opened." });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a folder git could not look into is not called one without a clone", async () => {
  const said = async (answer) => (await inspect("D:/x", { exec: answer })).reason;
  assert.equal(await said(async () => { throw new Error("timed out"); }), "could not be checked: git did not answer.");
  assert.equal(await said(async () => ({ code: 128, stdout: "", stderr: "fatal: detected dubious ownership in repository at 'D:/x'\nTo add an exception" })), "could not be checked: detected dubious ownership in repository at 'D:/x'");
});

test("a folder that does not fit its repository says why", () => {
  const rows = [
    [{ clone: null, repository: null, reason: "is not there, or cannot be opened." }, "D:/x is not there, or cannot be opened."],
    [{ clone: null, repository: null }, "D:/x is no git clone."],
    [{ clone: "D:/x", repository: null }, "D:/x has no GitHub origin, so it cannot be checked against acme/api."],
    [{ clone: "D:/x", repository: "acme/webshop" }, "D:/x is a clone of acme/webshop, not acme/api."],
    [{ clone: "D:/x", repository: "Acme/API" }, null],
  ];
  for (const [inspected, said] of rows) assert.equal(folderProblem("D:/x", "acme/api", inspected), said);
});

test("the offer joins the folders' clones with the repositories known by name, once each", async () => {
  const origins = { "D:/src/webshop": "acme/webshop", "D:/src/api": "acme/api", "D:/src/listed": "acme/listed" };
  const asked = [];
  const fake = async (_command, args) => {
    if (args.includes("--git-common-dir")) asked.push(args[1]);
    const clone = args[1].replace(/\/sub$/, "");
    if (!origins[clone]) return { code: 128, stdout: "" };
    return { code: 0, stdout: args.includes("get-url") ? `https://github.com/${origins[clone]}.git\n` : `${clone}/.git\n` };
  };
  const offer = await offerOf({
    folders: ["D:\\src\\webshop", "d:/src/WEBSHOP/", "D:/src/webshop/sub", "D:/src/api", "D:/src/listed", "D:/notes", "", null],
    names: [{ repository: "Acme/Webshop", alias: "shop" }, { repository: "acme/far" }, { repository: "junk" }],
    listed: [{ repository: "acme/listed" }],
  }, { exec: fake });
  assert.deepEqual(offer.map((r) => [r.repository, r.alias]), [["acme/api", "api"], ["acme/far", "far"], ["Acme/Webshop", "shop"]]);
  assert.equal(offer[0].folder, "D:/src/api");
  assert.equal(offer[1].folder, null);
  assert.equal(offer[2].folder.toLowerCase(), "d:/src/webshop");
  assert.equal(asked.length, 5, "each folder asked once");
});

test("a mod opens the dialog's Repositories tab through the key the dialog reads", () => {
  assert.equal(SETTINGS_ASK, SETTINGS_TAB);
  assert.ok(SETTINGS_TABS.includes(REPOSITORIES_TAB));
  assert.equal(REPOSITORIES_CHANGED, "backlog.repositories");
});

test("no mod asks the Backlog app for its repositories", () => {
  const files = fs.readdirSync(MODS, { recursive: true }).map(String).filter((f) => /\.m?js$/.test(f));
  assert.ok(files.length > 50);
  assert.deepEqual(files.filter((f) => fs.readFileSync(path.join(MODS, f), "utf8").includes("list_" + "repositories")), []);
});
