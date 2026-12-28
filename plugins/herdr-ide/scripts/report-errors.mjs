#!/usr/bin/env node
// Turns the herdr IDE's recorded errors into issue drafts for JSdotNet/herdr-ide. The top bar runs it
// every ten minutes and the launcher at each session start, from <herdr app home>/bin. In mode
// "dry-run" it contacts nobody; in mode "auto" it files the drafts through error-file.mjs. See ADR 0002.
//
//   node report-errors.mjs [--herdr-app <path|none>] [--json]
//   node report-errors.mjs --record      records the one error given as JSON on stdin, then ends
//   node report-errors.mjs --entry <json>   the same for a mod, which has no stdin to give
//
// One run: read what herdr-app reports as errors, group the inbox into errors/index.json by
// fingerprint, then write errors/drafts/<fingerprint>.md for each error that is due, or
// errors/held/<fingerprint>.md when its text may name someone. In mode "auto" it then files the
// drafts, held ones never. GitHub being away is told in the output and in index.json, and is no failure. Exits 2 on a wrong argument, 1 when it
// failed itself, which it never records.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appHomeOf, isEngineError, isTrial, loadFailure, pathsOf, readMode, recordError, writeWhole } from "./error-record.mjs";
import { cleanMessage, doubts, fingerprintOf, issueOf, publicFields } from "./error-draft.mjs";
import { NEW_PER_DAY, REPOSITORY, fileIssues } from "./error-file.mjs";
import { choiceFor, choicesFrom, githubAccountsPath, runGh } from "./github-accounts.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SETTLE_MS = 10 * MINUTE;
const KEEP_MS = 30 * DAY;
const KEEP_RECORDS = 5;
const LOCK_STALE_MS = 5 * MINUTE;

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const readJson = (file) => {
  try {
    return parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

// --- herdr's own error list -----------------------------------------------------------------------

function herdrApp(command, args) {
  if (command === "none") return null;
  const [program, first] = command.endsWith(".mjs") ? [process.execPath, [command]] : [command, []];
  const r = spawnSync(program, [...first, ...args], { encoding: "utf8", windowsHide: true, timeout: 20_000 });
  return r.status === 0 ? r.stdout : null;
}

const textsIn = (value) => {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];
};

// Whether an error of herdr's list is about this mod: it starts with the mod, by name ("mod <name>
// failed to load: …", "mod <name>: …") or by its path. A mod named further on is only mentioned, by
// another mod's error or by a settings file's.
const isOf = (mod, text) => new RegExp(String.raw`^(?:(?:mods?[\\/ ]+)?|(?:\\\\\?\\)?(?:[A-Za-z]:|~)?[\\/][^:\n]*[\\/]mods[\\/])${mod}(?![\w-])`).test(text);
const isLayout = (text) => /^(?:(?:\\\\\?\\)?(?:[A-Za-z]:|~)?[\\/][^:\n]*[\\/])?layouts[\\/]backlog\.json(?![\w.-])/.test(text);
// The watch on a mod's files is herdr's.
const HERDRS = /^(?:mod )?[\w-]+: no hot reload: /;

// The errors of `herdr-app status` that are this plugin's: about a mod it installs, or the backlog
// layout. herdr gives texts but documents no shape, so an object of texts is read as well: the
// first is then the mod's name.
export function ownStatusErrors(status, mods) {
  if (!Array.isArray(status?.errors)) return [];
  return status.errors.flatMap((item) => {
    const texts = textsIn(item).map((t) => t.trim()).filter(Boolean);
    const message = texts.join(": ");
    if (!message || HERDRS.test(message)) return [];
    const named = mods.find((m) => texts.length > 1 && texts[0] === m);
    if (named) return [loadFailure(named, texts.slice(1).join(": "))];
    const mod = mods.find((m) => isOf(m, message));
    if (mod) return [loadFailure(mod, message)];
    if (!isLayout(message) && !(status.layout === "backlog" && /^layout\b/i.test(message))) return [];
    return [{ component: "layouts/backlog", operation: "load", kind: "LoadError", message, stack: message, urgent: true }];
  });
}

// The mods this plugin installs, longest name first: named by the lock file, which lies beside this
// script in herdr's app home and one folder up in the plugin.
function ownMods() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const lock = readJson(path.join(here, "mods.lock.json")) ?? readJson(path.join(here, "..", "mods.lock.json"));
  if (!Array.isArray(lock)) throw new Error("mods.lock.json cannot be read, so no error can be told to be this plugin's.");
  return lock.filter((e) => e?.kind === "mod" && typeof e.name === "string").map((e) => e.name).sort((a, b) => b.length - a.length);
}

