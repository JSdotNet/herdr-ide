// The Claude session behind a terminal, and its transcript, found the way the Activity pane finds
// them (mods/backlog-session/main.js): the terminal's `claude.session` label, else the Claude in its
// process tree (<claude folder>/sessions/<pid>.json); the transcript under whichever Claude folder
// it ran in, ~/.claude or an account's (./agent-settings.js, backlog-agents' copy).

import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { appHome, exec, hc, home, readTextFile } from "herdr";
import { claudeFoldersReader } from "./agent-settings.js";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const claudeFoldersNow = claudeFoldersReader({ read: (path) => readFile(path, "utf8"), appHome, home: home() });
// Those folders' files, an account's outside home included (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });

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
  const known = await sessionFolders(claudeFs, await claudeFoldersNow());
  const tree = known.has(shell) ? null : await children();
  const queue = [shell];
  while (queue.length) {
    const pid = queue.shift();
    if (known.has(pid)) {
      const file = JSON.parse(await claudeFs.readText(`${known.get(pid)}/sessions/${pid}.json`));
      return typeof file?.sessionId === "string" ? file.sessionId.toLowerCase() : null;
    }
    queue.push(...(tree?.get(pid) ?? []));
  }
  return null;
}

// A session's transcript file, or null before it has one.
export async function transcriptOf(sessionId, cwd) {
  return transcriptIn(claudeFs, await claudeFoldersNow(), sessionId, cwd);
}

// A transcript's whole lines after byte `pos`, at most `max` bytes of them: { text, end, more }, text
// null when it shrank; null when it cannot be read.
export const transcriptAfter = (file, pos, max) => claudeFs.readAfter(file, pos, max);
