// review-session.mjs: the file and git work of a pull request's review session (./review-session.js),
// one command a run, one JSON document on stdout.
//
//   node review-session.mjs status  --repository <owner/name> --number <n> [--config-dir <dir>] [--app-home <dir>]
//   node review-session.mjs record  --repository <owner/name> --number <n> --set <json> [--app-home <dir>]
//   node review-session.mjs forget  --repository <owner/name> --number <n> [--app-home <dir>]
//   node review-session.mjs cleanup --open <key,...> --read <owner/name,...> [--clone <owner/name>=<dir>]... [--app-home <dir>]
//   node review-session.mjs marks   --keys <owner/name#n,...> [--app-home <dir>]
//
// The stored review folder is the walkthrough's (skills/pr-walkthrough/assets/walkthrough.mjs):
// <app home>/backlog/reviews/<owner>__<name>/<number>/, lower case. Beside walkthrough.json and
// remarks.json it keeps session.json, the session's record (review-session.js recordOf).
//
//   status   { v, record, outputs: { walk, review }, outputsAt, walkthrough, remarks, reviewed, skills, policy }: the record;
//            whether a walkthrough.json is there, readable or not, and whether a review ran (review.json, written also
//            when it found nothing), and when each file was last written (ms); the stored walkthrough
//            as storedWalkthrough reads it, for the Walkthrough tab; remarks.json as storedRemarks reads
//            it and review.json's head commit, for the Remarks tab; the skills the backlog-herdr
//            installed under PLUGIN_ID carries, from plugins/installed_plugins.json of the account the
//            next delivery runs under (statusConfigDir), and whether it carries the review hook
//            (hooks/review-policy.mjs) a session is held by, registered to block a call it fails on.
//   marks    { v, marks: { <key>: { undecided, record, outputs: { review }, outputsAt: { review } } } }:
//            what the Reviews mode's rows say of each listed pull request ("3 to decide", "reviewing").
//   record   merges --set ({ transcriptId, configDir, sent, stopped }) into the record.
//   forget   drops the record, and the folder when nothing else is in it: a failed start leaves
//            nothing behind.
//   cleanup  for each stored pull request the Reviews read (--open, --read) did not list, asks
//            GitHub its state, as the account chosen for the repository; merged or closed, removes
//            refs/backlog/reviews/<n> and refs/backlog/review-bases/<n> from its clone, then its
//            stored folder. With no --clone for its repository, or a ref git could not remove, the
//            folder stays and the pull request is kept for a later run.
//            { v, closed: [key], kept: [key], errors: [text] }; the errors are also appended, each
//            with its time, to <app home>/backlog/reviews-cleanup.log, kept to its newest lines.
//
// Every file is written beside and renamed, so a tab that polls never reads half of one. Exit 1 only
// for arguments it cannot use.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runGh } from "./github-accounts.mjs";
import { cleanupCandidates, keyParts, recordOf, sessionKey } from "./review-session.js";

export const VERSION = 1;
export const RECORD_FILE = "session.json";
// The id the plugin counts under in an account's installed_plugins.json: the one the launcher's
// --settings overlay enables for every herdr start (scripts/start-claude.ps1 $hostPlugins). An
// install under any other marketplace's id is not what a session loads.
export const PLUGIN_ID = "backlog-herdr@jsdotnet-backlog";
const GH_MS = 30_000;
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

// The stored review folder of a pull request.
export const reviewFolder = (appHome, repository, number) =>
  `${slashed(appHome)}/backlog/reviews/${repository.replace("/", "__").toLowerCase()}/${number}`;
export const reviewsRoot = (appHome) => `${slashed(appHome)}/backlog/reviews`;
export const REVIEW_REFS = (number) => [`refs/backlog/reviews/${number}`, `refs/backlog/review-bases/${number}`];

// The record with `change` merged in: sent and stopped per skill, the rest replaced when given.
export function mergedRecord(previous, change) {
  const p = recordOf(previous);
  const c = change && typeof change === "object" ? change : {};
  const next = recordOf({
    transcriptId: c.transcriptId ?? p.transcriptId,
    configDir: c.configDir !== undefined ? c.configDir : p.configDir,
    sent: { ...p.sent, ...(c.sent ?? {}) },
    stopped: { ...p.stopped, ...(c.stopped ?? {}) },
  });
  return next;
}

// The stored walkthrough.json as the status answers it: null when none is stored, { doc } when it is
// JSON, else { error }. Its shape is checked by the tab (./walkthrough-tab.js walkthroughOf).
export function storedWalkthrough(text) {
  if (text === null || text === undefined) return null;
  try {
    return { doc: JSON.parse(String(text).replace(/^\uFEFF/, "")) };
  } catch (e) {
    return { error: `walkthrough.json is not JSON (${String(e?.message ?? e)}).` };
  }
}

