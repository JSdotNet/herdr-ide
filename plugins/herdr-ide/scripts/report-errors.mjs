#!/usr/bin/env node
// Turns the herdr IDE's recorded errors into issue drafts for JSdotNet/herdr-ide. The top bar runs it
// every ten minutes and the launcher at each session start, from <herdr app home>/bin. This version
// contacts nobody: "auto" writes drafts as "dry-run" does. See ADR 0002.
//
//   node report-errors.mjs [--herdr-app <path|none>] [--json]
//   node report-errors.mjs --record      records the one error given as JSON on stdin, then ends
//   node report-errors.mjs --entry <json>   the same for a mod, which has no stdin to give
//
// One run: read what herdr-app reports as errors, group the inbox into errors/index.json by
// fingerprint, then write errors/drafts/<fingerprint>.md for each error that is due, or
// errors/held/<fingerprint>.md when its text may name someone. Exits 2 on a wrong argument, 1 when it
// failed itself, which it never records.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appHomeOf, isTrial, pathsOf, readMode, recordError, writeWhole } from "./error-record.mjs";
import { cleanMessage, doubts, fingerprintOf, issueOf, publicFields } from "./error-draft.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SETTLE_MS = 10 * MINUTE;
const KEEP_MS = 30 * DAY;
const KEEP_RECORDS = 5;
const NEW_PER_DAY = 5;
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

// The errors of `herdr-app status` that are this plugin's: one that names a mod it installs, or the
// backlog layout. herdr documents no shape for an item, so a text and an object of
// texts are both read.
export function ownStatusErrors(status, mods) {
  if (!Array.isArray(status?.errors)) return [];
  return status.errors.flatMap((item) => {
    const message = textsIn(item).join(": ").trim();
    if (!message) return [];
    const mod = mods.find((m) => new RegExp(`(?<![\\w-])${m}(?![\\w-])`).test(message));
    const layout = /layouts[\\/]backlog\.json/.test(message) || (status.layout === "backlog" && /^layout\b/i.test(message));
    if (!mod && !layout) return [];
    return [{ component: mod ? `mods/${mod}` : "layouts/backlog", operation: "load", kind: "LoadError", message, stack: message, urgent: true }];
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

const emptyIndex = () => ({ version: 1, errors: {}, showing: [], opened: { day: "", count: 0 } });

function readIndex(file) {
  const read = readJson(file);
  return read?.version === 1 && read.errors && Array.isArray(read.showing) && read.opened ? read : emptyIndex();
}

// Adds one record to the index and answers its fingerprint, or null when it is not this plugin's.
function addRecord(index, record, versions, mods) {
  const fields = publicFields(record, mods);
  if (!fields) return null;
  const fingerprint = fingerprintOf(fields);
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
    error.herdrVersion = versions.herdr;
    error.system = versions.system;
  }
  error.records = [...error.records, record].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP_RECORDS);
  index.errors[fingerprint] = error;
  return fingerprint;
}

const isDue = (error) => error.urgent || (error.count >= 2 && Date.parse(error.lastSeen) - Date.parse(error.firstSeen) >= SETTLE_MS);

// Every name on this machine that must not reach an issue.
function privateNames(home) {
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
  const listed = readJson(path.join(home, "backlog", "repositories.json"))?.repositories;
  for (const r of Array.isArray(listed) ? listed : []) {
    repository(r?.repository);
    names.push(r?.alias);
  }
  for (const [name, login] of Object.entries(readJson(path.join(home, "backlog", "github-accounts.json")) ?? {})) {
    repository(name);
    names.push(login);
  }
  const settings = readJson(path.join(home, "backlog", "agent-settings.json"));
  for (const account of Array.isArray(settings?.accounts) ? settings.accounts : []) names.push(account?.id, account?.name);
  for (const name of Object.keys(settings?.repositories ?? {})) repository(name);
  return names.filter((n) => typeof n === "string");
}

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

export function run({ home = appHomeOf(), env = process.env, now = new Date(), herdrApp: command = "herdr-app" } = {}) {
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
      for (const e of own) if (!index.showing.includes(key(e))) recordError(e, { home, env, now });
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
    const names = privateNames(home);
    const summary = { ran: true, mode, read: files.length, drafted: [], held: [], waiting: 0 };
    for (const [fingerprint, error] of Object.entries(index.errors)) {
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
      if (!why.length && isNew) index.opened.count += 1;
      const [to, from] = why.length ? [at.held, at.drafts] : [at.drafts, at.held];
      writeWhole(path.join(to, `${fingerprint}.md`), draftText(issueOf(fingerprint, error), why));
      fs.rmSync(path.join(from, `${fingerprint}.md`), { force: true });
      error.state = why.length ? "held" : "drafted";
      summary[error.state].push(fingerprint);
    }

    // The index first: a run that ends in between counts a record twice, and loses none.
    writeWhole(at.index, `${JSON.stringify(index, null, 2)}\n`);
    for (const name of files) fs.rmSync(path.join(at.inbox, name), { force: true });
    return summary;
  } finally {
    release();
  }
}

function main(argv) {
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
      if (entry && typeof entry === "object") recordError(entry);
      return 0;
    }
    const summary = run({ herdrApp: opts.herdrApp });
    if (opts.json) process.stdout.write(`${JSON.stringify(summary)}\n`);
    else if (!summary.ran) process.stdout.write(`Nothing done: ${{ off: "error reporting is off", trial: "this is a trial window", locked: "another run is busy" }[summary.why]}.\n`);
    else process.stdout.write(`${summary.read} read, ${summary.drafted.length} drafted, ${summary.held.length} held, ${summary.waiting} waiting (${summary.mode}; nothing is sent).\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`report-errors: ${e.message}\n`);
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
if (process.argv[1] && real(process.argv[1]) !== null && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
