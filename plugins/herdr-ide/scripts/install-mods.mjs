#!/usr/bin/env node
// Copies what mods.lock.json names from an installed herdr-ide plugin into herdr's app home,
// checks every mod with `herdr-app check`, and stamps the plugin version once all of it passed.
// The Backlog settings dialog's Mods tab runs it when the person clicks Update; nothing runs it on
// its own. herdr reloads a mod or a layout when its files change, so the copy is the reload.
//
//   node install-mods.mjs [--plugin <dir>] [--home <app home>] [--herdr-app <path|none>] [--json]
//
// --plugin    the plugin folder holding mods.lock.json (default: this script's parent folder)
// --home      herdr's app home (default: $HERDR_APP_HOME, else ~/.config/herdr-app)
// --herdr-app the checker (default: herdr-app on PATH); `none` skips the checks, a .mjs path runs
//             under this node (for the tests)
// --json      print the summary as JSON only
//
// A mod folder is made to match its source: every file written, then the files the source no
// longer has removed — inside that one named folder only. Nothing the lock file does not name is
// touched. A github entry is fetched at its pinned commit with git; BACKLOG_HERDR_GITHUB_BASE
// replaces https://github.com (the tests point it at a local folder). Exits 1 on any failure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  STAMP_FILE,
  appHomeFrom,
  copyOrder,
  localSourceOf,
  lockEntriesFrom,
  stampText,
  targetOf,
} from "../mods/backlog-area/mods-update.js";
import { ExpectedFailure, loadFailure, recordError } from "./error-record.mjs";

function parseArgs(argv) {
  const opts = { plugin: null, home: null, herdrApp: "herdr-app", json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value.`);
      return v;
    };
    if (a === "--plugin") opts.plugin = value();
    else if (a === "--home") opts.home = value();
    else if (a === "--herdr-app") opts.herdrApp = value();
    else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown argument ${a}.`);
  }
  return opts;
}

// Every file under `dir`, as paths relative to it with forward slashes.
function filesUnder(dir, rel = "") {
  const out = [];
  for (const d of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...filesUnder(dir, r));
    else if (d.isFile()) out.push(r);
  }
  return out;
}

// Removes the folders under `dir` left empty, deepest first; `dir` itself stays.
function pruneEmpty(dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const sub = path.join(dir, d.name);
    pruneEmpty(sub);
    if (fs.readdirSync(sub).length === 0) fs.rmdirSync(sub);
  }
}

// Makes the folder `target` match `source`: writes every file, then removes what source lacks.
function syncFolder(source, target) {
  if (!fs.statSync(source).isDirectory()) throw new Error(`${source} is not a folder.`);
  const wanted = filesUnder(source);
  fs.mkdirSync(target, { recursive: true });
  for (const rel of wanted) {
    const to = path.join(target, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(source, rel), to);
  }
  const keep = new Set(wanted);
  const removed = [];
  for (const rel of filesUnder(target)) {
    if (keep.has(rel)) continue;
    fs.rmSync(path.join(target, rel), { force: true });
    removed.push(rel);
  }
  pruneEmpty(target);
  return removed;
}

function copyFile(source, target) {
  if (!fs.statSync(source).isFile()) throw new Error(`${source} is not a file.`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

const RUN_MS = 60_000;

// A program that is not there, or does not answer in time, is no fault of this plugin.
function run(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout: RUN_MS, ...options });
  if (r.error?.code === "ENOENT") throw new ExpectedFailure(`${command} is not installed, or not on PATH.`, { cause: r.error });
  if (r.error?.code === "ETIMEDOUT") throw new ExpectedFailure(`${command} did not end within ${RUN_MS / 1000} seconds.`, { cause: r.error });
  if (r.error) throw r.error;
  return r;
}

// What git says when it cannot reach the server.
const NO_CONNECTION = /could not resolve host|unable to access|timed out|connection (?:refused|reset)/i;

// Fetches owner/repo at commit into a fresh temp folder once per run; answers the folder. The
// checkout keeps the commit's bytes (no autocrlf), so a pinned mod lands as it was pinned.
function fetcher(tempRoot) {
  const fetched = new Map();
  const base = (process.env.BACKLOG_HERDR_GITHUB_BASE || "https://github.com").replace(/[\\/]+$/, "");
  return (entry) => {
    const key = `${entry.owner}/${entry.repo}@${entry.commit}`;
    if (fetched.has(key)) return fetched.get(key);
    const dir = fs.mkdtempSync(path.join(tempRoot, "repo-"));
    const url = `${base}/${entry.owner}/${entry.repo}.git`;
    for (const args of [["init", "-q"], ["fetch", "-q", "--depth", "1", url, entry.commit], ["-c", "advice.detachedHead=false", "-c", "core.autocrlf=false", "checkout", "-q", "FETCH_HEAD"]]) {
      const r = run("git", args, { cwd: dir });
      if (r.status === 0) continue;
      const said = (r.stderr || r.stdout).trim();
      const Failure = args[0] === "fetch" && NO_CONNECTION.test(said) ? ExpectedFailure : Error;
      throw new Failure(`git ${args[0] === "-c" ? "checkout" : args[0]} ${url} at ${entry.commit} failed: ${said}`);
    }
    fetched.set(key, dir);
    return dir;
  };
}