// The stored remarks.json as the status answers it: null when none is stored, { list } when it is a
// JSON list, else { error }. Each remark's shape is checked by the tab (./remarks-tab.js).
export function storedRemarks(text) {
  if (text === null || text === undefined) return null;
  try {
    const list = JSON.parse(String(text).replace(/^\uFEFF/, ""));
    return Array.isArray(list) ? { list } : { error: "remarks.json holds no list of remarks." };
  } catch (e) {
    return { error: `remarks.json is not JSON (${String(e?.message ?? e)}).` };
  }
}

// How many stored remarks wait on the person's decision.
export const storedUndecided = (stored) => (stored?.list ?? []).filter((r) => r && typeof r === "object" && (r.decision ?? null) === null).length;

// The head commit review.json says the last review ran at, or null.
export function reviewedHead(text) {
  try {
    const doc = JSON.parse(String(text ?? "null").replace(/^\uFEFF/, ""));
    return typeof doc?.head === "string" && doc.head ? doc.head : null;
  } catch {
    return null;
  }
}

// The install folders an installed_plugins.json lists under PLUGIN_ID, "" for an entry naming none.
function installRoots(installedText) {
  let doc = null;
  try { doc = JSON.parse(installedText ?? ""); } catch { return []; }
  const installs = doc?.plugins?.[PLUGIN_ID];
  return (Array.isArray(installs) ? installs : []).map((i) => slashed(i?.installPath));
}

// The skill names an installed_plugins.json gives backlog-herdr under PLUGIN_ID, read through
// `list(folder)` (the folder names under an install's skills/) and `exists(file)`.
export async function installedSkills(installedText, { list, exists }) {
  const names = new Set();
  for (const root of installRoots(installedText)) {
    if (!root) continue;
    for (const name of await list(`${root}/skills`).catch(() => [])) if (await exists(`${root}/skills/${name}/SKILL.md`)) names.add(name);
  }
  return [...names].sort();
}

// Whether a plugin's hooks/hooks.json (`hooksText`) has the review hook hold when it fails: it
// registers review-policy.mjs before a tool, and every handler that does carries "onFailure":
// "block", so a hook that cannot start or runs past its timeout blocks the call. False for a text
// that cannot be read as that. An async handler never blocks, whatever the field says.
export function blocksOnFailure(hooksText) {
  let doc = null;
  try { doc = JSON.parse(String(hooksText ?? "").replace(/^\uFEFF/, "")); } catch { return false; }
  const entries = Array.isArray(doc?.hooks?.PreToolUse) ? doc.hooks.PreToolUse : [];
  const handlers = entries.flatMap((e) => (Array.isArray(e?.hooks) ? e.hooks : [])).filter((h) => String(h?.command ?? "").includes("review-policy.mjs"));
  return handlers.length > 0 && handlers.every((h) => h.onFailure === "block" && !h.async && !h.asyncRewake);
}

// Whether every backlog-herdr installed under PLUGIN_ID holds a review session: it carries the
// review hook (hooks/review-policy.mjs) and registers it to block a call it fails on
// (blocksOnFailure). False with none installed under that id, and with any such install that does
// not, since which one Claude loads is not known. An install under another id says nothing.
// `read(file)` answers a file's text, null when it cannot be read.
export async function installedPolicy(installedText, { exists, read }) {
  const roots = installRoots(installedText);
  if (roots.length === 0 || typeof read !== "function") return false;
  for (const root of roots) {
    if (!root || !(await exists(`${root}/hooks/review-policy.mjs`))) return false;
    if (!blocksOnFailure(await read(`${root}/hooks/hooks.json`))) return false;
  }
  return true;
}

// The keys of every stored pull request, `owner__name/<n>` folders read back as `owner/name#n`.
export async function storedKeys(appHome, list) {
  const keys = [];
  for (const repo of await list(reviewsRoot(appHome)).catch(() => [])) {
    const at = repo.indexOf("__");
    if (at <= 0) continue;
    const repository = `${repo.slice(0, at)}/${repo.slice(at + 2)}`;
    for (const n of await list(`${reviewsRoot(appHome)}/${repo}`).catch(() => [])) {
      const key = /^\d+$/.test(n) ? sessionKey(repository, Number(n)) : null;
      if (key) keys.push(key);
    }
  }
  return keys;
}

// A reviews document of the open pull requests (`open`, keys) in the repositories read (`read`).
export function readDoc(open, read) {
  const projects = (read ?? []).map((repository) => ({ repository, error: null, rows: [] }));
  for (const key of open ?? []) {
    const k = keyParts(key);
    const p = k ? projects.find((x) => x.repository.toLowerCase() === k.repository.toLowerCase()) : null;
    if (p) p.rows.push({ number: k.number });
  }
  return { projects };
}

