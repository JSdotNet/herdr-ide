// A Claude folder's files, wherever on disk the folder is. herdr limits a mod's fs/promises to its
// read roots, home among them, and a path outside them throws before a promise exists, so a
// `.catch()` never sees it (an account folder at D:/.accounts/outlook emptied every Session pane,
// the Default account's too). Inside home this reads through fs/promises; outside, through herdr's
// exec running node, which no read root limits, and readTextFile for a small text file. Every
// answer degrades to nothing ([], false, null), never a throw, so one unreadable folder leaves the
// others readable. Free of herdr: its fs, readTextFile and exec are passed in, so
// `node --test claude-files.test.mjs` can feed it fakes.
//
// The canonical copy lives in backlog-agents; every mod that reads a Claude folder holds a byte for
// byte copy, held by tests/shared-copies.test.mjs.

// The most of a file one exec answers: exec's output stops at 8 MiB (backlog-chat reads a dev
// container's transcript in pieces this size for the same reason).
const EXEC_CHUNK = 4_000_000;
const EXEC_MS = 20_000;
// readTextFile's limit: an answer this long may be the first MiB of a longer file.
const TEXT_FILE_MAX = 1024 * 1024;

// The reader node runs, one operation per call: argv is op, path, then the op's numbers. Its
// answer is a JSON header line, then the bytes it read; `null` when the path cannot be read.
const READER = [
  "const fs=require('fs');const [op,f,x,y]=process.argv.slice(1);const out=(s)=>process.stdout.write(s);",
  "const rd=(fd,p,n)=>{const b=Buffer.alloc(n);return b.subarray(0,fs.readSync(fd,b,0,n,p))};",
  "const nl=(fd,from,size)=>{for(let q=from;q<size;){const c=rd(fd,q,Math.min(65536,size-q));if(!c.length)return -1;const i=c.indexOf(10);if(i>=0)return q+i+1;q+=c.length}return -1};",
  "const run=()=>{",
  "if(op==='list'){try{out(JSON.stringify(fs.readdirSync(f)))}catch{out('null')}return}",
  "if(op==='exists'){out(fs.existsSync(f)?'true':'false');return}",
  "if(op==='find'){try{for(const d of fs.readdirSync(f))if(fs.existsSync(f+'/'+d+'/'+x)){out(JSON.stringify(d));return}}catch{}out('null');return}",
  "let fd;try{fd=fs.openSync(f,'r')}catch{out('null');return}",
  "try{const size=fs.fstatSync(fd).size;",
  "if(op==='text'){if(size>+x){out('null');return}out('{}\\n');out(rd(fd,0,size));return}",
  "if(op==='tail'){const from=Math.max(0,size-+x);let b=rd(fd,from,size-from);if(from>0){const i=b.indexOf(10);b=i<0?b.subarray(b.length):b.subarray(i+1)}out('{}\\n');out(b);return}",
  "const pos=+x,max=+y;if(size<pos){out(JSON.stringify({shrank:true})+'\\n');return}",
  "const b=rd(fd,pos,Math.min(size-pos,max));let cut=b.lastIndexOf(10)+1,end=pos+cut;",
  "if(!cut&&pos+b.length<size){const e=nl(fd,pos+b.length,size);if(e>0){out(JSON.stringify({end:e,more:nl(fd,e,size)>0})+'\\n');return}}",
  "out(JSON.stringify({end,more:nl(fd,end,size)>0})+'\\n');out(b.subarray(0,cut))",
  "}finally{fs.closeSync(fd)}};run();",
].join("");

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

// A string's length in UTF-8 bytes (herdr has no TextEncoder).
function utf8Length(text) {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

// UTF-8 bytes as a string (herdr's Buffer can't decode, and there's no TextDecoder).
function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return decodeURIComponent(escape(bin));
}

// A call's promise, or `fallback` when it throws before making one or rejects.
function settled(call, fallback) {
  try {
    return Promise.resolve(call()).catch(() => fallback);
  } catch {
    return Promise.resolve(fallback);
  }
}

// readAfter's answer for bytes read from `pos`: the whole lines after it, at most `max` bytes of
// them (more: there's more after `end`); one line longer than `max` is read whole. A part that is
// not UTF-8 is skipped rather than read again forever.
function linesAfter(bytes, pos, max) {
  if (bytes.length < pos) return { text: null, end: 0, more: false };
  const last = bytes.lastIndexOf(10) + 1;
  let end = pos + max < last ? bytes.lastIndexOf(10, pos + max - 1) + 1 : last;
  if (end <= pos) end = last;
  if (end <= pos) return { text: "", end: pos, more: false };
  let text = "";
  try { text = utf8(bytes.subarray(pos, end)); } catch {}
  return { text, end, more: end < last };
}

