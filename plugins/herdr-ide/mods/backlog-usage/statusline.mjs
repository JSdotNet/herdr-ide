// statusline.mjs: keeps the reading of Claude's limits that Claude Code hands its statusline, so
// Agent Usage (collect.mjs) and the top bar can read it.
//
//   node statusline.mjs [-- <next statusline command> [args...]]
//
// Claude Code pipes a JSON document to its `statusLine` command after each reply; for claude.ai
// subscribers it carries `rate_limits.five_hour` and `rate_limits.seven_day`, each
// { used_percentage (0-100), resets_at (unix seconds) }, once the session has had a reply, each
// window on its own and gone once it has reset. This writes them to
// ${CLAUDE_CONFIG_DIR:-~/.claude}/statusline/.usage-cache.json, the file collect.mjs
// (claudeLimitsAt) and limits.js (fromCache) read: fiveHour, fiveHourResets, sevenDay and
// sevenDayResets, resets in ms. Written as a temporary file renamed over it; only when a window is
// there, and a window that is missing keeps what the file had: a reading is never removed.
//
// After `--`, the command given is the statusline proper: it gets the same document on stdin, and
// what it prints is printed. Without one, the reading is printed as one short line.
//
// Wiring it is the person's: nothing installs it. In an account's settings.json:
//   "statusLine": { "type": "command", "command": "node <herdr app home>/mods/backlog-usage/statusline.mjs -- <the command there before>" }
//
// Node >= 18, no dependencies. It never fails the statusline: a document it can't read or a file it
// can't write is left alone.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The cache file for a Claude config folder.
export function cacheFile(env = process.env, home = os.homedir()) {
  const dir = env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(home, '.claude');
  return path.join(dir, 'statusline', '.usage-cache.json');
}

// The cache as it should be after this document: `prev` (the file's object, or null) with the
// windows the document holds written over it; null when it holds none, so nothing is written.
export function nextCache(prev, doc) {
  const rl = doc && typeof doc === 'object' ? doc.rate_limits : null;
  if (!rl || typeof rl !== 'object') return null;
  const read = (w) => (w && typeof w === 'object' && typeof w.used_percentage === 'number' && Number.isFinite(w.used_percentage)
    ? { pct: w.used_percentage, resets: typeof w.resets_at === 'number' && Number.isFinite(w.resets_at) ? Math.round(w.resets_at * 1000) : null }
    : null);
  const five = read(rl.five_hour), week = read(rl.seven_day);
  if (!five && !week) return null;
  const out = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...prev } : {};
  if (five) { out.fiveHour = five.pct; out.fiveHourResets = five.resets; }
  if (week) { out.sevenDay = week.pct; out.sevenDayResets = week.resets; }
  return out;
}

// Writes the document's reading, if it holds one. → the cache written, or null.
export function keep(text, file) {
  let doc = null;
  try { doc = JSON.parse(text); } catch { return null; }
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const next = nextCache(prev, doc);
  if (!next) return null;
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, file);
  } catch {
    // On Windows a rename over a file a reader holds open can fail: leave no temporary file behind.
    try { fs.rmSync(tmp, { force: true }); } catch {}
    return null;
  }
  return next;
}

// The line printed without a next command: "5h 20% · week 41%".
export function line(cache) {
  if (!cache) return '';
  const parts = [];
  if (typeof cache.fiveHour === 'number') parts.push(`5h ${Math.round(cache.fiveHour)}%`);
  if (typeof cache.sevenDay === 'number') parts.push(`week ${Math.round(cache.sevenDay)}%`);
  return parts.join(' · ');
}

// cmd.exe's metacharacters, each escaped with ^ so cmd reads it as itself.
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

// One command line for cmd.exe (`cmd /d /s /c "<line>"`, as spawn's `shell` runs it), the way
// cross-spawn builds it: the command's metacharacters escaped; every argument quoted for the
// program's own parse (backslashes before a quote doubled) and then escaped for cmd's, twice for a
// .cmd or .bat, which cmd parses once more.
export function cmdLine(cmd, args) {
  const twice = /\.(cmd|bat)$/i.test(cmd);
  const arg = (a) => {
    let q = String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1');
    q = `"${q}"`.replace(CMD_META, '^$1');
    return twice ? q.replace(CMD_META, '^$1') : q;
  };
  return [String(cmd).replace(CMD_META, '^$1'), ...args.map(arg)].join(' ');
}

// Runs the next statusline command with the same stdin; its stderr passes through to ours.
// → { out, code }. On Windows through the shell, so a .cmd runs.
export function chain(cmd, args, input) {
  const opts = { input, encoding: 'utf8', windowsHide: true, timeout: 30_000 };
  const r = process.platform === 'win32'
    ? spawnSync(cmdLine(cmd, args), { ...opts, shell: true, windowsVerbatimArguments: true })
    : spawnSync(cmd, args, opts);
  if (r.stderr) process.stderr.write(r.stderr);
  return { out: r.stdout ?? '', code: typeof r.status === 'number' ? r.status : 1 };
}

function main(argv) {
  let input = '';
  try { input = fs.readFileSync(0, 'utf8'); } catch {}
  const cache = keep(input, cacheFile());
  const dash = argv.indexOf('--');
  const next = dash >= 0 ? argv.slice(dash + 1) : [];
  if (next.length) {
    const r = chain(next[0], next.slice(1), input);
    process.stdout.write(r.out);
    process.exitCode = r.code;
    return;
  }
  const words = line(cache);
  if (words) process.stdout.write(words + '\n');
}

function started() {
  try {
    const real = (p) => { const r = fs.realpathSync(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
    return Boolean(process.argv[1]) && real(process.argv[1]) === real(fileURLToPath(import.meta.url));
  } catch { return true; }
}
if (started()) main(process.argv.slice(2));