// The clean-up: for each candidate, its state from gh; merged or closed, its refs go and then its
// folder. The folder is what names the pull request on the next run, so it stays — the key reported
// kept, with a line in errors — until the refs are removed: with no clone known, or a git failure.
// deps: { runGh(repository, args), git(clone, args), remove(folder), list(folder) }.
export async function cleanup({ appHome, open, read, clones = {} }, deps) {
  const out = { v: VERSION, closed: [], kept: [], errors: [] };
  const candidates = cleanupCandidates(await storedKeys(appHome, deps.list), readDoc(open, read));
  for (const key of candidates) {
    const { repository, number } = keyParts(key);
    const r = await deps.runGh(repository, ["pr", "view", String(number), "--repo", repository, "--json", "state"]);
    let state = null;
    try { state = r.ok ? JSON.parse(r.stdout)?.state ?? null : null; } catch { state = null; }
    if (!r.ok || !state) { out.errors.push(r.error ?? `GitHub gave no state for ${key}.`); out.kept.push(key); continue; }
    if (state !== "MERGED" && state !== "CLOSED") { out.kept.push(key); continue; }
    const clone = Object.entries(clones).find(([repo]) => repo.toLowerCase() === repository.toLowerCase())?.[1] ?? null;
    if (!clone) {
      out.errors.push(`${key} is ${state.toLowerCase()}, but no clone folder is known for ${repository}: its review refs and stored folder are kept.`);
      out.kept.push(key);
      continue;
    }
    let removed = true;
    for (const ref of REVIEW_REFS(number)) {
      const g = await deps.git(clone, ["update-ref", "-d", ref]);
      // A ref that was never fetched is no failure.
      if (g.code !== 0 && !/not a valid|does not exist|unable to resolve/i.test(`${g.stderr}`)) {
        out.errors.push(`git update-ref -d ${ref} failed in ${clone}: ${String(g.stderr).trim()}`);
        removed = false;
      }
    }
    if (!removed) { out.kept.push(key); continue; }
    await deps.remove(reviewFolder(appHome, repository, number));
    out.closed.push(key);
  }
  return out;
}

export const CLEANUP_LOG = "backlog/reviews-cleanup.log";
export const CLEANUP_LOG_LINES = 200;

// The clean-up log with `errors` appended, one line each under the time `now` (ms), cut to its
// newest CLEANUP_LOG_LINES lines. An error is left out when the last line logged of its pull
// request — of its own text, where it names none — says the same: every pass meets it again.
// Null when there is nothing to add.
export function cleanupLog(previous, errors, now) {
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const at = new Date(now).toISOString();
  const lines = String(previous ?? "").split(/\r?\n/).filter(Boolean);
  const subject = (text) => (/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+/.exec(text)?.[0] ?? text).toLowerCase();
  const last = new Map();
  for (const line of lines) {
    const text = line.slice(line.indexOf(" ") + 1);
    last.set(subject(text), text);
  }
  let added = 0;
  for (const e of errors) {
    const text = String(e).replace(/\s+/g, " ").trim();
    if (last.get(subject(text)) === text) continue;
    last.set(subject(text), text);
    lines.push(`${at} ${text}`);
    added++;
  }
  return added === 0 ? null : `${lines.slice(-CLEANUP_LOG_LINES).join("\n")}\n`;
}

// The Claude config folder whose installed plugin `status` answers for: the one the next delivery
// runs under (./review-session.js accountOf). A record that names a conversation is resumed under
// the account recorded with it, null there being Default; before any conversation the start runs
// under the account given (--config-dir), Default when none is. `home` is the user's home folder.
// A held terminal whose record names no conversation is answered for the account given too.
export function statusConfigDir(record, given, home) {
  const r = recordOf(record);
  const fallback = `${slashed(home)}/.claude`;
  return slashed((r.transcriptId ? r.configDir : given) ?? fallback) || fallback;
}

export function argsOf(argv) {
  const [command, ...rest] = argv;
  if (!["status", "record", "forget", "cleanup", "marks"].includes(command)) throw new Error(`Unknown command: ${command ?? "(none)"}`);
  const out = { command, clones: {} };
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    const value = rest[i + 1];
    if (!flag.startsWith("--") || value === undefined) throw new Error(`Cannot read ${flag}.`);
    i++;
    const name = flag.slice(2);
    if (name === "clone") {
      const at = value.indexOf("=");
      if (at <= 0) throw new Error(`--clone ${value} is no owner/name=<folder>.`);
      out.clones[value.slice(0, at)] = value.slice(at + 1);
    } else out[name] = value;
  }
  if (command === "marks") {
    out.keys = String(out.keys ?? "").split(",").map((k) => k.trim()).filter((k) => keyParts(k));
    return out;
  }
  if (command !== "cleanup") {
    out.number = Number(out.number);
    if (!sessionKey(out.repository, out.number)) throw new Error("--repository and --number name no pull request.");
  }
  if (command === "record") {
    try { out.set = JSON.parse(out.set); } catch { throw new Error("--set is no JSON."); }
  }
  const list = (v) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (command === "cleanup") { out.open = list(out.open); out.read = list(out.read); }
  return out;
}