// --- the index ------------------------------------------------------------------------------------

// `never`: the errors a person rejected, by deleting the draft or the issue.
const emptyIndex = () => ({ version: 1, errors: {}, never: [], showing: [], opened: { day: "", count: 0 } });

function readIndex(file) {
  const read = readJson(file);
  return read?.version === 1 && read.errors && Array.isArray(read.showing) && read.opened ? { ...emptyIndex(), ...read } : emptyIndex();
}

// Adds one record to the index and answers its fingerprint, or null when it is not this plugin's.
function addRecord(index, record, versions, mods) {
  const fields = publicFields(record, mods);
  if (!fields) return null;
  const fingerprint = fingerprintOf(fields);
  if (index.never.includes(fingerprint)) return null;
  const known = index.errors[fingerprint];
  const error = known ?? { ...fields, urgent: false, count: 0, firstSeen: record.at, lastSeen: record.at, state: "waiting", records: [] };
  error.count += 1;
  error.urgent ||= record.urgent === true;
  if (record.at < error.firstSeen) error.firstSeen = record.at;
  if (record.at >= error.lastSeen) {
    error.lastSeen = record.at;
    error.message = fields.message;
    error.frames = fields.frames;
    error.pluginVersion = record.pluginVersion ?? null;
    error.herdrVersion = record.herdrVersion ?? versions.herdr;
    error.system = versions.system;
  }
  error.records = [...error.records, record].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP_RECORDS);
  index.errors[fingerprint] = error;
  return fingerprint;
}

const isDue = (error) => error.urgent || (error.count >= 2 && Date.parse(error.lastSeen) - Date.parse(error.firstSeen) >= SETTLE_MS);

// Every name on this machine that must not reach an issue: { names, unread }. `unread`: the settings
// files that are there but cannot be read, so that a name may be missing.
function privateNames(home) {
  const unread = [];
  const settingsFile = (name, isWhole = () => true) => {
    const file = path.join(home, "backlog", name);
    if (!fs.existsSync(file)) return null;
    const read = readJson(file);
    if (read && typeof read === "object" && !Array.isArray(read) && isWhole(read)) return read;
    unread.push(name);
    return null;
  };
  const user = [path.basename(os.homedir()), process.env.USERNAME, process.env.USER];
  try {
    user.push(os.userInfo().username);
  } catch {}
  // A person is named by a part of the name as well.
  const parts = user.flatMap((n) => String(n ?? "").split(/[\s._-]+/)).filter((n) => n.length > 2);
  const names = [os.hostname(), os.homedir(), ...user, ...parts];
  const repository = (value) => {
    if (typeof value === "string" && value.includes("/")) names.push(value, ...value.split("/"));
  };
  for (const r of settingsFile("repositories.json", (f) => Array.isArray(f.repositories))?.repositories ?? []) {
    repository(r?.repository);
    names.push(r?.alias);
  }
  for (const [name, login] of Object.entries(settingsFile("github-accounts.json") ?? {})) {
    repository(name);
    names.push(login);
  }
  const settings = settingsFile("agent-settings.json");
  for (const account of Array.isArray(settings?.accounts) ? settings.accounts : []) names.push(account?.id, account?.name);
  for (const name of Object.keys(settings?.repositories ?? {})) repository(name);
  return { names: names.filter((n) => typeof n === "string"), unread };
}

// An issue shows who filed it, so it is filed as the account the person chose for the repository, and
// never as whichever one gh has active.
function chosenAccount(home) {
  const file = githubAccountsPath(home);
  return fs.existsSync(file) ? choiceFor(choicesFrom(fs.readFileSync(file, "utf8")), REPOSITORY) : null;
}

// gh as one login for a whole run: a choice cleared meanwhile does not put the rest under another account.
export const ghAs = (login, deps) => (args) => runGh(REPOSITORY, args, { ...deps, readText: async () => JSON.stringify({ [REPOSITORY]: login }) });

