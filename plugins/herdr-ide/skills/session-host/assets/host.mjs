// The operations of devbook.session-host@1 over herdr, free of Node: every outside call is passed
// in, so tests/session-host.test.mjs stands in for `hc`, `git` and `herdr-app`. host-call.mjs gives
// the real ones. `run(command, args, options)` answers { status, stdout, stderr }.
//
// A started session is known by its Claude transcript id: it stays the same when herdr restores a
// lost terminal. Labels on its terminal say which run started it, so nothing is kept in a file.

import { profileArguments } from "./agent-settings.mjs";

export const WORKTREE_ROOT = "D:/worktrees/herdr";
// The session that started it, and the title it was started with.
export const RUN_LABEL = "plan.session";
export const TITLE_LABEL = "plan.title";
// The step it works on. The Plan tab, Projects and backlog-herdr read this name too.
export const STEP_LABEL = "backlog.entry";
export const SESSION_LABEL = "claude.session";

// How long a started terminal may show no turn before that counts as a failed start.
export const START_GRACE_MS = 120_000;
export const RENAME_TRIES = 5;
export const RENAME_GAP_MS = 1_000;
export const RENAME_TIMEOUT_MS = 10_000;

const slashed = (path) => String(path ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const json = (text) => { try { return JSON.parse(String(text ?? "").trim()); } catch { return null; } };

const slugOf = (text, max) =>
  String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "");

// A terminal's name: at most 32 of a-z 0-9 -, unique by the transcript id's first eight characters.
export function terminalName(title, transcriptId) {
  const suffix = String(transcriptId).replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase();
  return `${slugOf(title, 23) || "session"}-${suffix}`;
}

// A tab's name: the title in 60 characters, null for none.
export const tabNameOf = (title) => oneLine(title).slice(0, 60).trim() || null;

export const worktreeFolder = ({ root = WORKTREE_ROOT, repo, name }) => `${slashed(root)}/${repo}/${String(name).replace(/[\\/]+/g, "-")}`;

// The folder `git worktree list --porcelain` shows on a branch, or null.
export function worktreeOf(porcelain, branch) {
  let folder = null;
  for (const line of String(porcelain ?? "").split(/\r?\n/)) {
    if (line.startsWith("worktree ")) folder = slashed(line.slice("worktree ".length).trim());
    else if (line.trim() === `branch refs/heads/${branch}`) return folder;
  }
  return null;
}

// The step a session runs, { id, title }: what its brief's first line names, else the last part of
// its branch. Null when neither says.
const BRIEF = /^\s*You run one step of the plan `[^`\n]+`: `(.+)` \(id `([^`\n]+)`\)/;
export function stepOf({ brief, branch }) {
  const named = BRIEF.exec(String(brief ?? ""));
  if (named) return { id: named[2], title: named[1] };
  const id = String(branch ?? "").split("/").slice(1).pop();
  return id ? { id, title: null } : null;
}

// Whether the launcher's text declares that it takes an option. An older one hands an option it
// does not know to claude, which refuses to start.
export const launcherAccepts = (text, option) => new RegExp(`^\\s*# accepts: --${option}\\s*$`, "m").test(String(text ?? ""));

// The command line of a session: the launcher, marked `plan`, with the brief last and unchanged.
export function launchArgv({ launcher, launcherText, transcriptId, brief, worktree = null, launch = {} }) {
  const { profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false } = launch;
  return [
    "pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher,
    ...(launcherAccepts(launcherText, "backlog-unattended") ? ["--backlog-unattended", "plan"] : []),
    ...(worktree && launcherAccepts(launcherText, "backlog-worktree") ? ["--backlog-worktree", worktree] : []),
    "--session-id", transcriptId,
    ...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount }),
    brief,
  ];
}

// A herdr terminal, as `hc get --json` answers it, in the contract's states: { state, error }.
export function stateOf(terminal, now = Date.now()) {
  const says = oneLine(terminal.status?.msg);
  if (terminal.state !== "live") {
    const code = terminal.exit_code;
    if (!code || terminal.signal || /kill|clos|parent/i.test(String(terminal.reason ?? ""))) return { state: "ended" };
    return { state: "failed", error: says || `Its program ended with exit code ${code}.` };
  }
  const status = terminal.status?.state ?? null;
  if (status === "blocked") return { state: "waiting-on-person", ...(says ? { waitsOn: says } : {}) };
  if (status === "error") return { state: "failed", error: says || "Claude stopped on an error." };
  if (status === "working") return { state: "working" };
  if (status === "done" || (status && terminal.turn > 0)) return { state: "ended" };
  if (now - (terminal.created_ms ?? 0) < START_GRACE_MS) return { state: "working" };
  // A terminal herdr restored counts its turns from 0 again.
  if (status) return { state: "ended" };
  return { state: "failed", error: "Claude did not take up its brief: look at its tab." };
}

