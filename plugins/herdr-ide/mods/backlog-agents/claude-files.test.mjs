// node --test claude-files.test.mjs
// herdr limits a mod's fs/promises to its read roots: a path outside them throws before a promise
// exists. Each test's `home` decides which side of that line a path is on; the outside side runs
// the helper's reader through a real node, the boundary herdr's exec stands for.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";

const HOME = "C:/Users/someone";
const OUTSIDE = "D:/.accounts/outlook";

// herdr's fs/promises as the probe found it: home answers, anything else throws synchronously.
function sandboxedFs(tree) {
  const guard = (p) => {
    if (!String(p).replace(/\\/g, "/").toLowerCase().startsWith(HOME.toLowerCase())) {
      throw new Error(`${p} is outside every granted read root; add its directory to capabilities.fs.read in the manifest`);
    }
  };
  return {
    readdir: (p) => { guard(p); return p in tree && typeof tree[p] === "object" ? Promise.resolve(Object.keys(tree[p])) : Promise.reject(new Error("ENOENT")); },
    readFile: (p, enc) => {
      guard(p);
      const dir = p.slice(0, p.lastIndexOf("/")), name = p.slice(p.lastIndexOf("/") + 1);
      const text = tree[dir]?.[name];
      if (typeof text !== "string") return Promise.reject(new Error("ENOENT"));
      return Promise.resolve(enc ? text : Buffer.from(text, "utf8"));
    },
    exists: (p) => {
      guard(p);
      const dir = p.slice(0, p.lastIndexOf("/")), name = p.slice(p.lastIndexOf("/") + 1);
      return Promise.resolve(p in tree || typeof tree[dir]?.[name] === "string");
    },
  };
}

// herdr's exec, run for real: node on this machine, output capped at 8 MiB as herdr caps it.
const realExec = (command, args) => new Promise((resolve, reject) => {
  execFile(command === "node" ? process.execPath : command, args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error && typeof error.code !== "number") reject(error);
    else resolve({ code: error ? error.code : 0, stdout, stderr });
  });
});
const failingExec = () => Promise.reject(new Error("exec is not reachable"));
const noTextFile = () => Promise.reject(new Error("readTextFile is not reachable"));

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "claude-files-")).replace(/\\/g, "/");

test("a Claude whose session marker is under ~/.claude is found while an account folder outside home cannot be read", async () => {
  const files = claudeFiles({
    fs: sandboxedFs({ [`${HOME}/.claude/sessions`]: { "4242.json": "{}" } }),
    readTextFile: noTextFile,
    exec: failingExec,
    home: HOME,
  });

  const known = await sessionFolders(files, [`${HOME}/.claude`, OUTSIDE]);

  assert.equal(known.get(4242), `${HOME}/.claude`);
});

test("a synchronous throw inside home answers nothing rather than escaping", async () => {
  const throwing = { readdir: () => { throw new Error("denied"); }, readFile: () => { throw new Error("denied"); }, exists: () => { throw new Error("denied"); } };
  const files = claudeFiles({ fs: throwing, readTextFile: noTextFile, exec: failingExec, home: HOME });

  assert.deepEqual(
    [await files.list(`${HOME}/.claude/sessions`), await files.exists(`${HOME}/.claude/x`), await files.readText(`${HOME}/.claude/x`), await files.readAfter(`${HOME}/.claude/x.jsonl`, 0, 10)],
    [[], false, null, null],
  );
});

test("an account folder outside home is listed, tested and read through exec, never fs", async () => {
  const dir = scratch();
  fs.mkdirSync(`${dir}/sessions`);
  fs.writeFileSync(`${dir}/sessions/77.json`, '{"sessionId":"abc"}');
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME });

  assert.deepEqual(
    [await files.list(`${dir}/sessions`), await files.exists(`${dir}/sessions/77.json`), await files.exists(`${dir}/sessions/78.json`), await files.readText(`${dir}/sessions/77.json`)],
    [["77.json"], true, false, '{"sessionId":"abc"}'],
  );
});

test("a small text file outside home is read through readTextFile", async () => {
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: async (p) => (p === `${OUTSIDE}/settings.json` ? '{"effortLevel":"high"}' : null), exec: failingExec, home: HOME });

  assert.equal(await files.readText(`${OUTSIDE}/settings.json`), '{"effortLevel":"high"}');
});

test("a text file outside home that readTextFile cut at 1 MiB is read whole through exec", async () => {
  const dir = scratch();
  const text = `{"oauthAccount":{"emailAddress":"a@b"},"pad":"${"x".repeat(1_100_000)}"}`;
  fs.writeFileSync(`${dir}/.claude.json`, text);
  const cut = async () => text.slice(0, 1024 * 1024);
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: cut, exec: realExec, home: HOME });

  assert.equal(await files.readText(`${dir}/.claude.json`), text);
});

test("a text file outside home that readTextFile cut before a character short of 1 MiB is read whole through exec", async () => {
  const dir = scratch();
  const text = `${"x".repeat(1024 * 1024 - 2)}€ and the rest`;
  fs.writeFileSync(`${dir}/.claude.json`, text);
  // A cut that keeps whole characters ends up to three bytes short of the limit.
  const cut = async () => "x".repeat(1024 * 1024 - 2);
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: cut, exec: realExec, home: HOME });

  assert.equal(await files.readText(`${dir}/.claude.json`), text);
});

