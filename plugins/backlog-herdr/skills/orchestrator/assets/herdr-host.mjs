// The herdr adapter of the session-host port (session-host-port.mjs, local ADR 0038 §4): each of
// the five operations as the herdr command that does it, measured in docs/rehearsal.md against
// herdr-app 0.1.18 and hc 0.1.23.
//
//   Start       `git worktree add -b herdr/<name> <root>/<repo>/<name> origin/HEAD` in the clone
//               folder (HEAD where it has no origin/HEAD), then
//               `herdr-app do tab.new` with that folder, argv running Claude through the
//               start-claude.ps1 launcher with --backlog-unattended orchestrator (when the
//               launcher takes it), --session-id <a new id> and the
//               entry-session profile's --permission-mode (auto unless the person chose
//               acceptEdits or dontAsk) and --settings, the account's --config-dir when it is not
//               Default, and the brief as `task`
//   Report id   that new id: Claude's transcript id, the one the session's link_session carries
//   List        `hc ls --json --all`
//   Read state  the terminal's `status` there: working → working, blocked → waiting, idle or
//               done → idle; a live terminal that has not reported yet is working (hc's own rule)
//   Deliver     `hc send <terminal> <message>`, which waits for a person's unfinished draft and
//               refuses a blocked program
//
// A tab.new terminal has no parent, so stopping the orchestrator never stops a session it
// started: the `--outlive-parent` semantics hold without the flag, which only `hc run` takes.
//
// Each start is recorded — the request, the transcript id, the folder, the branch and, once
// `hc ls` shows it, the terminal — and the terminal is labelled with the request and the
// transcript id, so an answer for the transcript id the session linked reaches its tab.
//
// Kept free of Node imports, like the shared logic: `run(command, args)` answers
// { status, stdout, stderr }, `records` holds the record, `newId()` makes a transcript id and
// `sleep(ms)` waits and `launch({ cwd })` answers the entry-session profile and the account a start
// in that clone launches with (agent-settings.mjs' launchProfile). herdr-call.mjs gives the real
// ones; the tests give recorded ones.
// `marks`: the installed launcher takes --backlog-unattended (launcherMarks), so every start — a
// project manager's entry, a plan the app queued, a red pull request's fixer — is marked
// `orchestrator`, the marker that lets it open its pull request unattended (hooks/pr-policy.mjs).

import { profileArguments } from "./agent-settings.mjs";
import { portSession, sessionHost } from "./session-host-port.mjs";

export const WORKTREE_ROOT = "D:/worktrees/herdr";
export const BRANCH_PREFIX = "herdr/";

// herdr's status word for a Claude terminal, read as the port's state.
const STATE_OF_STATUS = Object.freeze({ working: "working", blocked: "waiting", idle: "idle", done: "idle" });

// A folder as herdr and git may each write it, compared: forward slashes, no trailing one, any case.
export function samePath(a, b) {
    const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    return norm(a) !== "" && norm(a) === norm(b);
}

// The last folder name of a path: the repository's name, for a clone folder.
export function folderName(path) {
    return String(path ?? "").replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() ?? "";
}

// The request id a dispatcher's background line names (dispatcher-logic.mjs' requestBackground).
export function requestOf(background) {
    return String(background ?? "").match(/session request (\S+?)\.?$/)?.[1] ?? null;
}

// The worktree's name: the title as a slug, and the first eight characters of the transcript id,
// so two starts of one title never share a branch.
export function worktreeName(title, transcriptId) {
    const slug = String(title ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40)
        .replace(/-+$/, "");
    const suffix = String(transcriptId).replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase();
    return slug ? `${slug}-${suffix}` : `session-${suffix}`;
}

// Where a start puts its worktree, and on which branch.
export function worktreePlace({ cwd, title, transcriptId, root = WORKTREE_ROOT }) {
    const name = worktreeName(title, transcriptId);
    return { branch: `${BRANCH_PREFIX}${name}`, folder: `${String(root).replace(/\\/g, "/").replace(/\/+$/, "")}/${folderName(cwd)}/${name}` };
}

