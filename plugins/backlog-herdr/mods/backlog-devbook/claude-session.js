// The Claude session behind a terminal, and its transcript, found the way the Activity pane finds
// them (mods/backlog-session/main.js): the terminal's `claude.session` label, else the Claude in its
// process tree (<claude folder>/sessions/<pid>.json); the transcript under whichever Claude folder
// it ran in, ~/.claude or an account's (./agent-settings.js, backlog-agents' copy).

import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { appHome, exec, hc, home } from "herdr";
import { claudeFoldersReader } from "./agent-settings.js";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const claudeFoldersNow = claudeFoldersReader({ read: (path) => readFile(path, "utf8"), appHome, home: home() });

// A Claude projects/ folder name for a working folder, as Claude Code makes it.
const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");

// UTF-8 bytes as a string (this runtime's Buffer can't decode, and there's no TextDecoder).
export function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return decodeURIComponent(escape(bin));
}

// The process tree, parent pid → [pid].
async function children() {
  const win = /^win/.test(os.platform());
  const r = win
    ? await exec("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ParentProcessId }"])
    : await exec("ps", ["-A", "-o", "pid=,ppid="]);
  const map = new Map();
  for (const line of r.stdout.split("\n")) {
    const m = /^(\d+)\D+(\d+)/.exec(line.trim());
    if (m) map.set(Number(m[2]), [...(map.get(Number(m[2])) ?? []), Number(m[1])]);
  }
  return map;
}

// The session id of the Claude running in `terminal` (a terminals() row), or null.
export async function sessionIdOf(terminal) {
  const label = terminal?.labels?.["claude.session"];
  if (typeof label === "string" && GUID.test(label)) return label.toLowerCase();
  if (!terminal?.address) return null;
  const got = await hc(["get", terminal.address, "--json"]);
  if (got.code !== 0) return null;
  const shell = JSON.parse(got.stdout)?.pid;
  if (!Number.isFinite(shell)) return null;
  const known = new Map();
  for (const folder of await claudeFoldersNow()) {
    for (const f of await readdir(`${folder}/sessions`).catch(() => [])) if (f.endsWith(".json")) known.set(Number(f.slice(0, -5)), folder);
  }
  const tree = known.has(shell) ? null : await children();
  const queue = [shell];
  while (queue.length) {
    const pid = queue.shift();
    if (known.has(pid)) {
      const file = JSON.parse(await readFile(`${known.get(pid)}/sessions/${pid}.json`, "utf8"));
      return typeof file?.sessionId === "string" ? file.sessionId.toLowerCase() : null;
    }
    queue.push(...(tree?.get(pid) ?? []));
  }
  return null;
}

// A session's transcript file, or null before it has one.
export async function transcriptOf(sessionId, cwd) {
  const folders = await claudeFoldersNow();
  if (cwd) {
    for (const folder of folders) {
      const guess = `${folder}/projects/${folderName(cwd)}/${sessionId}.jsonl`;
      if (await exists(guess)) return guess;
    }
  }
  for (const folder of folders) {
    for (const dir of await readdir(`${folder}/projects`).catch(() => [])) {
      const file = `${folder}/projects/${dir}/${sessionId}.jsonl`;
      if (await exists(file)) return file;
    }
  }
  return null;
}