async function main() {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const { execFile } = await import("node:child_process");
  let args;
  try {
    args = argsOf(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  const appHome = slashed(args["app-home"] ?? process.env.HERDR_APP_HOME ?? `${os.homedir()}/.config/herdr-app`);
  const run = (command, list, { cwd, env, timeout } = {}) => new Promise((done) => {
    execFile(command, list, { cwd, env: env ?? process.env, windowsHide: true, timeout: timeout ?? GH_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      done({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") || String(error?.message ?? "") });
    });
  });
  const readText = (path) => fs.readFile(path, "utf8").catch(() => null);
  const list = async (folder) => (await fs.readdir(folder, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const exists = (file) => fs.access(file).then(() => true, () => false);
  const writeJson = async (file, value) => {
    await fs.mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
    await fs.rename(temp, file);
  };
  const print = (doc) => process.stdout.write(`${JSON.stringify(doc)}\n`);

  if (args.command === "cleanup") {
    const out = await cleanup({ appHome, open: args.open, read: args.read, clones: args.clones }, {
      list,
      runGh: (repository, list) => runGh(repository, list, { appHome, run, readText }),
      git: (clone, list) => run("git", ["-C", clone, ...list]),
      remove: (folder) => fs.rm(folder, { recursive: true, force: true }),
    });
    const logFile = `${appHome}/${CLEANUP_LOG}`;
    const log = cleanupLog(await readText(logFile), out.errors, Date.now());
    // The answer does not wait on the log: a log that cannot be written loses its lines only.
    if (log !== null) await fs.mkdir(`${appHome}/backlog`, { recursive: true }).then(() => fs.writeFile(logFile, log)).catch(() => {});
    print(out);
    return;
  }
  const at = (file) => fs.stat(file).then((s) => s.mtimeMs, () => null);
  if (args.command === "marks") {
    const marks = {};
    for (const key of args.keys) {
      const { repository, number } = keyParts(key);
      const folder = reviewFolder(appHome, repository, number);
      let record = null;
      try { record = JSON.parse(await readText(`${folder}/${RECORD_FILE}`) ?? "null"); } catch { record = null; }
      const review = await readText(`${folder}/review.json`);
      marks[key] = {
        undecided: storedUndecided(storedRemarks(await readText(`${folder}/remarks.json`))),
        record: recordOf(record), outputs: { review: Boolean(review) }, outputsAt: { review: review ? await at(`${folder}/review.json`) : null },
      };
    }
    print({ v: VERSION, marks });
    return;
  }
  const folder = reviewFolder(appHome, args.repository, args.number);
  const file = `${folder}/${RECORD_FILE}`;
  const stored = async () => { try { return JSON.parse(await readText(file) ?? "null"); } catch { return null; } };
  if (args.command === "record") {
    const record = mergedRecord(await stored(), args.set);
    await writeJson(file, record);
    print({ v: VERSION, record });
  } else if (args.command === "forget") {
    await fs.rm(file, { force: true });
    await fs.rmdir(folder).catch(() => {});
    print({ v: VERSION, record: null });
  } else {
    const record = recordOf(await stored());
    const configDir = statusConfigDir(record, args["config-dir"], os.homedir());
    const walk = await readText(`${folder}/walkthrough.json`);
    const review = await readText(`${folder}/review.json`);
    const installed = await readText(`${configDir}/plugins/installed_plugins.json`);
    print({
      v: VERSION,
      record,
      // An empty walkthrough.json is an output too: one that cannot be read (storedWalkthrough).
      outputs: { walk: walk !== null, review: Boolean(review) },
      outputsAt: { walk: walk !== null ? await at(`${folder}/walkthrough.json`) : null, review: review ? await at(`${folder}/review.json`) : null },
      walkthrough: storedWalkthrough(walk),
      remarks: storedRemarks(await readText(`${folder}/remarks.json`)),
      reviewed: reviewedHead(review),
      skills: await installedSkills(installed, { list, exists }),
      policy: await installedPolicy(installed, { exists, read: readText }),
    });
  }
}

// Run as a script, not imported by its tests.
const invoked = process.argv[1] ? slashed(resolve(process.argv[1])).toLowerCase() : "";
if (invoked && slashed(fileURLToPath(import.meta.url)).toLowerCase() === invoked) await main();