test("a text file outside home larger than one exec answers nothing rather than a cut file", async () => {
  const dir = scratch();
  fs.writeFileSync(`${dir}/big.json`, "y".repeat(200));
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME, textMax: 100 });

  assert.equal(await files.readText(`${dir}/big.json`), null);
});

test("a missing folder or file outside home answers nothing", async () => {
  const dir = scratch();
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: async () => null, exec: realExec, home: HOME });

  assert.deepEqual(
    [await files.list(`${dir}/none`), await files.exists(`${dir}/none.json`), await files.readText(`${dir}/none.json`), await files.readAfter(`${dir}/none.jsonl`, 0, 100)],
    [[], false, null, null],
  );
});

test("a home path in Windows form is read through fs, whatever its case and slashes", async () => {
  const files = claudeFiles({ fs: sandboxedFs({ [`${HOME}/.claude/sessions`]: { "1.json": "{}" } }), readTextFile: noTextFile, exec: failingExec, home: "c:\\users\\SOMEONE\\" });

  assert.deepEqual([files.inHome("C:\\Users\\someone\\.claude"), files.inHome("C:/Users/someone2/.claude"), await files.list(`${HOME}/.claude/sessions`)], [true, false, ["1.json"]]);
});

// A transcript of `count` lines, each a JSON object with a run of `pad` letters and a non-ASCII mark.
const transcript = (count, pad) => Array.from({ length: count }, (_, i) => JSON.stringify({ n: i, text: "é".padEnd(pad, "x") })).join("\n") + "\n";

// Every chunk readAfter answers from 0, until it says there is no more.
async function readAll(files, file, max) {
  const chunks = [];
  let pos = 0;
  for (;;) {
    const got = await files.readAfter(file, pos, max);
    chunks.push(got.text);
    pos = got.end;
    if (!got.more) return { chunks, pos };
  }
}

test("a transcript larger than 1 MiB outside home is read in whole-line chunks, in order, to its end", async () => {
  const dir = scratch();
  const text = transcript(3000, 1000);
  fs.writeFileSync(`${dir}/t.jsonl`, text);
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME });

  const { chunks, pos } = await readAll(files, `${dir}/t.jsonl`, 1024 * 1024);

  assert.ok(chunks.length > 2, `${chunks.length} chunks`);
  assert.ok(chunks.every((c) => c.endsWith("\n")));
  assert.equal(chunks.join(""), text);
  assert.equal(pos, Buffer.byteLength(text));
});

test("a transcript outside home reads in the same chunks as one inside home", async () => {
  const dir = scratch();
  const text = transcript(400, 3000) + '{"half":';
  fs.writeFileSync(`${dir}/t.jsonl`, text);
  const outside = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME });
  const inside = claudeFiles({ fs: sandboxedFs({ [`${HOME}/p`]: { "t.jsonl": text } }), readTextFile: noTextFile, exec: failingExec, home: HOME });

  assert.deepEqual(await readAll(outside, `${dir}/t.jsonl`, 200_000), await readAll(inside, `${HOME}/p/t.jsonl`, 200_000));
});

test("a half-written last line waits, and a transcript that shrank says so", async () => {
  const dir = scratch();
  fs.writeFileSync(`${dir}/t.jsonl`, '{"a":1}\n{"b":');
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME });

  assert.deepEqual([await files.readAfter(`${dir}/t.jsonl`, 0, 1000), await files.readAfter(`${dir}/t.jsonl`, 500, 1000)], [
    { text: '{"a":1}\n', end: 8, more: false },
    { text: null, end: 0, more: false },
  ]);
});

test("the tail of a history outside home starts on a whole line", async () => {
  const dir = scratch();
  fs.writeFileSync(`${dir}/history.jsonl`, '{"display":"first"}\n{"display":"é second"}\n');
  const files = claudeFiles({ fs: sandboxedFs({}), readTextFile: noTextFile, exec: realExec, home: HOME });

  assert.equal(await files.readTail(`${dir}/history.jsonl`, 30), '{"display":"é second"}\n');
});

test("a transcript is found by its session under the account folder it ran in, outside home", async () => {
  const dir = scratch();
  fs.mkdirSync(`${dir}/projects/D--elsewhere`, { recursive: true });
  fs.writeFileSync(`${dir}/projects/D--elsewhere/abc.jsonl`, "");
  const files = claudeFiles({ fs: sandboxedFs({ [`${HOME}/.claude/projects`]: {} }), readTextFile: noTextFile, exec: realExec, home: HOME });

  assert.equal(await transcriptIn(files, [`${HOME}/.claude`, dir], "abc", "D:/repo"), `${dir}/projects/D--elsewhere/abc.jsonl`);
});

test("a transcript in its working folder's projects folder is found by its name first", async () => {
  const files = claudeFiles({
    fs: sandboxedFs({ [`${HOME}/.claude/projects`]: { "D--repo": {} }, [`${HOME}/.claude/projects/D--repo`]: { "abc.jsonl": "" } }),
    readTextFile: noTextFile,
    exec: failingExec,
    home: HOME,
  });

  assert.equal(await transcriptIn(files, [`${HOME}/.claude`, OUTSIDE], "abc", "D:/repo"), `${HOME}/.claude/projects/D--repo/abc.jsonl`);
});
