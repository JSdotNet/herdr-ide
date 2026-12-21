// node --test plugins/backlog-herdr/mods/backlog-changes/change-notes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  KEEP_RESOLVED, MAX_BODY, MAX_QUOTE, addArgs, chapterArgs, countText, kindOf, deliveryText, isInside, noteFrom, notesFile, notesFor, withNote, withResolved,
} from "./change-notes.js";
import { argsOf, run } from "./change-notes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "change-notes.mjs");
const session = { terminal: "t7", claudeSession: "0b7c", entry: "aa02", root: "D:/work/a b", repository: "acme/webshop" };
const choice = { side: "new", line: 12, text: "x();" };
const head = { branch: "fix/total", commit: "c0ffee" };
const given = { worktree: "/w", path: "src/a.cs", line: 3, side: "new", body: "Why?" };
const stored = (home) => JSON.parse(fs.readFileSync(notesFile(home), "utf8"));
const slashed = (p) => p.replace(/\\/g, "/");

function appHome(t, name = "herdr-notes-") {
  const dir = slashed(fs.mkdtempSync(path.join(os.tmpdir(), name)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
const save = (home, over = {}, at = 1000) =>
  run([...addArgs({ session: { ...session, ...over }, path: "src/a.cs", choice, body: "Why?", head }), "--app-home", home], {}, at).note;

test("a saved note holds its line, the checkout it was made in and whom it is for", (t) => {
  const home = appHome(t);
  const note = save(home);
  assert.match(note.id, /^n[0-9a-f]{12}$/);
  assert.deepEqual(stored(home), [{
    id: note.id, repository: "acme/webshop", worktree: "D:/work/a b", branch: "fix/total", head: "c0ffee",
    path: "src/a.cs", side: "new", line: 12, quote: "x();", body: "Why?", terminal: "t7", session: "0b7c", entry: "aa02",
    createdAt: 1000, sentAt: null, state: "open", resolvedAt: null,
  }]);
});

test("a checkout with no GitHub remote, no branch and no commit keeps a note too", (t) => {
  const home = appHome(t);
  const note = run([...addArgs({ session: { terminal: "t9", root: "/w" }, path: "a", choice: { side: "old", line: 1, text: "" }, body: "x", head: null }), "--app-home", home], {}).note;
  for (const field of ["repository", "branch", "head", "quote", "session", "entry"]) assert.equal(note[field], null, field);
});

test("a note with a wrong line, side, path or body is refused, and nothing is stored", () => {
  const refused = [
    [{ line: 0 }, /line number/], [{ line: 1.5 }, /line number/], [{ line: NaN }, /line number/], [{ side: "left" }, /side is new or old/], [{ side: undefined }, /side is/],
    [{ path: "../a" }, /inside the repository/], [{ path: "/etc/a" }, /inside/], [{ path: "C:/a" }, /inside/], [{ path: "a\nb" }, /inside/], [{ path: undefined }, /inside/],
    [{ path: "..\\..\\a" }, /inside/], [{ path: "\\\\srv\\a" }, /inside/], [{ path: "a\u0085b" }, /inside/], [{ path: "a\u2028b" }, /inside/],
    [{ body: "  \n" }, /has words/], [{ body: "x".repeat(MAX_BODY + 1) }, /at most 8000/], [{ worktree: "" }, /worktree/],
  ];
  for (const [over, reason] of refused) assert.throws(() => noteFrom({ ...given, ...over }, "n1", 1), reason, JSON.stringify(over).slice(0, 60));
  assert.equal(noteFrom({ ...given, body: "x".repeat(MAX_BODY), quote: "y".repeat(MAX_QUOTE + 9) }, "n1", 1).quote.length, MAX_QUOTE + 1);
  for (const ok of ["a", "src/my file.cs", ".github/x.yml", "a..b"]) assert.equal(isInside(ok), true, ok);
});

test("an over-long note is refused before a process is started for it", () => {
  assert.throws(() => addArgs({ session, path: "a", choice, body: "x".repeat(MAX_BODY + 1), head }), /at most/);
});

test("resolving twice keeps the first time, and an unknown note says so", (t) => {
  const home = appHome(t);
  const { id } = save(home);
  assert.equal(run(["sent", "--id", id, "--app-home", home], {}, 5).note.sentAt, 5);
  run(["resolve", "--id", id, "--app-home", home], {}, 10);
  run(["resolve", "--id", id, "--app-home", home], {}, 20);
  const { state, sentAt, resolvedAt } = run(["read", "--id", id, "--app-home", home]).note;
  assert.deepEqual({ state, sentAt, resolvedAt }, { state: "resolved", sentAt: 5, resolvedAt: 10 });
  for (const verb of ["read", "sent", "resolve"]) assert.throws(() => run([verb, "--id", "n404", "--app-home", home]), /No note n404/);
});

test("the script refuses a command or a flag it does not know", () => {
  assert.throws(() => argsOf(["drop"]), /Unknown command/);
  assert.throws(() => argsOf(["toString"]), /Unknown command/);
  assert.throws(() => argsOf(["read"]), /takes --id/);
  assert.throws(() => argsOf(["read", "--id"]), /needs a value/);
  assert.throws(() => argsOf(["read", "--id", "n1", "--body", "x"]), /takes no --body/);
  assert.equal(argsOf(["add", "--body", "--id"]).body, "--id", "a note may look like a flag");
});

test("the app home is the flag's, else HERDR_APP_HOME's", (t) => {
  const home = appHome(t);
  run([...addArgs({ session, path: "a", choice, body: "x", head })], { HERDR_APP_HOME: home });
  assert.equal(stored(home).length, 1);
});

test("writers at the same time lose no note", async (t) => {
  const home = appHome(t);
  const writers = Array.from({ length: 12 }, (_, i) => new Promise((done) => {
    const args = [...addArgs({ session, path: `src/${i}.cs`, choice, body: `note ${i}`, head }), "--app-home", home];
    spawn(process.execPath, [SCRIPT, ...args], { stdio: "ignore" }).on("exit", done);
  }));
  assert.deepEqual([...new Set(await Promise.all(writers))], [0]);
  assert.deepEqual(stored(home).map((n) => n.path).sort(), Array.from({ length: 12 }, (_, i) => `src/${i}.cs`).sort());
});

test("a writer that died halfway leaves the list whole, and the next one writes past it", (t) => {
  const home = appHome(t), file = notesFile(home);
  const first = save(home);
  fs.writeFileSync(`${file}.1.2.x.tmp`, '[{ "id": "n');
  fs.writeFileSync(`${file}.lock`, "dead\n");
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(`${file}.lock`, old, old);
  const second = save(home);
  assert.deepEqual(stored(home).map((n) => n.id), [first.id, second.id]);
  assert.equal(fs.existsSync(`${file}.lock`), false);
});

test("only resolved notes are ever dropped, the longest resolved first", () => {
  const note = (id, state, resolvedAt = null) => ({ id, state, resolvedAt });
  const full = [note("open", "open"), note("just now", "resolved", 9999), ...Array.from({ length: KEEP_RESOLVED + 1 }, (_, i) => note(`r${i}`, "resolved", i))];
  const next = withNote(full, note("new", "open"));
  assert.deepEqual(next.slice(0, 3).map((n) => n.id), ["open", "just now", "r2"]);
  assert.equal(next.length, KEEP_RESOLVED + 2);
  assert.equal(next.at(-1).id, "new");
});

test("a session's notes are its transcript's, or its terminal's in the same worktree", () => {
  const at = (id, over) => ({ ...noteFrom({ ...given, worktree: session.root, terminal: "t7", session: "0b7c", ...over }, id, 1) });
  const notes = [at("same"), at("moved", { worktree: "D:/flow", terminal: "t3" }), at("resumed", { session: "older" }),
    at("reused", { session: "other", worktree: "D:/elsewhere" }), at("theirs", { session: "other", terminal: "t9" })];
  assert.deepEqual(notesFor(notes, session).map((n) => n.id), ["same", "moved", "resumed"]);
  assert.deepEqual(notesFor([at("x", { session: null, terminal: "t1" })], { terminal: "t2", root: session.root, claudeSession: null }), [], "two nulls are no match");
  assert.deepEqual(notesFor(null, session), []);
  assert.deepEqual(notesFor(notes, null), []);
  const done = withResolved(withResolved(notes, "same", 5), "moved", 9);
  assert.deepEqual(notesFor(done, session).map((n) => n.id), ["resumed", "moved", "same"], "open first, then the last resolved");
});

test("the footer counts the notes and the resolved among them", () => {
  assert.equal(countText([{ state: "open" }]), "1 note · kept on this computer");
  assert.equal(countText([{ state: "open" }, { state: "resolved" }]), "2 notes, 1 resolved · kept on this computer");
});

test("Send to session types one line: the file, the line, the note and its commands, never its words", () => {
  const text = deliveryText({ id: "n1", path: "src/a.cs", line: 12, side: "old", body: "secret words", quote: "secret code" }, "C:\\Users\\A B\\.config\\herdr-app\\");
  assert.equal(text, "A review note waits on src/a.cs line 12 (a removed line): note n1. "
    + 'Read it with `node "C:/Users/A B/.config/herdr-app/mods/backlog-changes/change-notes.mjs" read --id n1 --app-home "C:/Users/A B/.config/herdr-app"`, act on it, '
    + 'then mark it handled with `node "C:/Users/A B/.config/herdr-app/mods/backlog-changes/change-notes.mjs" resolve --id n1 --app-home "C:/Users/A B/.config/herdr-app"`.');
});

test("an app home no quoting holds in every shell is refused, not sent broken", () => {
  assert.throws(() => deliveryText({ id: "n1", path: "a", line: 1, side: "new" }, "/Users/o'brien/$x"), /cannot be quoted/);
  assert.match(deliveryText({ id: "n1", path: "a", line: 1, side: "new" }, "/Users/o'brien"), /"\/Users\/o'brien\/mods/);
});

// The commands a session copies out of the sent line, run as its shell runs them, from a folder that
// is no repository, with an app home whose name a shell could trip over.
const SHELLS = [["bash", ["-c"]], ["zsh", ["-c"]], ["pwsh", ["-NoProfile", "-Command"]], ["powershell", ["-NoProfile", "-Command"]]];
for (const [shell, flags] of SHELLS) {
  // Also whether its node is this system's: on Windows a bash may be WSL's, which no session runs in.
  const there = spawnSync(shell, [...flags, "node -p process.platform"], { encoding: "utf8", windowsHide: true });
  const skip = there.error || there.stdout.trim() !== process.platform ? `no ${shell} with this node here` : false;
  for (const name of ["herdr notes (1) & ", "herdr $HOME "]) {
    test(`the sent commands read and resolve the note in ${shell}, from "${name}"`, { skip }, (t) => {
      const home = appHome(t, name);
      fs.cpSync(HERE, path.join(home, "mods", "backlog-changes"), { recursive: true });
      const note = run([...addArgs({ session, path: "src/a.cs", choice, body: "Répare \"ça\" $HOME\nplease", head }), "--app-home", home]).note;
      const [read, resolve] = [...deliveryText(note, home).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      const cwd = appHome(t, "no-repository-");
      const typed = (command) => spawnSync(shell, [...flags, command], { cwd, encoding: "utf8", windowsHide: true, env: { ...process.env, HERDR_APP_HOME: "" } });
      const seen = typed(read);
      assert.equal(seen.status, 0, seen.stderr);
      assert.equal(JSON.parse(seen.stdout).note.line, 12);
      const done = typed(resolve);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(stored(home)[0].state, "resolved");
      assert.equal(stored(home)[0].body, "Répare \"ça\" $HOME\nplease");
    });
  }
}

test("no file of the mod calls the Backlog app", () => {
  for (const file of fs.readdirSync(HERE).filter((f) => /\.m?js$/.test(f) && !f.includes(".test."))) {
    const source = fs.readFileSync(path.join(HERE, file), "utf8");
    assert.doesNotMatch(source, /\bfetch\(|127\.0\.0\.1|localhost|BacklogClient|["']\.\/backlog\.js|list_annotations|resolve_annotation/, file);
  }
});

// A note on a section of a devbook chapter, left in the Devbook tab: the same list and script.
const chapter = { path: ".devbook/arc42/05-building-block-view.md", section: "queue-a-plan", heading: "Queue a plan", quote: "The queue holds plans." };
const saveChapter = (home, over = {}, at = 2000) =>
  run([...chapterArgs({ session, ...chapter, body: "Who empties it?", head, ...over }), "--app-home", home], {}, at).note;

test("a chapter note holds its chapter, its section and the words it is on, and no line", (t) => {
  const home = appHome(t);
  const line = save(home);
  const note = saveChapter(home);
  assert.deepEqual(stored(home), [line, {
    id: note.id, kind: "chapter", repository: "acme/webshop", worktree: "D:/work/a b", branch: "fix/total", head: "c0ffee",
    path: chapter.path, section: "queue-a-plan", heading: "Queue a plan", side: null, line: null, quote: "The queue holds plans.",
    body: "Who empties it?", terminal: "t7", session: "0b7c", entry: "aa02", createdAt: 2000, sentAt: null, state: "open", resolvedAt: null,
  }]);
  const whole = saveChapter(home, { section: null, heading: null, quote: "" });
  assert.deepEqual([whole.section, whole.heading, whole.quote], [null, null, null]);
});

test("a chapter note with a wrong section or path is refused", () => {
  const chapterGiven = { ...given, kind: "chapter", path: chapter.path, line: undefined, side: undefined };
  for (const [over, reason] of [[{ section: "a b" }, /section/], [{ section: "a`b" }, /section/], [{ path: "../x.md" }, /inside/], [{ kind: "page" }, /kind is line or chapter/]]) {
    assert.throws(() => noteFrom({ ...chapterGiven, ...over }, "n1", 1), reason, JSON.stringify(over));
  }
  assert.equal(noteFrom({ ...chapterGiven, section: "two", heading: "Two\nlines" }, "n1", 1).heading, "Two lines");
});

test("each tab lists its own kind: a note kept before chapter notes is a line note", () => {
  const old = { ...noteFrom({ ...given, worktree: session.root, terminal: "t7" }, "old", 1) };
  const onChapter = noteFrom({ ...given, kind: "chapter", path: chapter.path, section: "x", worktree: session.root, terminal: "t7" }, "ch", 2);
  assert.equal(kindOf(old), "line");
  assert.equal(kindOf(onChapter), "chapter");
  assert.deepEqual(notesFor([old, onChapter], session).map((n) => n.id), ["old"]);
  assert.deepEqual(notesFor([old, onChapter], session, "chapter").map((n) => n.id), ["ch"]);
});

test("Send to session names a chapter note's chapter and section, never its words", () => {
  const home = "/home/a/.config/herdr-app";
  const text = deliveryText({ id: "n2", kind: "chapter", path: chapter.path, section: "queue-a-plan", body: "secret", quote: "secret" }, home);
  assert.equal(text, `A review note waits on ${chapter.path}#queue-a-plan: note n2. `
    + `Read it with \`node "${home}/mods/backlog-changes/change-notes.mjs" read --id n2 --app-home "${home}"\`, act on it, `
    + `then mark it handled with \`node "${home}/mods/backlog-changes/change-notes.mjs" resolve --id n2 --app-home "${home}"\`.`);
  assert.match(deliveryText({ id: "n3", kind: "chapter", path: chapter.path, section: null }, home), /waits on \.devbook\/arc42\/05-building-block-view\.md: note n3/);
});

test("a chapter note is read and resolved by the same commands", (t) => {
  const home = appHome(t);
  const note = saveChapter(home);
  assert.equal(run(["read", "--id", note.id, "--app-home", home]).note.section, "queue-a-plan");
  assert.equal(run(["resolve", "--id", note.id, "--app-home", home], {}, 3000).note.state, "resolved");
});