// Whether a launcher's text declares it takes --backlog-unattended (start-claude.ps1's
// "# accepts: --backlog-unattended" line). An older launcher would hand the option to claude, which
// refuses it, so such a launcher is passed none: the session then meets the pull-request hook's
// question, which fails safe. herdr-call.mjs reads the installed launcher.
export function launcherMarks(text) {
    return /^\s*# accepts: --backlog-unattended\s*$/m.test(String(text ?? ""));
}

// The argv tab.new runs: the launcher, marked `orchestrator` when it takes the marker (`marks`), on
// a conversation named up front, under the entry-session profile the person set (agent-settings.mjs;
// auto when none is) and the chosen account's config folder (`configDir`, null for Default;
// `defaultAccount` when Default was chosen on purpose). herdr wraps it in the default shell and
// appends `task` as one more argument (docs/rehearsal.md).
// With `resume`, the conversation is taken up again (`--resume <id>`), as the launcher's own resume
// command does for a restored terminal, instead of named for a first start.
export function launchArgv({ launcher, transcriptId, shell = "pwsh", profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false, marks = false, resume = false }) {
    const marker = marks ? ["--backlog-unattended", "orchestrator"] : [];
    return [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher, ...marker, resume ? "--resume" : "--session-id", transcriptId, ...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount })];
}

// The tab.new arguments for one start. `focus: false` keeps the person's own tab in front.
export function tabNewArguments({ title, folder, launcher, transcriptId, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks = false }) {
    return { name: String(title ?? ""), folder, argv: launchArgv({ launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks }), task: brief, focus: false };
}

// The tab.new arguments that resume a recorded session in its own worktree: the launcher on
// `--resume <transcript id>`, under the profile and account a start there takes now, and no task —
// the conversation already holds its brief.
export function resumeTabArguments({ title, folder, launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks = false }) {
    return { name: String(title ?? ""), folder, argv: launchArgv({ launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, resume: true }), focus: false };
}

// `hc ls --json` read: the terminals, live and finished. Throws on output that is not herdr's.
export function terminalsOf(stdout) {
    const parsed = JSON.parse(String(stdout ?? ""));
    if (!Array.isArray(parsed?.terminals)) throw new Error("hc ls answered no terminals list.");
    return parsed.terminals;
}

// How long a started tab may stay a shell before Claude's first report; longer, Claude never came
// up or has exited and the shell tab.new wrapped it in is all that is left.
export const START_GRACE_MS = 120_000;

// Whether a recorded session's terminal holds no Claude any more: live, still the shell, no
// status, past the grace.
export function shellOnly(row, record, now) {
    if (row?.state !== "live" || row.agent === "claude-code") return false;
    if (row.status !== undefined && row.status !== null) return false;
    return Number.isFinite(record?.startedAt) && now - record.startedAt > START_GRACE_MS;
}

// One hc ls row's state in the port's words. A finished terminal is idle: nothing runs in it.
export function stateOf(row, { ended = false } = {}) {
    if (row?.state !== "live" || ended) return "idle";
    if (row.status === undefined || row.status === null) return "working";
    return STATE_OF_STATUS[String(row.status).toLowerCase()] ?? "idle";
}

// What `hc send` answered, as the port's delivery answer.
export function sendOutcome({ status, stdout, stderr }) {
    if (status === 0) return { delivered: true };
    const text = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
    let reason = text || `hc send exited ${status}.`;
    try {
        const error = JSON.parse(String(stdout ?? "").trim() || String(stderr ?? "").trim())?.error;
        if (error?.message) reason = error.hint ? `${error.message} (${error.hint})` : error.message;
    } catch {
        // Not JSON: the text itself is the reason.
    }
    return { delivered: false, reason };
}

