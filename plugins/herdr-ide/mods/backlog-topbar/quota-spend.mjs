// quota-spend.mjs: what the sessions the herdr IDE started spent, for its pickup quotas (local ADR 0094 §18).
//
//   node quota-spend.mjs --app-home <dir> [--home <dir>] [--now <ms>] [--session <id>,<entry>,<agent>]...
//
// A session is a terminal the top bar found labelled `claude.session` beside `backlog.entry`,
// `backlog.agent` or `backlog.request` (./topbar.js sessionsOf); `entry` or `agent` may be empty.
// Each run adds them to <app home>/backlog/quota-sessions.json, so a session whose terminal herdr no
// longer lists keeps counting, and forgets one not seen for FORGET_DAYS. What each file spent so far
// is kept there too, so a run reads only what a transcript gained since the last.
//
// Its transcript is <Claude folder>/projects/<project>/<id>.jsonl and its subagents'
// <id>/subagents/*.jsonl, under ~/.claude or an account's folder the Backlog agent settings name. A
// reply counts its uncached tokens — input, cache writes and output, cache reads left out, as Backlog
// counts a run's — once by message id, on the UTC day of its timestamp.
//
// Prints one JSON document and writes it to <app home>/backlog/quota-spend.json:
//   { version: 1, at, day, spentTodayTokens, byEntry: { <entry id>: tokens, all time }, sessions, found }
// `sessions` is how many it counted for, `found` how many of them have a transcript on this disk.
// Missing sources count nothing; only bad arguments are errors (exit 1).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

export const VERSION = 1;
// { version, sessions: { <id>: { entry, agent, seen } }, files: { <path>: readOn's state } }
export const LEDGER_FILE = "backlog/quota-sessions.json";
export const SPEND_FILE = "backlog/quota-spend.json";
// A session not seen in a terminal for this long is forgotten, its spend with it.
export const FORGET_DAYS = 30;
const DAY_MS = 86_400_000;
const LABELS = ["backlog.entry", "backlog.agent", "backlog.request"];
const ID = /^[A-Za-z0-9-]+$/;

// The UTC day of `ms`, as YYYY-MM-DD.
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

// A reply's uncached tokens: input plus cache writes plus output.
export const uncachedOf = (usage) =>
  num(usage?.input_tokens) + num(usage?.cache_creation_input_tokens) + num(usage?.output_tokens);

// The ledger with `sessions` seen at `now`, and those unseen for FORGET_DAYS dropped.
export function ledgerWith(ledger, sessions, now) {
  const kept = {};
  const old = ledger && typeof ledger.sessions === "object" && ledger.sessions ? ledger.sessions : {};
  for (const [id, s] of Object.entries(old)) {
    if (ID.test(id) && Number.isFinite(s?.seen) && now - s.seen < FORGET_DAYS * DAY_MS) kept[id] = { entry: s.entry ?? null, agent: s.agent ?? null, seen: s.seen };
  }
  for (const s of sessions) kept[s.id] = { entry: s.entry ?? kept[s.id]?.entry ?? null, agent: s.agent ?? kept[s.id]?.agent ?? null, seen: now };
  const files = ledger && typeof ledger.files === "object" && ledger.files ? ledger.files : {};
  return { version: VERSION, sessions: kept, files };
}