// The last message of a Claude transcript, whole, or null. A message is one record per content
// block, all under one id. A sub-agent's messages are not the session's.
export function lastMessage(transcript) {
  let id = null, parts = [];
  for (const line of String(transcript ?? "").split("\n")) {
    if (!line.includes('"assistant"')) continue;
    const record = json(line);
    if (record?.type !== "assistant" || record.isSidechain || !Array.isArray(record.message?.content)) continue;
    const texts = record.message.content.filter((b) => b?.type === "text" && b.text?.trim()).map((b) => b.text);
    if (!texts.length) continue;
    const own = record.message.id ?? record.uuid;
    if (own !== id) { id = own; parts = []; }
    parts.push(...texts);
  }
  return parts.length ? parts.join("\n\n") : null;
}

// The operations, run from the caller's own terminal `self`. `runId` is the caller's transcript id.
// `launch({ cwd })` answers the profile and account a session starts with (agent-settings.mjs);
// `transcriptOf(id)` its transcript's text or null.
export function sessionHost({
  run, self, runId, newId, newTab, launcher, launcherText, launch = async () => ({}), transcriptOf = async () => null,
  isFolder = () => true, root = WORKTREE_ROOT, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  const call = async (command, args, options) => {
    const answer = await run(command, args, options);
    return { status: answer?.status ?? 1, stdout: String(answer?.stdout ?? ""), stderr: String(answer?.stderr ?? "") };
  };
  const why = (answer) => {
    const error = json(answer.stdout)?.error ?? json(answer.stderr)?.error;
    if (error?.message) return [error.message, error.hint].filter(Boolean).join(": ");
    return (answer.stderr || answer.stdout || `exit ${answer.status}`).trim();
  };
  const must = async (what, command, args, options) => {
    const answer = await call(command, args, options);
    if (answer.status !== 0) throw new Error(`${what} failed: ${why(answer)}`);
    return answer.stdout;
  };
  const get = async (address) => {
    const answer = await call("hc", ["get", address, "--json"]);
    return answer.status === 0 ? json(answer.stdout) : null;
  };
  const labelled = async (label) => {
    const rows = json(await must("hc ls", "hc", ["ls", "--all", "--json", ...(label ? ["--label", label] : [])]))?.terminals;
    if (!Array.isArray(rows)) throw new Error("hc ls answered no terminals.");
    return rows;
  };

  // herdr-app learns of a new tab from hc's events, so at first it may not know it: only that is
  // tried again. Whether the name took.
  const renameTab = async (id, name) => {
    for (let attempt = 1; ; attempt += 1) {
      const answer = await call("herdr-app", ["do", "tab.rename", JSON.stringify({ id, name })], { timeout: RENAME_TIMEOUT_MS });
      if (answer.status === 0) return true;
      if (attempt === RENAME_TRIES || !/no tab/i.test(`${answer.stdout}${answer.stderr}`)) return false;
      await wait(RENAME_GAP_MS);
    }
  };

  // Starts Claude in `folder` in a tab of the caller's space; answers the session. With `child`, it
  // is this run's: it ends with the caller's terminal, and herdr types its news into it.
  const startIn = async ({ folder, title, brief, step = null, child }) => {
    const transcriptId = String(newId());
    const space = (await get(self))?.labels?.["herdr.space"] ?? null;
    const tab = space ? newTab() : null;
    const labels = {
      ...(space ? { "herdr.space": space, "herdr.tab": tab } : {}),
      [SESSION_LABEL]: transcriptId, [TITLE_LABEL]: oneLine(title),
      ...(child ? { [RUN_LABEL]: runId } : {}), ...(step ? { [STEP_LABEL]: step.id } : {}),
    };
    const ran = await call("hc", [
      "run", "--bg", "--json", "--keep", ...(child ? [] : ["--no-parent"]), "--name", terminalName(title, transcriptId), "--cwd", folder,
      ...Object.entries(labels).flatMap(([key, value]) => ["--label", `${key}=${value}`]),
      "--", ...launchArgv({ launcher, launcherText, transcriptId, brief, worktree: child ? folder : null, launch: await launch({ cwd: folder }) }),
    ]);
    // A call that ran out of time may still have started it: only its label can tell. When that
    // cannot be read either, the worktree stays, as a session may be working in it.
    if (ran.status !== 0) {
      const rows = await labelled(`${SESSION_LABEL}=${transcriptId}`).catch(() => null);
      if (!rows?.length) throw Object.assign(new Error(`hc run failed: ${why(ran)}`), { mayRun: rows === null });
    }
    const named = tab ? await renameTab(tab, tabNameOf(title)) : false;
    return { id: transcriptId, folder, tabNamed: named };
  };

  // The worktree a session gets: { folder, undo }. `undo` takes back what was made here.
  const worktreeFor = async ({ cwd, clone, title, branch, cutFrom }) => {
    const git = (...args) => ["-C", cwd, ...args];
    // Offline, the refs at hand still serve; a ref that is missing fails below, by name.
    await call("git", git("fetch", "--quiet", "origin"));
    const repo = slashed(clone).split("/").pop();
    const held = branch ? worktreeOf(await must("git worktree list", "git", git("worktree", "list", "--porcelain")), branch) : null;
    if (held) {
      const same = (a, b) => slashed(a).toLowerCase() === slashed(b).toLowerCase();
      if (same(held, clone) || same(held, cwd)) throw new Error(`${branch} is checked out in ${held}, which is no worktree of the step's own: switch that folder to another branch.`);
      return { folder: held, undo: async () => {} };
    }
    const known = branch ? (await call("git", git("rev-parse", "--verify", "--quiet", `refs/heads/${branch}`))).status === 0 : false;
    const made = Boolean(branch && cutFrom && !known);
    const folder = worktreeFolder({ root, repo, name: branch ?? `${slugOf(title, 40) || "step"}-${String(newId()).slice(0, 8)}` });
    const how = made ? ["--no-track", "-b", branch, folder, cutFrom] : branch ? [folder, branch] : ["--detach", folder];
    await must("git worktree add", "git", git("worktree", "add", ...how));
    // `gh pr create` reads the branch its pull request goes into from here. Without it the brief
    // still names that branch, so a failure costs nothing.
    if (made) await call("git", git("config", `branch.${branch}.gh-merge-base`, cutFrom.replace(/^origin\//, "")));
    return {
      folder,
      undo: async () => {
        await call("git", git("worktree", "remove", "--force", folder));
        if (made) await call("git", git("branch", "-D", branch));
      },
    };
  };

  // The terminal of a session: the live one before one that finished.
  const terminalOf = async (id) => {
    if (!/^[\w-]+$/.test(String(id ?? ""))) throw new Error(`"${id}" is no session id.`);
    const rows = await labelled(`${SESSION_LABEL}=${id}`);
    const row = rows.find((r) => r.state === "live") ?? rows.at(-1);
    if (!row) throw new Error(`herdr has no session ${id}.`);
    return row;
  };

  return {
    // Whether herdr can be this caller's host: { running }, with why not.
    async running() {
      if (!self) return { running: false, why: "This session is not in a herdr terminal." };
      const answer = await call("hc", ["get", self, "--json"]);
      return answer.status === 0 ? { running: true } : { running: false, why: `herdr does not answer for this terminal: ${why(answer)}` };
    },

    async start({ cwd, clone, title, brief, branch = null, cutFrom = null }) {
      const { folder, undo } = await worktreeFor({ cwd, clone, title, branch, cutFrom });
      try {
        return await startIn({ folder, title, brief, step: stepOf({ brief, branch }), child: true });
      } catch (error) {
        if (!error.mayRun) await undo();
        throw error;
      }
    },

    async startElsewhere({ folder, title, brief }) {
      if (!/^([A-Za-z]:)?[\\/]/.test(String(folder ?? "")) || !isFolder(folder)) throw new Error(`"${folder}" is no folder on this machine; give its absolute path.`);
      return startIn({ folder: slashed(folder), title, brief, child: false });
    },

    // Every session this run started, live or finished: [{ id, title, worktree, state, … }].
    async list() {
      const terminals = await Promise.all((await labelled(`${RUN_LABEL}=${runId}`)).map(async (row) => {
        const answer = await call("hc", ["get", row.address, "--json"]);
        if (answer.status === 0) return json(answer.stdout);
        // A terminal removed since the list was read is gone. A caller takes a missing session for a
        // failed one, so any other failure is the whole list's.
        if (/not_found/.test(`${answer.stdout}${answer.stderr}`)) return null;
        throw new Error(`hc get ${row.address} failed: ${why(answer)}`);
      }));
      const sessions = new Map();
      for (const terminal of terminals) {
        const id = terminal?.labels?.[SESSION_LABEL];
        if (!id || (sessions.has(id) && terminal.state !== "live")) continue;
        sessions.set(id, { id, title: terminal.labels[TITLE_LABEL] ?? null, worktree: slashed(terminal.cwd), ...stateOf(terminal, now()) });
      }
      return [...sessions.values()];
    },

    // A session's last message: { text, from }. Without a transcript, what its screen shows.
    async read({ id }) {
      const terminal = await terminalOf(id);
      const text = lastMessage(await transcriptOf(id));
      if (text) return { text, from: "transcript" };
      return { text: (await must("hc read", "hc", ["read", terminal.address, "--lines", "200"])).trimEnd(), from: "screen" };
    },

    // Types `text` into a session. hc refuses one that shows a question, which stays the person's.
    async message({ id, text }) {
      const terminal = await terminalOf(id);
      if (terminal.state !== "live") throw new Error(`Session ${id} has ended with its terminal: it takes no message.`);
      await must("hc send", "hc", ["send", terminal.address, text, "--json"]);
      return { delivered: true };
    },

    // Names the caller's own tab: { titled }, with why not.
    async title({ title }) {
      const tab = (await get(self))?.labels?.["herdr.tab"];
      if (!tab) return { titled: false, why: "This session has no tab in the herdr app." };
      const name = tabNameOf(title);
      if (!name) throw new Error("No title given.");
      return (await renameTab(tab, name)) ? { titled: true } : { titled: false, why: "The herdr app did not take the name." };
    },
  };
}
