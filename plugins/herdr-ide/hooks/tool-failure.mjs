#!/usr/bin/env node
// Records a session's failed call of one of the IDE's own scripts, a Claude Code PostToolUseFailure
// hook on `node …` in Bash and PowerShell (hooks/hooks.json). It runs in the background, says nothing
// and exits 0: the session never waits for it or reads it. See ADR 0002. It acts only in a terminal
// herdr runs, which sets HC_TERMINAL_ID there.
//
// Most failed calls belong to the work done in the session, so one is recorded only when
//   - what it printed is a bug of an IDE script: an error of the engine with a line of that script's
//     folder in its stack, or a file that does not load. The script is one of a skill of the installed
//     plugin, its installer or error reporter, or one of an IDE mod in herdr's app home: a checkout of this repository is somebody's work,
//     and so is a person's own mod; and
//   - the command names that script, by its path or its file name.
// A script that refuses says so in a plain message, which is no bug. Only the error is recorded,
// never the command or the rest of its output.

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { isEngineError, recordError } from "../scripts/error-record.mjs";
import { recordFailure } from "./own-failure.mjs";

// Each run of characters has a limit, so that a long output is read in linear time.
const FILE = String.raw`/[\w./-]{1,200}\.m?js`;
const PLUGIN = String.raw`/plugins/cache/[^/"'\n]{1,100}/herdr-ide/(?<version>\d+\.\d+\.\d+)`;
// The installer with the two files of a mod it reads, and the reporter with the files it is made of, in the plugin or in herdr's app home.
const REPORTER = "report-errors|error-record|error-draft|error-file|github-accounts|versions";
const SCRIPT = String.raw`(?:(?<installer>scripts/install-mods\.mjs|mods/backlog-area/(?:mods-update|versions)\.js)|scripts/(?:${REPORTER})\.mjs)`;
const SKILL = String.raw`${PLUGIN}/(?:(?<skill>skills/[\w-]{1,60})${FILE}|${SCRIPT})`;
const BIN = String.raw`/herdr-app/bin/(?:${REPORTER})\.mjs`;
const MOD = String.raw`/herdr-app/mods/(?<mod>[\w-]{1,60})${FILE}`;
const OWN = new RegExp(`${SKILL}|${MOD}|${BIN}`, "g");
// An error as node prints it: its name, a code, its message, and its stack.
const PRINTED = /^([A-Z]\w*Error|Error)(?: \[(\w+)\])?: (.*)\n((?:[ \t]+at .*(?:\n|$))+)/gm;

// Text as compared: no colours, slashes forward, and a file URL's %20 as the space it is.
const plain = (text) => text.replace(/\x1b\[[\d;]*m/g, "").replace(/\r\n/g, "\n").replace(/%20/g, " ").replace(/\\+/g, "/");

// The record for one failed call, or null when it is not a bug of the IDE's. `mods` names the IDE's mods.
export function failureOf({ tool_name: tool, tool_input: input, error, is_interrupt: interrupted } = {}, mods = []) {
  if ((tool !== "Bash" && tool !== "PowerShell") || interrupted || typeof input?.command !== "string" || typeof error !== "string") return null;
  const command = plain(input.command);
  if (!/(?:^|[\s;&|(/"'])node(?:\.exe)?["']?\s/.test(command)) return null;
  // The IDE's files that a text names, top first.
  const ownIn = (text) => [...text.matchAll(OWN)].filter(({ groups }) => !groups.mod || mods.includes(groups.mod));
  const said = plain(error);
  const named = ownIn(command).length > 0 || ownIn(said).some(([file]) => command.includes(file.slice(file.lastIndexOf("/") + 1)));
  if (!named) return null;
  // Node names the file it could not load above the error, on a line of its own.
  const unloaded = said.split("\n").find((l) => /^file:\/\/.*:\d+$/.test(l) && ownIn(l).length > 0);
  for (const [, kind, code, message, stack] of said.matchAll(PRINTED)) {
    // The stack of a file that does not load names node's loader only, so the file is put on top.
    const importer = code === "ERR_MODULE_NOT_FOUND" ? message.split(" imported from ")[1] ?? "" : "";
    const top = kind === "SyntaxError" && ownIn(stack).length === 0 ? unloaded : importer;
    const broken = Boolean(top) && ownIn(top).length > 0;
    if (!broken && !isEngineError(kind)) continue;
    const at = ownIn(broken ? top : stack)[0]?.groups;
    if (!at) continue;
    return {
      component: at.skill ?? (at.mod ? `mods/${at.mod}` : `scripts/${at.installer ? "install-mods" : "report-errors"}.mjs`), operation: broken ? "load for a session" : "run by a session", kind, message,
      stack: broken ? `    at ${top}\n${stack}` : stack, urgent: broken, ...(at.version && { pluginVersion: at.version }),
    };
  }
  return null;
}

function installedMods() {
  const lock = JSON.parse(fs.readFileSync(new URL("../mods.lock.json", import.meta.url), "utf8"));
  return lock.filter((e) => e.kind === "mod").map((e) => e.name);
}

async function main() {
  if (!process.env.HC_TERMINAL_ID) return;
  try {
    let raw = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) raw += chunk;
    const input = JSON.parse(raw);
    const failure = failureOf(input, installedMods());
    if (failure) recordError({ ...failure, run: input.session_id });
  } catch (e) {
    await recordFailure("tool-failure.mjs", e);
  }
  process.exitCode = 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
