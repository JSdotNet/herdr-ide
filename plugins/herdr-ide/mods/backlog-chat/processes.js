// The computer's processes, to find the Claude under a terminal's shell, and what their command lines
// say of a dev container's Claude.

// Every process by parent: its pid, when it started (ms) and its command line.
export async function processTree(exec, win) {
  const r = win
    ? await exec("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}|{2}|{3}' -f $_.ProcessId, $_.ParentProcessId, $(if ($_.CreationDate) { [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }), $_.CommandLine }"])
    : await exec("ps", ["-A", "-o", "pid=,ppid=,etimes=,args="]);
  const map = new Map();
  for (const line of r.stdout.split("\n")) {
    const m = win ? /^(\d+)\|(\d+)\|(\d+)\|(.*)/.exec(line.trim()) : /^(\d+)\s+(\d+)\s+(\d+)\s+(.*)/.exec(line.trim());
    if (!m) continue;
    const p = { pid: Number(m[1]), start: win ? Number(m[3]) : Date.now() - Number(m[3]) * 1000, cmd: m[4] };
    map.set(Number(m[2]), [...(map.get(Number(m[2])) ?? []), p]);
  }
  return map;
}

// Whether process `pid` still runs; true when it cannot be told.
export async function processRuns(exec, pid, win) {
  const r = await exec(...(win ? ["tasklist", ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"]] : ["kill", ["-0", String(pid)]])).catch(() => null);
  if (!r) return true;
  return win ? Boolean(r.code) || r.stdout.includes(`"${pid}"`) : r.code === 0;
}

// `docker exec [-u user] [-e CLAUDE_CONFIG_DIR=dir] ... <container> claude`: a dev container's
// Claude, the way the devcontainer CLI starts it. Never show this line: it carries its env.
export function dockerExec(cmd) {
  if (!/docker(\.exe)?"?\s+exec\s/i.test(cmd)) return null;
  const m = /\s(\S+)\s+claude(\s|$)/.exec(cmd);
  if (!m) return null;
  return { container: m[1], user: /\s-u\s+(\S+)/.exec(cmd)?.[1] ?? null, dir: /\sCLAUDE_CONFIG_DIR=(\S+)/.exec(cmd)?.[1] ?? "" };
}

// The claude args of a `docker exec … claude …` line, for telling execs apart.
export const claudeArgs = (cmd) => (/\sclaude(\s.*)?$/.exec(cmd)?.[1] ?? "").replace(/["']/g, "").replace(/\s+/g, " ").trim();

// A container Claude's sessions/<pid>.json, if it is really this process's. The folder can be
// a volume shared by several containers, each running Claudes with the same low pids, so the
// file can be another container's (its `pidDomain` names the writer's pid namespace) or a dead
// process's with the same pid (its `procStart` is the writer's /proc/<pid>/stat start ticks).
// A good one is current: Claude rewrites it on /clear, unlike the tasks file it opened at start.
export function ownSession(file, ns, ticks) {
  if (!file?.sessionId) return null;
  if (file.pidDomain && ns && !file.pidDomain.endsWith(ns)) return null;
  if (file.procStart && ticks && String(file.procStart) !== String(ticks)) return null;
  return file;
}
