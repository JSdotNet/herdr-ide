#!/usr/bin/env node
// herdr's answer to devbook.session-host@1, one operation per call, as JSON on stdout:
//
//   node host-call.mjs running
//   node host-call.mjs start @<title file> @<brief file> [--branch <branch>] [--cut-from <ref>]
//   node host-call.mjs list
//   node host-call.mjs read <session id>
//   node host-call.mjs message <session id> @<text file>
//   node host-call.mjs wait <seconds>
//   node host-call.mjs title <title | @<title file>>
//   node host-call.mjs start-elsewhere <folder> @<title file> @<brief file>
//   node host-call.mjs publish @<plan.json>
//
// Run it in the caller's own herdr terminal, in the repository's checkout. An operation that went
// wrong prints { "error": … }, a start { "refused": "failed", "error": … }, and exits 1.

import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { appHomeFrom, claudeFolders, launchFrom, repositoryOfOrigin, settingsFrom, settingsPath } from "./agent-settings.mjs";
import { sessionHost, WORKTREE_ROOT } from "./host.mjs";
import { writePlanFile } from "./plan-file.mjs";

const HOME = os.homedir();
const LIMIT_MS = 120_000;
// How much longer than its own limit `hc wait` may take to answer.
const WAIT_SLACK_MS = 60_000;

const run = (command, args, { timeout = LIMIT_MS } = {}) => {
  const answer = spawnSync(command, args, { encoding: "utf8", windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024 });
  if (answer.error) {
    const late = answer.error.code === "ETIMEDOUT";
    return { status: 127, stdout: "", stderr: late ? `${command} did not end within ${timeout / 1000} seconds.` : answer.error.message };
  }
  return { status: answer.status ?? 1, stdout: answer.stdout ?? "", stderr: answer.stderr ?? "" };
};

// Null for a file that is not there; any other failure is the caller's to see.
const readText = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
};
const textOf = (value) => (String(value ?? "").startsWith("@") ? fs.readFileSync(value.slice(1), "utf8") : String(value ?? ""));

const appHome = appHomeFrom(process.env, HOME);
const launcher = `${appHome}/bin/start-claude.ps1`;

function launch({ cwd }) {
  const origin = run("git", ["-C", cwd, "remote", "get-url", "origin"]);
  return launchFrom("entries", {
    env: process.env, homeDir: HOME, fs, warn: (m) => console.error(m),
    repository: origin.status === 0 ? repositoryOfOrigin(origin.stdout) : null,
    inherited: process.env.CLAUDE_CONFIG_DIR || null,
  });
}

// A session's transcript, wherever Claude keeps it: under the folder of the account it ran on, by a
// name made from its working folder.
function transcriptOf(id) {
  const folders = new Set([...claudeFolders(settingsFrom(readText(settingsPath(appHome)), { home: HOME }), HOME), process.env.CLAUDE_CONFIG_DIR].filter(Boolean));
  for (const folder of folders) {
    const projects = path.join(folder, "projects");
    if (!fs.existsSync(projects)) continue;
    for (const project of fs.readdirSync(projects)) {
      const text = readText(path.join(projects, project, `${id}.jsonl`));
      if (text !== null) return text;
    }
  }
  return null;
}

const isFolder = (folder) => fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

function options(rest, names) {
  const given = {}, plain = [];
  for (let i = 0; i < rest.length; i += 1) {
    if (!names.includes(rest[i])) plain.push(rest[i]);
    else if (i + 1 < rest.length) given[rest[i]] = rest[i += 1];
    else throw new Error(`${rest[i]} needs a value.`);
  }
  return { given, plain };
}

const need = (values, usage) => {
  if (values.some((v) => !String(v ?? "").trim())) throw new Error(`Usage: host-call.mjs ${usage}`);
};

const planIn = (text) => {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`The plan is no JSON: ${error.message}`);
  }
};

async function main([operation, ...rest]) {
  const self = process.env.HC_TERMINAL_ID || null;
  const host = sessionHost({
    run, self, runId: process.env.CLAUDE_CODE_SESSION_ID || self, newId: randomUUID, newTab: () => `tb${randomBytes(16).toString("hex")}`,
    launcher, launcherText: readText(launcher), launch, transcriptOf, isFolder, root: process.env.BACKLOG_HERDR_WORKTREES || WORKTREE_ROOT,
  });
  if (operation === "publish") {
    need([rest[0]], "publish @<plan.json>");
    return writePlanFile(planIn(textOf(rest[0])), { appHome, fs });
  }
  const { running, why } = await host.running();
  if (operation === "running") return running ? { running } : { running, why };
  if (!running) throw new Error(why);
  switch (operation) {
    case "start": {
      const { given, plain: [title, brief] } = options(rest, ["--branch", "--cut-from"]);
      need([title, brief], "start @<title file> @<brief file> [--branch <branch>] [--cut-from <ref>]");
      if (!readText(launcher)) throw new Error(`The herdr IDE's launcher is not installed: ${launcher} is missing.`);
      const top = run("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"]);
      if (top.status !== 0) throw new Error("This folder is in no git checkout.");
      const [cwd, common] = top.stdout.trim().split(/\r?\n/);
      return host.start({ cwd, clone: path.dirname(common), title: textOf(title).trim(), brief: textOf(brief), branch: given["--branch"] ?? null, cutFrom: given["--cut-from"] ?? null });
    }
    case "start-elsewhere": {
      const [folder, title, brief] = rest;
      need([folder, title, brief], "start-elsewhere <folder> @<title file> @<brief file>");
      if (!readText(launcher)) throw new Error(`The herdr IDE's launcher is not installed: ${launcher} is missing.`);
      return host.startElsewhere({ folder, title: textOf(title).trim(), brief: textOf(brief) });
    }
    case "list":
      return host.list();
    case "read":
      need([rest[0]], "read <session id>");
      return host.read({ id: rest[0] });
    case "message":
      need([rest[0], rest[1]], "message <session id> @<text file>");
      return host.message({ id: rest[0], text: textOf(rest[1]) });
    case "wait": {
      const seconds = Number(rest[0]);
      if (!Number.isInteger(seconds) || seconds < 1) throw new Error("Usage: host-call.mjs wait <seconds>");
      const answer = run("hc", ["wait", "--children", "any", "--json", "--timeout", String(seconds)], { timeout: seconds * 1000 + WAIT_SLACK_MS });
      if (answer.status !== 0) throw new Error(`hc wait failed: ${(answer.stderr || answer.stdout).trim()}`);
      return { woke: true };
    }
    case "title":
      need([rest[0]], "title <title>");
      return host.title({ title: textOf(rest[0]) });
    default:
      throw new Error("Usage: host-call.mjs running|start|list|read|message|wait|title|start-elsewhere|publish");
  }
}

const operation = process.argv[2];
try {
  console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
  console.log(JSON.stringify({ ...(/^start/.test(operation ?? "") ? { refused: "failed" } : {}), error: error.message }, null, 2));
  // Anything but a plain Error is a bug: its stack is what the plugin's tool-failure hook records.
  if (error.name !== "Error") console.error(error.stack);
  process.exitCode = 1;
}
