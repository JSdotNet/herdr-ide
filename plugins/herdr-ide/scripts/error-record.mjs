// The herdr IDE's local error records: where they are kept, the person's switch, and the one
// function a script calls to record an error. Nothing here contacts anyone; report-errors.mjs, beside
// this file in the plugin and in herdr's app home, reads what is recorded. See ADR 0002.
//
// <herdr app home>/herdr-ide/
//   error-reporting.json   { "mode": "off" | "dry-run" | "auto" }; no file, or any other text: off
//   errors/inbox/          one JSON file per recorded error, whole and unredacted

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

export const MODES = Object.freeze(["off", "dry-run", "auto"]);
const VERSION = /^\d+\.\d+\.\d+$/;

export const defaultHome = (homeDir = os.homedir()) => path.join(homeDir, ".config", "herdr-app");
export const appHomeOf = (env = process.env) => path.resolve(env.HERDR_APP_HOME || defaultHome());
export const pathsOf = (home) => {
  const root = path.join(home, "herdr-ide");
  const errors = path.join(root, "errors");
  return {
    root,
    switch: path.join(root, "error-reporting.json"),
    errors,
    inbox: path.join(errors, "inbox"),
    index: path.join(errors, "index.json"),
    drafts: path.join(errors, "drafts"),
    held: path.join(errors, "held"),
    lock: path.join(errors, "lock"),
  };
};

const samePath = (a, b) => {
  const plain = (p) => (process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p));
  return plain(a) === plain(b);
};

// A trial window breaks things on purpose: another app home than the default, or a core of its own.
export const isTrial = (home, env = process.env) => !samePath(home, defaultHome()) || Boolean(env.HC_SESSION);

export function readMode(home) {
  try {
    const { mode } = JSON.parse(fs.readFileSync(pathsOf(home).switch, "utf8"));
    return MODES.includes(mode) ? mode : "off";
  } catch {
    return "off";
  }
}

// The version herdr's copies were installed from, or null when the stamp is absent or broken.
export function installedVersion(home) {
  try {
    const { version } = JSON.parse(fs.readFileSync(path.join(home, "backlog", "mods-version.json"), "utf8"));
    return VERSION.test(version) ? version : null;
  } catch {
    return null;
  }
}

// The herdr that ran last on this home, which it writes down at each start, or null. herdr documents
// the file for its update notes only, so the reporter asks `herdr-app --version` when it says nothing.
export function herdrVersion(home) {
  try {
    const { last_run: version } = JSON.parse(fs.readFileSync(path.join(home, "update-notes.json"), "utf8"));
    return VERSION.test(version) ? version : null;
  } catch {
    return null;
  }
}

export function writeWhole(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const own = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(own, text);
    fs.renameSync(own, file);
  } catch (e) {
    fs.rmSync(own, { force: true });
    throw e;
  }
}

// A failure no change to this plugin can mend, or one it causes on purpose: no connection, a program
// that is not installed, a refused option. Whoever throws it knows that, so nobody downstream has to
// read it off the message. It is shown to the person like any other failure and never recorded.
export class ExpectedFailure extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "ExpectedFailure";
  }
}

// The errors the engine itself throws: a mistake in the code. A SyntaxError is left out, since a
// half-written JSON file gives one. The mods' unexpected.js holds the same four.
const ENGINE_ERRORS = ["TypeError", "ReferenceError", "RangeError", "InternalError"];
export const isEngineError = (name) => ENGINE_ERRORS.includes(name);

// The entry for a mod that does not load, from what herdr said about it: the one place, so that
// `herdr-app check` in the installer and the window's error list give one error, not two. herdr's
// own words around the error go: its warnings, the check's last line, and the mod it names in front.
export function loadFailure(mod, said) {
  const stack = String(said ?? "").replace(/\x1b\[[\d;]*m/g, "").split(/\r?\n/)
    .filter((line) => !/^\s*(?:\d{4}-\S+\s+)?(?:TRACE|DEBUG|INFO|WARN)\s+\w+::|^check failed: /.test(line)).join("\n").trim();
  const message = stack
    .replace(new RegExp(String.raw`^(?:mods?[\\/ ]+)?${mod}(?![\w-])(?: failed to load)?:\s*`), "")
    .replace(new RegExp(String.raw`^reloading [^\n]*?[\\/]${mod}:\s*`), "");
  return { component: `mods/${mod}`, operation: "load", kind: "LoadError", message, stack, urgent: true };
}

const minuteOf = (date) => date.toISOString().slice(0, 16).replace(/[-:]/g, "");
const AGAIN_MS = 60_000;
// When a record was made; NaN for none, or one that cannot be read.
function recordedAt(file) {
  try {
    return Date.parse(JSON.parse(fs.readFileSync(file, "utf8")).at);
  } catch {
    return NaN;
  }
}

const text = (value, max) => String(value ?? "").slice(0, max);

// Records one error for report-errors.mjs. `entry`: component (`mods/<name>` or `scripts/<file>`),
// operation, kind, message, stack, urgent (a load failure or crash, reported on its first
// occurrence), pluginVersion, run (the window or session it happened in; the herdr terminal when not
// given). Answers the file written, or null when reporting is off, this is a trial, or the same error
// was recorded less than a minute ago and report-errors.mjs has not read it yet. It never throws: a failure to record must not become a failure
// of what was recorded.
export function recordError(entry, { home = appHomeOf(), env = process.env, now = new Date() } = {}) {
  try {
    if (readMode(home) === "off" || isTrial(home, env)) return null;
    const record = {
      at: now.toISOString(),
      component: text(entry.component, 200),
      operation: text(entry.operation, 200),
      kind: text(entry.kind || "Error", 200),
      message: text(entry.message, 20_000),
      stack: text(entry.stack, 20_000),
      urgent: entry.urgent === true,
      pluginVersion: entry.pluginVersion ?? installedVersion(home),
      herdrVersion: herdrVersion(home),
      run: text(entry.run ?? env.HC_TERMINAL_ID, 200) || null,
    };
    const same = createHash("sha256")
      .update(JSON.stringify([record.component, record.operation, record.kind, record.message]))
      .digest("hex").slice(0, 16);
    // Named by the minute, so two programs that record one error at once write one file.
    const fileOf = (date) => path.join(pathsOf(home).inbox, `${minuteOf(date)}-${same}.json`);
    const file = fileOf(now);
    if (fs.existsSync(file)) return null;
    if (now - recordedAt(fileOf(new Date(now.getTime() - AGAIN_MS))) < AGAIN_MS) return null;
    writeWhole(file, `${JSON.stringify(record, null, 2)}\n`);
    return file;
  } catch {
    return null;
  }
}