// One file's spend so far, read on from `kept` ({ size, offset, total, byDay, last }, or null) with
// the text from `kept.offset` on: only whole lines are read, so a reply being written is read next
// time. A message id counts once: Claude Code writes one line per content block, each carrying the
// reply's usage, so a line whose id is the last one's replaces it.
export function readOn(kept, text, size, today) {
  const st = kept ? { ...kept, byDay: { ...kept.byDay } } : { size: 0, offset: 0, total: 0, byDay: {}, last: null };
  const cut = text.lastIndexOf("\n") + 1;
  for (const line of text.slice(0, cut).split("\n")) {
    if (!line.includes('"assistant"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o?.type !== "assistant" || !o.message?.usage || o.message.model === "<synthetic>") continue;
    const ts = Date.parse(o.timestamp);
    const id = o.message.id || o.requestId || o.uuid;
    if (!Number.isFinite(ts) || !id) continue;
    const reply = { id, day: utcDay(ts), tokens: uncachedOf(o.message.usage) };
    if (st.last?.id === id) {
      st.total -= st.last.tokens;
      st.byDay[st.last.day] = (st.byDay[st.last.day] ?? 0) - st.last.tokens;
    }
    st.total += reply.tokens;
    st.byDay[reply.day] = (st.byDay[reply.day] ?? 0) + reply.tokens;
    st.last = reply;
  }
  st.offset += Buffer.byteLength(text.slice(0, cut), "utf8");
  st.size = size;
  // Only today's count is asked for again; the total keeps the rest.
  st.byDay = Object.fromEntries(Object.entries(st.byDay).filter(([d]) => d >= today));
  return st;
}

// The spend of the ledger's sessions from their files' states, `files(id)` answering the session's
// [{ total, byDay }] (null with no transcript).
export function spendOf(ledger, files, now) {
  const day = utcDay(now);
  let spentTodayTokens = 0;
  let found = 0;
  const byEntry = {};
  const sessions = Object.entries(ledger.sessions);
  for (const [id, s] of sessions) {
    const states = files(id);
    if (states === null) continue;
    found += 1;
    for (const st of states) {
      spentTodayTokens += st.byDay?.[day] ?? 0;
      if (s.entry) byEntry[s.entry] = (byEntry[s.entry] ?? 0) + (st.total ?? 0);
    }
  }
  return { version: VERSION, at: now, day, spentTodayTokens, byEntry, sessions: sessions.length, found };
}

// ---------------------------------------------------------------- the files

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

// ~/.claude's projects folder and each account's the agent settings name.
export function projectRoots(appHome, home) {
  const roots = [path.join(home, ".claude", "projects")];
  const settings = readJson(path.join(appHome, "backlog", "agent-settings.json"));
  for (const a of Array.isArray(settings?.accounts) ? settings.accounts : []) {
    if (typeof a?.configDir === "string" && path.isAbsolute(a.configDir)) roots.push(path.join(a.configDir, "projects"));
  }
  return [...new Set(roots.map((r) => path.resolve(r)))];
}

// Every file of the session: its transcript and its subagents', under the first project folder of
// any root that holds it; null when none does.
export function sessionFiles(roots, id) {
  for (const root of roots) {
    let projects = [];
    try { projects = fs.readdirSync(root); } catch { continue; }
    for (const p of projects) {
      const main = path.join(root, p, `${id}.jsonl`);
      if (!fs.existsSync(main)) continue;
      const files = [main];
      const subs = path.join(root, p, id, "subagents");
      try { for (const f of fs.readdirSync(subs)) if (f.endsWith(".jsonl")) files.push(path.join(subs, f)); } catch {}
      return files;
    }
  }
  return null;
}

function writeAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

export function parseArgs(argv) {
  const o = { appHome: null, home: os.homedir(), now: Date.now(), sessions: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--app-home") o.appHome = value();
    else if (a === "--home") o.home = value();
    else if (a === "--now") o.now = Number(value());
    else if (a === "--session") {
      const [id, entry, agent] = value().split(",");
      if (!id || !ID.test(id)) throw new Error(`--session ${id} is no transcript id`);
      o.sessions.push({ id: id.toLowerCase(), entry: entry && ID.test(entry) ? entry : null, agent: agent && ID.test(agent) ? agent : null });
    } else throw new Error(`unknown argument ${a}`);
  }
  if (!o.appHome) throw new Error("--app-home is required");
  if (!Number.isFinite(o.now)) throw new Error("--now is no time");
  return o;
}

// The file read on from its kept state: all of it again when it shrank (rewritten).
function stateOf(file, kept, today) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    const from = kept && kept.offset <= size ? kept : null;
    const offset = from?.offset ?? 0;
    if (from && size === from.size) return { ...from, byDay: Object.fromEntries(Object.entries(from.byDay ?? {}).filter(([d]) => d >= today)) };
    const buf = Buffer.alloc(size - offset);
    fs.readSync(fd, buf, 0, buf.length, offset);
    return readOn(from, buf.toString("utf8"), size, today);
  } catch {
    return kept ?? null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function main(argv) {
  const o = parseArgs(argv);
  const today = utcDay(o.now);
  const ledgerFile = path.join(o.appHome, LEDGER_FILE);
  const ledger = ledgerWith(readJson(ledgerFile), o.sessions, o.now);
  const roots = projectRoots(o.appHome, o.home);
  const files = {};
  const statesOf = (id) => {
    const found = sessionFiles(roots, id);
    if (!found) return null;
    return found.map((f) => (files[f] = stateOf(f, ledger.files[f], today))).filter(Boolean);
  };
  const spend = spendOf(ledger, statesOf, o.now);
  // Only the files of sessions still in the ledger are kept.
  writeAtomic(ledgerFile, { ...ledger, files: Object.fromEntries(Object.entries(files).filter(([, st]) => st)) });
  writeAtomic(path.join(o.appHome, SPEND_FILE), spend);
  return spend;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)))}\n`);
  } catch (e) {
    process.stderr.write(`quota-spend: ${e.message}\n`);
    process.exit(1);
  }
}