// { ok, output }, and `expected` when the checker itself could not run.
function check(herdrApp, folder) {
  const [command, args] = herdrApp.endsWith(".mjs")
    ? [process.execPath, [herdrApp, "check", folder]]
    : [herdrApp, ["check", folder]];
  try {
    const r = run(command, args);
    const output = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
    // herdr ends its verdict on a mod with this line. A checker that could not start, or that crashed
    // when the machine ran out of memory, says nothing about the mod.
    return { ok: r.status === 0, output, expected: !/^check failed: /m.test(output) };
  } catch (e) {
    return { ok: false, output: String(e?.message ?? e), expected: e instanceof ExpectedFailure };
  }
}

// `onFault` is told each failure that is the plugin's own, as { mod, message }: mod null for the
// installation itself. An ExpectedFailure is in the summary only.
export function install({ plugin, home, herdrApp = "herdr-app", onFault = () => {} }) {
  const summary = { version: null, copied: [], removed: [], checks: [], errors: [], stamped: false };
  const failed = (e, message = e.message) => {
    summary.errors.push(message);
    if (!(e instanceof ExpectedFailure)) onFault({ mod: null, message });
  };
  let tempRoot = null;
  try {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-herdr-mods-"));
    summary.version = JSON.parse(fs.readFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), "utf8")).version ?? null;
    const entries = copyOrder(lockEntriesFrom(fs.readFileSync(path.join(plugin, "mods.lock.json"), "utf8")));
    const fetch = fetcher(tempRoot);
    for (const entry of entries) {
      try {
        const source = entry.source.startsWith("local:")
          ? localSourceOf(entry, plugin)
          : path.join(fetch(entry), ...entry.path.split("/"));
        const target = targetOf(entry, home);
        if (entry.kind === "mod") {
          for (const rel of syncFolder(source, target)) summary.removed.push(`${entry.name}/${rel}`);
        } else copyFile(source, target);
        summary.copied.push(`${entry.kind}:${entry.name}`);
      } catch (e) {
        failed(e, `${entry.kind} ${entry.name}: ${e.message}`);
      }
    }
    if (herdrApp !== "none") {
      for (const entry of entries.filter((e) => e.kind === "mod" && summary.copied.includes(`mod:${e.name}`))) {
        const { ok, output, expected } = check(herdrApp, targetOf(entry, home));
        summary.checks.push({ name: entry.name, ok, output });
        if (!ok && !expected) onFault({ mod: entry.name, message: output });
      }
    }
    const passed = summary.errors.length === 0 && summary.checks.every((c) => c.ok) && summary.copied.length === entries.length;
    if (passed && summary.version) {
      const stamp = path.join(home, ...STAMP_FILE.split("/"));
      fs.mkdirSync(path.dirname(stamp), { recursive: true });
      fs.writeFileSync(stamp, stampText({ version: summary.version, at: new Date().toISOString() }));
      summary.stamped = true;
    } else if (passed) failed(new Error("plugin.json names no version, so nothing was stamped."));
  } catch (e) {
    failed(e);
  } finally {
    try {
      if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch (e) {
      failed(e, `The temporary folder could not be removed: ${e.message}`);
    }
  }
  return summary;
}

// Records one of the plugin's own failures, for report-errors.mjs. See ADR 0002.
function recordFault({ mod, message }, pluginVersion, home) {
  const what = mod
    ? loadFailure(mod, message)
    : { component: "scripts/install-mods.mjs", operation: "install", kind: "InstallError", message, urgent: true };
  recordError({ ...what, pluginVersion }, { home });
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(2);
  }
  const plugin = path.resolve(opts.plugin ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const home = path.resolve(opts.home ?? appHomeFrom(process.env, os.homedir()));
  const faults = [];
  const summary = install({ plugin, home, herdrApp: opts.herdrApp, onFault: (fault) => faults.push(fault) });
  const failed = !summary.stamped;
  for (const fault of faults) recordFault(fault, summary.version, home);
  if (opts.json) process.stdout.write(`${JSON.stringify(summary)}\n`);
  else {
    process.stdout.write(`Backlog herdr mods ${summary.version ?? "(unknown version)"} into ${home}\n`);
    process.stdout.write(`Copied: ${summary.copied.join(", ") || "nothing"}\n`);
    if (summary.removed.length) process.stdout.write(`Removed: ${summary.removed.join(", ")}\n`);
    for (const c of summary.checks) process.stdout.write(`check ${c.name}: ${c.ok ? "ok" : `FAILED\n${c.output}`}\n`);
    for (const e of summary.errors) process.stdout.write(`error: ${e}\n`);
    process.stdout.write(summary.stamped ? "Stamped.\n" : "Not stamped.\n");
  }
  process.exit(failed ? 1 : 0);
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
if (process.argv[1] && real(process.argv[1]) !== null && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) main();