// `{ fs: { readdir, readFile, exists }, readTextFile, exec, home }` → the reads below, each routed
// by whether its path is under `home`. `textMax`: the largest text file read outside home.
export function claudeFiles({ fs, readTextFile, exec, home, textMax = EXEC_CHUNK }) {
  const root = slashed(home).toLowerCase();
  const inHome = (path) => {
    const p = slashed(path).toLowerCase();
    return Boolean(root) && (p === root || p.startsWith(`${root}/`));
  };
  // The reader's answer: its header (or the whole answer for list/exists/find) and the text after
  // it; null when exec failed or the path cannot be read.
  const run = async (op, path, ...numbers) => {
    const r = await settled(() => exec("node", ["-e", READER, op, slashed(path), ...numbers.map(String)], { timeout: EXEC_MS }), null);
    if (!r || r.code !== 0) return null;
    const cut = r.stdout.indexOf("\n");
    try {
      return cut < 0 ? { head: JSON.parse(r.stdout), text: "" } : { head: JSON.parse(r.stdout.slice(0, cut)), text: r.stdout.slice(cut + 1) };
    } catch {
      return null;
    }
  };

  const list = async (dir) => {
    if (inHome(dir)) return (await settled(() => fs.readdir(dir), null)) ?? [];
    const got = await run("list", dir);
    return Array.isArray(got?.head) ? got.head : [];
  };
  const exists = async (file) => (inHome(file) ? (await settled(() => fs.exists(file), false)) === true : (await run("exists", file))?.head === true);
  const readText = async (file) => {
    if (inHome(file)) return settled(() => fs.readFile(file, "utf8"), null);
    // readTextFile stops at 1 MiB: an answer that long may be cut, so it, or a file readTextFile
    // refuses, is read through exec, whole or not at all (a cut .claude.json reads as no login).
    // A cut that keeps whole characters stops up to three bytes short, so those count as cut too.
    const small = await settled(() => readTextFile(file), undefined);
    if (small === null || (typeof small === "string" && utf8Length(small) <= TEXT_FILE_MAX - 4)) return small;
    const got = await run("text", file, textMax);
    return got?.head ? got.text : null;
  };
  return {
    inHome,
    list,
    exists,
    readText,
    // The name of the folder in `dir` holding `name` (dir/<folder>/name), or null.
    async find(dir, name) {
      if (!inHome(dir)) return (await run("find", dir, name))?.head ?? null;
      for (const sub of await list(dir)) if (await exists(`${dir}/${sub}/${name}`)) return sub;
      return null;
    },
    // A file's whole lines after byte `pos`, at most `max` bytes of them: { text, end, more }, text
    // null when the file shrank below `pos`; null when it cannot be read. Outside home at most
    // EXEC_CHUNK at a time, and one line longer than that is skipped, as a dev container's is.
    async readAfter(file, pos, max = Infinity) {
      if (inHome(file)) {
        const bytes = await settled(() => fs.readFile(file), null);
        return bytes ? linesAfter(bytes, pos, max) : null;
      }
      const got = await run("after", file, pos, Math.min(max, EXEC_CHUNK));
      if (!got?.head) return null;
      if (got.head.shrank) return { text: null, end: 0, more: false };
      return { text: got.text, end: got.head.end, more: got.head.more };
    },
    // A file's last `bytes` bytes as text, from the first whole line in them; null when unreadable.
    async readTail(file, bytes) {
      if (!inHome(file)) {
        const got = await run("tail", file, Math.min(bytes, EXEC_CHUNK));
        return got?.head ? got.text : null;
      }
      const all = await settled(() => fs.readFile(file), null);
      if (!all) return null;
      let part = all.subarray(Math.max(0, all.length - bytes));
      if (part.length < all.length) {
        const i = part.indexOf(10);
        part = i < 0 ? part.subarray(part.length) : part.subarray(i + 1);
      }
      try { return utf8(part); } catch { return null; }
    },
  };
}

// pid → the Claude folder whose sessions/<pid>.json marks that Claude, across `folders`; a folder
// that cannot be read adds nothing.
export async function sessionFolders(files, folders) {
  const known = new Map();
  for (const folder of folders) {
    for (const f of await files.list(`${folder}/sessions`)) if (f.endsWith(".json")) known.set(Number(f.slice(0, -5)), folder);
  }
  return known;
}

// A Claude projects/ folder name for a working folder, as Claude Code makes it.
const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

// A session's transcript under whichever of `folders` it ran in: its working folder's projects
// folder first, then any; null before it has one.
export async function transcriptIn(files, folders, sessionId, cwd) {
  if (cwd) {
    for (const folder of folders) {
      const guess = `${folder}/projects/${folderName(cwd)}/${sessionId}.jsonl`;
      if (await files.exists(guess)) return guess;
    }
  }
  for (const folder of folders) {
    const sub = await files.find(`${folder}/projects`, `${sessionId}.jsonl`);
    if (sub) return `${folder}/projects/${sub}/${sessionId}.jsonl`;
  }
  return null;
}