// A record store held in memory, for tests; herdr-call.mjs keeps one in a file.
export function memoryRecords(initial = []) {
    const held = initial.map((r) => ({ ...r }));
    return {
        all: () => held.map((r) => ({ ...r })),
        put(record) {
            const at = held.findIndex((r) => r.transcriptId === record.transcriptId);
            if (at >= 0) held[at] = { ...held[at], ...record };
            else held.push({ ...record });
        },
    };
}

// The port over herdr.
export function herdrHost({ run, records, newId, launcher, root = WORKTREE_ROOT, shell = "pwsh", launch = async () => ({ profile: null, pluginCacheFile: null }), sleep = async () => {}, now = () => Date.now(), findTries = 10, findDelayMs = 500, marks = false }) {
    const call = async (command, args) => {
        const answer = await run(command, args);
        return { status: answer?.status ?? 1, stdout: String(answer?.stdout ?? ""), stderr: String(answer?.stderr ?? "") };
    };
    const failed = (what, answer) => new Error(`${what} failed: ${(answer.stderr || answer.stdout || `exit ${answer.status}`).trim()}`);

    const terminals = async () => {
        const answer = await call("hc", ["ls", "--json", "--all"]);
        if (answer.status !== 0) throw failed("hc ls", answer);
        return terminalsOf(answer.stdout);
    };

    // The record a port id names: a transcript id this adapter started, or none.
    const recordOf = (id) => records.all().find((r) => r.transcriptId === id) ?? null;

    // The hc ls row a record's terminal is: the terminal recorded while hc still lists it, else the
    // one live terminal in its worktree — a tab.new terminal starts there, and no other start shares
    // it; two there (the person opened another) match none. Records the match.
    const rowOf = (record, rows) => {
        const kept = record.terminal ? rows.find((r) => r.address === record.terminal) : null;
        if (kept) return kept;
        // A terminal the session was resumed away from — the shell its Claude ended in — is not it.
        const there = rows.filter((r) => r.state === "live" && samePath(r.cwd, record.folder) && r.address !== record.previousTerminal);
        if (there.length !== 1) return null;
        records.put({ transcriptId: record.transcriptId, terminal: there[0].address });
        return there[0];
    };

    // The row behind a port id, and its record: a recorded session's terminal, or a terminal address itself.
    const resolve = async (id) => {
        const rows = await terminals();
        const record = recordOf(id);
        return { record, row: record ? rowOf(record, rows) : rows.find((r) => r.address === id) ?? null };
    };

    return sessionHost({
        async start({ cwd, brief, title, background }) {
            const transcriptId = String(newId());
            const { branch, folder } = worktreePlace({ cwd, title, transcriptId, root });
            // From the default branch as the remote has it, not whatever the clone has checked out.
            await call("git", ["-C", cwd, "fetch", "--quiet", "origin"]);
            const remote = await call("git", ["-C", cwd, "rev-parse", "--verify", "--quiet", "origin/HEAD"]);
            const base = remote.status === 0 ? "origin/HEAD" : "HEAD";
            const added = await call("git", ["-C", cwd, "worktree", "add", "--no-track", "-b", branch, folder, base]);
            if (added.status !== 0) throw failed("git worktree add", added);
            // The person's entry-session profile and the clone's account, read now and only for a
            // start (agent-settings.mjs).
            const { profile, pluginCacheFile, configDir = null, defaultAccount = false, account = null, reason = null, accounts = 0 } = await launch({ cwd });
            const tab = await call("herdr-app", ["do", "tab.new", JSON.stringify(tabNewArguments({ title, folder, launcher, transcriptId, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks }))]);
            if (tab.status !== 0) {
                // Nothing runs in the worktree: take it and its branch back, so a retry starts clean.
                await call("git", ["-C", cwd, "worktree", "remove", "--force", folder]);
                await call("git", ["-C", cwd, "branch", "-D", branch]);
                throw failed("herdr-app do tab.new", tab);
            }
            // With no account configured the record and the tick report say nothing of accounts.
            const chosen = account && accounts > 0 ? { account: account.name, accountReason: reason } : {};
            // The account's config folder, where its transcript is kept, when it is not Default's.
            const kept = configDir ? { configDir } : {};
            records.put({ transcriptId, requestId: requestOf(background), title: String(title ?? ""), cwd, folder, branch, terminal: null, startedAt: now(), ...chosen, ...kept });
            return { transcriptId };
        },
        // Beyond the port: resumes a recorded session whose Claude ended — a usage limit it stopped
        // on reset — through the launcher's resume command, in a new tab on its own worktree.
        async relaunch(id) {
            const record = recordOf(id);
            if (!record?.folder) throw new Error(`No recorded worktree for session ${id}.`);
            const { profile, pluginCacheFile, configDir = null, defaultAccount = false } = await launch({ cwd: record.cwd });
            const tab = await call("herdr-app", ["do", "tab.new", JSON.stringify(resumeTabArguments({ title: record.title, folder: record.folder, launcher, transcriptId: record.transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks }))]);
            if (tab.status !== 0) throw failed("herdr-app do tab.new", tab);
            // The new terminal is found again in its worktree, as at a start.
            records.put({ transcriptId: record.transcriptId, terminal: null, previousTerminal: record.terminal ?? null, startedAt: now() });
            return { transcriptId: record.transcriptId };
        },
        async sessionId(handle) {
            const record = recordOf(handle?.transcriptId);
            if (!record) throw new Error("No session was started for that handle.");
            // The id is known before herdr shows the terminal; finding the terminal only labels it.
            for (let attempt = 0; attempt < findTries && !record.terminal; attempt += 1) {
                const row = rowOf(record, await terminals());
                if (row) {
                    record.terminal = row.address;
                    const labels = [`claude.session=${record.transcriptId}`];
                    if (record.requestId) labels.push(`backlog.request=${record.requestId}`);
                    await call("hc", ["label", row.address, ...labels]);
                    break;
                }
                await sleep(findDelayMs);
            }
            return record.transcriptId;
        },
        async list() {
            const rows = await terminals();
            const recorded = records.all();
            const listed = [];
            const claimed = new Set();
            // A session whose terminal is gone, finished or back to a bare shell stays listed, archived,
            // so the mend still counts the fixers it gave up on.
            for (const record of recorded) {
                const row = rowOf(record, rows);
                if (row) claimed.add(row.address);
                const archived = !row || row.state !== "live" || shellOnly(row, record, now());
                listed.push({ ...portSession({ id: record.transcriptId, name: record.title }), archived, terminal: row?.address ?? record.terminal ?? null, requestId: record.requestId ?? null });
            }
            // A Claude terminal the person started is the host's too: it counts, by its address.
            for (const row of rows.filter((r) => r.agent === "claude-code" && !claimed.has(r.address))) {
                listed.push({ ...portSession({ id: row.address, name: row.where ?? "" }), archived: row.state !== "live", terminal: row.address, requestId: null });
            }
            return listed;
        },
        async state(id) {
            const { record, row } = await resolve(id);
            if (!row) throw new Error(`No session ${id}.`);
            return stateOf(row, { ended: shellOnly(row, record, now()) });
        },
        async deliver(id, message) {
            const { row } = await resolve(id);
            if (!row || row.state !== "live") return { delivered: false, reason: `No live terminal runs session ${id}.` };
            return sendOutcome(await call("hc", ["send", "--json", row.address, message]));
        },
    });
}

// Which port id a delivery goes to (dispatcher-logic.mjs' `target`): the transcript id the
// waiting session linked, when this adapter started it; else the terminal labelled with it, from
// `labelled` — transcript id → address, read beforehand with `hc ls --label claude.session=<id>`;
// else none, which skips it. Synchronous, as deliverAnswers calls it.
export function deliveryTarget(delivery, { records, labelled = new Map() }) {
    const id = delivery?.desktopSessionId ?? delivery?.sessionId ?? null;
    if (!id) return null;
    if (records.all().some((r) => r.transcriptId === id)) return id;
    return labelled.get(id) ?? null;
}
