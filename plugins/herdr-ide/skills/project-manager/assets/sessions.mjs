// The repository's sessions as herdr lists them, read once for look.mjs, which reports them, and
// steer.mjs, which answers or nudges one: both hold the same terminals to be its sessions. cleanup.mjs
// shares its reads. It only
// reads: `hc ls`, `hc get`, `git rev-parse`, `git remote get-url`, and Claude's own files.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { claudeFolders, repositoryOfOrigin, settingsFrom, settingsPath } from "./agent-settings.mjs";
import { agentSkillsOf, conversationsOf, inRepository, isSession, lastActivity, lastReply, sessionRow } from "./decide.mjs";
import { skillChoicesFrom, sourcesPath } from "./sources-settings.mjs";

const LIMIT_MS = { hc: 15_000, git: 15_000, gh: 60_000, docker: 60_000, "herdr-app": 15_000 };
const AT_ONCE = 6;

// The programs that could not be started.
export const missing = new Set();
export function run(command, args, { env, limit = LIMIT_MS[command] } = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { env, windowsHide: true, timeout: limit, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error?.code === "ENOENT") missing.add(command);
      const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
      const why = error?.killed ? `${command} did not end within ${limit / 1000} seconds.` : String(error?.message ?? "");
      resolve({ code, stdout: String(stdout ?? ""), stderr: code === null ? why : String(stderr ?? "") });
    });
  });
}

export const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
// Null for a file that is missing or unreadable: no Stop all, no account beside the default one, no
// skill beside the starting ones.
export const readText = (file) => fs.readFile(file, "utf8").catch(() => null);
export const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// `work` over every item, AT_ONCE at a time, in the items' order.
export async function each(items, work) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < items.length) {
      const at = next++;
      out[at] = await work(items[at]);
    }
  }));
  return out;
}

export const git = async (folder, ...args) => {
  const r = await run("git", ["-C", folder, ...args]);
  return r.code === 0 ? firstLine(r.stdout) || null : null;
};

export async function folderFacts(cwd) {
  const common = await git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return { cwd, common, origin: common ? repositoryOfOrigin(await git(cwd, "remote", "get-url", "origin")) : null };
}

// Null for a file that is not there: a session's transcript is in one of the folders asked.
const writtenAt = (file) => fs.stat(file).then((s) => s.mtimeMs, () => null);

// A conversation's transcript as { file, at }, `at` the time of its last write, its sub-agents'
// included: a turn that waits on a sub-agent writes nothing in its own. Null when no Claude folder holds it.
async function transcriptOf(folders, id, cwd) {
  if (!/^[\w-]+$/.test(id)) return null;
  const projects = String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
  const candidates = folders.map((f) => `${f}/projects/${projects}`);
  for (const folder of folders) {
    // An account that never ran a session has no projects folder, and a session without sub-agents none for them.
    for (const name of await fs.readdir(`${folder}/projects`).catch(() => [])) candidates.push(`${folder}/projects/${name}`);
  }
  for (const candidate of candidates) {
    const file = `${candidate}/${id}.jsonl`;
    const at = await writtenAt(file);
    if (at === null) continue;
    const agents = `${candidate}/${id}/subagents`;
    const names = (await fs.readdir(agents).catch(() => [])).filter((n) => n.endsWith(".jsonl"));
    return { file, at: Math.max(at, ...(await each(names, (n) => writtenAt(`${agents}/${n}`))).map(Number)) };
  }
  return null;
}

// Claude's folder of every account.
export const claudeFoldersOf = async (appHome, home) => claudeFolders(settingsFrom(await readText(settingsPath(appHome)), { home }), home);

// The Claudes the account folders list as running, as [{ sessionId, cwd, pid }], from
// sessions/<pid>.json. One that was killed leaves its file.
export async function runningIn(folders) {
  const out = [];
  for (const folder of folders) {
    // A folder without a list adds nothing: the terminal's own label is then used.
    for (const name of await fs.readdir(`${folder}/sessions`).catch(() => [])) {
      const one = name.endsWith(".json") ? parsed(await readText(`${folder}/sessions/${name}`)) : null;
      if (one) out.push({ sessionId: one.sessionId, cwd: one.cwd, pid: one.pid });
    }
  }
  return out;
}

// A transcript's entries: none for a file that cannot be read, and without a line half written.
export const entriesOf = async (file) => (await readText(file) ?? "").split("\n").filter(Boolean).map(parsed).filter(Boolean);

// Every session of the repository as { row, terminal, transcripts, since, replied }: its row
// (decide.mjs), herdr's own answer for its terminal, the files of the conversations it may be running,
// and in ms when it last did something and, for a stuck one, when it last spoke; null when not known. Null when `hc ls` failed. What failed is added to `problems`.
export async function readSessions(repository, { appHome, home, own, now, stuckMs, problems }) {
  const failed = (r, what) => problems.push({ tool: "hc", problem: missing.has("hc") ? "hc is not installed or not on the PATH" : `${what} failed: ${firstLine(r.stderr) || firstLine(r.stdout) || `exit ${r.code}`}` });
  const ls = await run("hc", ["ls", "--json"]);
  const listed = ls.code === 0 ? parsed(ls.stdout)?.terminals : null;
  if (!Array.isArray(listed)) {
    failed(ls, "hc ls");
    return null;
  }
  const folders = await each([...new Set(listed.map((t) => t.cwd).filter(Boolean))], folderFacts);
  if (missing.has("git")) problems.push({ tool: "git", problem: "git is not installed or not on the PATH: a session's repository is taken from its folder's name" });
  const ours = new Set(folders.filter((f) => inRepository(repository, f)).map((f) => f.cwd));
  const terminals = await each(listed.filter((t) => ours.has(t.cwd)), async (t) => {
    const r = await run("hc", ["get", t.address, "--json"]);
    const terminal = r.code === 0 ? parsed(r.stdout) : null;
    // A terminal closed since the list was read is no problem.
    if (!terminal && !`${r.stdout}${r.stderr}`.includes('"not_found"')) failed(r, `hc get ${t.address}`);
    return terminal;
  });
  const claude = await claudeFoldersOf(appHome, home);
  const running = await runningIn(claude);
  const agentSkills = agentSkillsOf(skillChoicesFrom(await readText(sourcesPath(appHome))));
  return each(terminals.filter((t) => isSession(t, own, agentSkills)), async (terminal) => {
    const reads = ["working", "blocked"].includes(terminal.status?.state);
    const transcripts = reads ? (await each(conversationsOf(terminal, running), (id) => transcriptOf(claude, id, terminal.cwd))).filter(Boolean) : [];
    const written = transcripts.length ? Math.max(...transcripts.map((t) => t.at)) : null;
    const row = sessionRow(terminal, written, now, stuckMs);
    const files = transcripts.map((t) => t.file);
    const replies = row.state === "stuck" ? await each(files, async (file) => lastReply(await entriesOf(file)) ?? 0) : [];
    return { row, terminal, transcripts: files, since: lastActivity(terminal, written), replied: Math.max(...replies, 0) || null };
  });
}