const draftText = (issue, why) => [
  ...(why.length ? [`Held, not a draft to file: its text ${why.join(", ")}.`, ""] : []),
  `Title: ${issue.title}`,
  `Labels: ${issue.labels.join(", ")}`,
  "",
  issue.body,
].join("\n");

// --- one run --------------------------------------------------------------------------------------

// Takes the lock file and answers how to release it, or null while another run holds it. A lock older
// than a run can take was left by one that was killed.
function takeLock(file) {
  const own = randomUUID();
  const holder = () => {
    try {
      return fs.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, own, { flag: "wx" });
      return () => {
        if (holder() === own) fs.rmSync(file, { force: true });
      };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    const left = holder();
    try {
      if (Date.now() - fs.statSync(file).mtimeMs < LOCK_STALE_MS) return null;
      // Moved aside, not deleted: only one run can move it, and what it moved can still be checked.
      const aside = `${file}.${own}`;
      fs.renameSync(file, aside);
      const taken = fs.readFileSync(aside, "utf8") !== left;
      if (taken) fs.renameSync(aside, file);
      else fs.rmSync(aside, { force: true });
      if (taken) return null;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return null;
}

export async function run({ home = appHomeOf(), env = process.env, now = new Date(), herdrApp: command = "herdr-app", gh = null } = {}) {
  const started = Date.now();
  const mode = readMode(home);
  if (mode === "off") return { ran: false, why: "off" };
  if (isTrial(home, env)) return { ran: false, why: "trial" };
  const at = pathsOf(home);
  const release = takeLock(at.lock);
  if (!release) return { ran: false, why: "locked" };
  try {
    const index = readIndex(at.index);
    const mods = ownMods();

    // An error herdr goes on showing is one occurrence, however many runs see it.
    const status = parse(herdrApp(command, ["status"]) ?? "");
    if (status) {
      const own = ownStatusErrors(status, mods);
      const key = (e) => `${e.component} ${cleanMessage(e.message)}`;
      for (const e of own) if (!index.showing.includes(key(e))) recordError({ ...e, run: "" }, { home, env, now }); // herdr says not in which window
      index.showing = own.map(key);
    }

    const files = fs.existsSync(at.inbox) ? fs.readdirSync(at.inbox).filter((f) => f.endsWith(".json")).sort() : [];
    const versions = files.length
      ? { herdr: /\d+\.\d+\.\d+/.exec(herdrApp(command, ["--version"]) ?? "")?.[0] ?? null, system: `${os.type().replace("_NT", "")} ${os.release()}` }
      : null;
    const changed = new Set();
    for (const name of files) {
      const record = readJson(path.join(at.inbox, name));
      // Every writer renames a finished file into place, so one that does not parse never will.
      if (record && !Number.isNaN(Date.parse(record.at))) changed.add(addRecord(index, { ...record, at: new Date(record.at).toISOString() }, versions, mods));
    }

    const oldest = new Date(now.getTime() - KEEP_MS).toISOString();
    for (const [fingerprint, error] of Object.entries(index.errors)) {
      error.records = error.records.filter((r) => r.at >= oldest);
      if (error.lastSeen >= oldest) continue;
      delete index.errors[fingerprint];
      for (const folder of [at.drafts, at.held]) fs.rmSync(path.join(folder, `${fingerprint}.md`), { force: true });
    }

    const today = now.toISOString().slice(0, 10);
    if (index.opened.day !== today) index.opened = { day: today, count: 0 };
    const { names, unread } = privateNames(home);
    const summary = { ran: true, mode, read: files.length, drafted: [], held: [], waiting: 0 };
    const hold = (fingerprint, error, why) => {
      writeWhole(path.join(at.held, `${fingerprint}.md`), draftText(issueOf(fingerprint, error), why));
      fs.rmSync(path.join(at.drafts, `${fingerprint}.md`), { force: true });
      error.state = "held";
    };
    for (const [fingerprint, error] of Object.entries(index.errors)) {
      if (error.state === "drafted" && !fs.existsSync(path.join(at.drafts, `${fingerprint}.md`))) {
        index.never.push(fingerprint);
        delete index.errors[fingerprint];
        continue;
      }
      if (!isDue(error)) {
        summary.waiting += 1;
        continue;
      }
      if (error.state !== "waiting" && !changed.has(fingerprint)) continue;
      const why = doubts(error, names);
      const isNew = error.state !== "drafted";
      if (!why.length && isNew && index.opened.count >= NEW_PER_DAY) {
        summary.waiting += 1;
        continue;
      }
      if (why.length) hold(fingerprint, error, why);
      else {
        if (isNew) index.opened.count += 1;
        writeWhole(path.join(at.drafts, `${fingerprint}.md`), draftText(issueOf(fingerprint, error), why));
        fs.rmSync(path.join(at.held, `${fingerprint}.md`), { force: true });
        error.state = "drafted";
      }
      summary[error.state].push(fingerprint);
    }

    // The index first: a run that ends in between counts a record twice, and loses none.
    const save = () => writeWhole(at.index, `${JSON.stringify(index, null, 2)}\n`);
    save();
    for (const name of files) fs.rmSync(path.join(at.inbox, name), { force: true });
    if (mode === "auto") {
      if (index.filed?.day !== today) index.filed = { day: today, count: 0 };
      const login = chosenAccount(home);
      const stopped = unread.length ? `${unread.join(" and ")} cannot be read, so a private name could be missed`
        : login ? null
        : `no GitHub account is chosen for ${REPOSITORY}: add it on the Repositories tab of the Backlog settings, then choose its account on the Agents tab`;
      summary.filing = stopped
        ? { opened: [], reopened: [], updated: [], left: 0, doubtful: [], error: stopped }
        : await fileIssues({ errors: index.errors, never: index.never, filed: index.filed, names, gh: gh ?? ghAs(login, { appHome: home, env }), save, now, started });
      for (const fingerprint of summary.filing.doubtful) hold(fingerprint, index.errors[fingerprint], doubts(index.errors[fingerprint], names));
      // Kept for the person: the top bar shows nothing of a run.
      index.filing = { at: now.toISOString(), error: summary.filing.error };
      save();
    }
    return summary;
  } finally {
    release();
  }
}

const told = ({ filing }) => (filing
  ? `${filing.opened.length} filed, ${filing.reopened.length} reopened, ${filing.updated.length} updated${filing.error ? `; stopped: ${filing.error}` : ""}`
  : "dry-run; nothing is sent");

async function main(argv) {
  const opts = { herdrApp: "herdr-app", json: false, record: false, entry: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--json") opts.json = true;
    else if (argv[i] === "--record") opts.record = true;
    else if (argv[i] === "--entry" && argv[i + 1] !== undefined) opts.entry = argv[++i];
    else if (argv[i] === "--herdr-app" && argv[i + 1] !== undefined) opts.herdrApp = argv[++i];
    else {
      process.stderr.write(`report-errors: ${argv[i]} is no option, or lacks its value.\n`);
      return 2;
    }
  }
  try {
    if (opts.record || opts.entry !== null) {
      const entry = parse(opts.entry ?? fs.readFileSync(0, "utf8"));
      // A mod's entry comes from the window, which starts this script itself.
      if (entry && typeof entry === "object") recordError(opts.entry === null ? entry : { ...entry, run: `window ${process.ppid}` });
      return 0;
    }
    const summary = await run({ herdrApp: opts.herdrApp });
    if (opts.json) process.stdout.write(`${JSON.stringify(summary)}\n`);
    else if (!summary.ran) process.stdout.write(`Nothing done: ${{ off: "error reporting is off", trial: "this is a trial window", locked: "another run is busy" }[summary.why]}.\n`);
    else process.stdout.write(`${summary.read} read, ${summary.drafted.length} drafted, ${summary.held.length} held, ${summary.waiting} waiting (${told(summary)}).\n`);
    return 0;
  } catch (e) {
    // A bug in this script shows its stack, which the plugin's tool-failure hook looks for.
    process.stderr.write(`${isEngineError(e.name) ? e.stack : `report-errors: ${e.message}`}\n`);
    return 1;
  }
}

// Run directly, however the path reached it: a junction, a subst drive or a drive letter's case.
const real = (file) => {
  try {
    const r = fs.realpathSync.native(file);
    return process.platform === "win32" ? r.toLowerCase() : r;
  } catch {
    return null;
  }
};
if (process.argv[1] && real(process.argv[1]) !== null && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exitCode = await main(process.argv.slice(2));
