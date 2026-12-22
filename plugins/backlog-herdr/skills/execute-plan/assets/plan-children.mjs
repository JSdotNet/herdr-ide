// How herdr's execute-plan starts and finds the entry sessions of a plan: each one a child of the
// plan session's own terminal, started with `hc run --bg` from that tab, in its own worktree,
// running Claude through the start-claude.ps1 launcher. As a child it ends when the plan session
// ends (no --outlive-parent), herdr types a note into the plan session when it blocks, fails or
// exits, and `hc wait --children any` returns its news. Measured in herdr-ide's docs/rehearsal.md against
// hc 0.1.23: a child of `hc run` carries only `where`, so the plan session's own `herdr.space` is
// copied onto it, with a `herdr.tab` of its own, so the herdr app shows it as a tab of its own
// under the plan.
//
// Kept free of Node imports, like the orchestrator's adapter: `run(command, args)` answers
// { status, stdout, stderr }, `newId()` makes a transcript id, `newTab()` a herdr tab id and
// `launch({ cwd })` answers the entry-session profile and the account a start in that clone
// launches with (agent-settings.mjs).
// children-call.mjs gives the real ones; tests/plan-children.test.mjs gives recorded ones. `marks`:
// the installed launcher takes --backlog-unattended (launcherMarks), so each child is started marked
// `plan`, the marker that lets it open its pull request unattended (herdr-ide's hooks/pr-policy.mjs).
// `labelWorktree`: it takes --backlog-worktree (herdr-host.mjs' launcherTakesWorktree), so the
// child's Docker resources carry its worktree's label and the project manager's Release can take
// them. `childRecords.put` keeps each child started, for that Release (local ADR 0080 §2).

import { profileArguments } from "./agent-settings.mjs";
import { planParentsOf, writeMergeBase } from "../../orchestrator/assets/herdr-host.mjs";
import { MANAGER_FRESH_MINUTES, managersCheckedIn } from "../../orchestrator/assets/orchestrator-logic.mjs";

export { MANAGER_FRESH_MINUTES };

export const WORKTREE_ROOT = "D:/worktrees/herdr";

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const slugOf = (text, max) =>
    String(text ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, max)
        .replace(/-+$/, "");

// The child's terminal name, unique among live terminals and at most 32 of a-z 0-9 - _ . : the
// entry's title as a slug, then the first eight characters of its id.
export function childName(title, entryId) {
    const suffix = String(entryId ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase();
    const slug = slugOf(title, 23);
    return slug ? `${slug}-${suffix}` : `entry-${suffix}`;
}

// A child's tab rename: tried this many times this far apart while herdr-app has no such tab yet,
// each try bounded so a stuck herdr-app never stalls a start.
export const RENAME_TRIES = 5;
export const RENAME_GAP_MS = 1_000;
export const RENAME_TIMEOUT_MS = 10_000;

// The name a child's tab gets: the entry's `<n> - <Title>`, cut to 60 characters as handoff.md's
// **Names** cuts it, so the sidebar shows the plan's numbering, not herdr's tab counter; null with
// no title.
export function tabNameOf(title) {
    const name = String(title ?? "").trim().slice(0, 60).trim();
    return name || null;
}

// The worktree an entry branch gets: one folder per branch under <root>/<repo>, its slashes dashes.
export function worktreeFolder({ root = WORKTREE_ROOT, repo, branch }) {
    const base = String(root).replace(/\\/g, "/").replace(/\/+$/, "");
    return `${base}/${repo}/${String(branch).replace(/[\\/]+/g, "-")}`;
}

// The folder `git worktree list --porcelain` shows checked out on a branch, or null.
export function worktreeOf(porcelain, branch) {
    let folder = null;
    for (const line of String(porcelain ?? "").split(/\r?\n/)) {
        if (line.startsWith("worktree ")) folder = line.slice("worktree ".length).trim();
        else if (line.trim() === `branch refs/heads/${branch}`) return folder?.replace(/\\/g, "/") ?? null;
    }
    return null;
}

// The labels `hc get <t> --json` answers: an object of key → value.
export function labelsOf(stdout) {
    const parsed = JSON.parse(String(stdout ?? ""));
    const labels = parsed?.labels ?? parsed?.terminal?.labels ?? {};
    return typeof labels === "object" && labels !== null ? labels : {};
}

// The entry a child works on, read off its worktree folder: entry branches end in the entry's id.
export function entryOfFolder(cwd) {
    const name = String(cwd ?? "").replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() ?? "";
    return name.match(GUID)?.[0].toLowerCase() ?? null;
}

// Whether a launcher's text declares it takes --backlog-unattended (start-claude.ps1's
// "# accepts: --backlog-unattended" line). An older launcher would hand the option to claude, which
// refuses it, so such a launcher is passed none: the session then meets the pull-request hook's
// question, which fails safe. children-call.mjs reads the installed launcher.
export function launcherMarks(text) {
    return /^\s*# accepts: --backlog-unattended\s*$/m.test(String(text ?? ""));
}

// Whether a project manager is checked in for `repository`, from the heartbeats its pm-call.mjs
// writes ({ repository, at, heartbeatMinutes } each), by the orchestrator's own liveness rule
// (managersCheckedIn: the pace the heartbeat declares plus 10 minutes of grace):
// { repository, checkedIn, at }, `at` its last tick or null. Decides an
// entry's gates at dispatch: checked in, the entry waits on its gate through `wait_gate`; not, it
// parks and lands its draft as before (item-brief.md **Gates with a project manager**).
export function managerOf(heartbeats, repository, now = Date.now(), freshMinutes = null) {
    const key = String(repository ?? "").trim().toLowerCase();
    const mine = (heartbeats ?? []).filter((beat) => key && String(beat?.repository ?? "").trim().toLowerCase() === key);
    const times = mine.map((beat) => Date.parse(beat?.at ?? "")).filter(Number.isFinite);
    const at = times.length ? Math.max(...times) : null;
    const checkedIn = Boolean(key) && managersCheckedIn(mine, now, freshMinutes).has(key);
    return { repository: repository ?? null, checkedIn, at: at === null ? null : new Date(at).toISOString() };
}

// The argv the child runs: the launcher, marked `plan` when it takes the marker (`marks`), on a
// conversation named up front, under the entry-session profile the person set (agent-settings.mjs;
// auto when none is) — a child takes the person's default mode otherwise, not its parent's —
// and the chosen account's config folder (`configDir`, null for Default; `defaultAccount` when
// Default was chosen on purpose), with the brief as its prompt. `worktree`, when given, is passed as
// --backlog-worktree, the label its compose, devcontainer and Aspire runs put on what they create.
export function launchArgv({ launcher, transcriptId, brief, shell = "pwsh", profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false, marks = false, worktree = null }) {
    const marker = marks ? ["--backlog-unattended", "plan"] : [];
    const owner = worktree ? ["--backlog-worktree", worktree] : [];
    return [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher, ...marker, ...owner, "--session-id", transcriptId, ...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount }), brief];
}

// The `hc run` arguments for one child. No --outlive-parent: stopping the plan session stops it.
// No --no-notify: its notes reach the plan session. --keep: a lost terminal comes back on the
// launcher's resume command.
export function runArguments({ name, folder, space, tab, entryId, transcriptId, launcher, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks = false, labelWorktree = false }) {
    const labels = [];
    if (space) labels.push("--label", `herdr.space=${space}`, "--label", `herdr.tab=${tab}`);
    labels.push("--label", `backlog.entry=${entryId}`, "--label", `claude.session=${transcriptId}`);
    return ["run", "--bg", "--json", "--keep", "--name", name, "--cwd", folder, ...labels, ...launchArgv({ launcher, transcriptId, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, worktree: labelWorktree ? folder : null })];
}

// The terminal `hc run --bg --json` started, from its answer.
export function startedTerminal(stdout) {
    try {
        const parsed = JSON.parse(String(stdout ?? "").trim());
        return parsed?.address ?? parsed?.terminal?.address ?? parsed?.terminal ?? null;
    } catch {
        return null;
    }
}

// The plan session's children over hc and git, run from the plan session's own terminal (`self`).
// `records()` answers the orchestrator's records, which name the terminals this session was resumed
// away from; a session the person started has none.
export function planChildren({ run, newId, newTab, launcher, self, root = WORKTREE_ROOT, shell = "pwsh", launch = async () => ({ profile: null, pluginCacheFile: null }), marks = false, labelWorktree = false, records = () => [], childRecords = { put() {} }, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    const call = async (command, args, options) => {
        const answer = await run(command, args, options);
        return { status: answer?.status ?? 1, stdout: String(answer?.stdout ?? ""), stderr: String(answer?.stderr ?? "") };
    };
    const failed = (what, answer) => new Error(`${what} failed: ${(answer.stderr || answer.stdout || `exit ${answer.status}`).trim()}`);
    if (!self) throw new Error("Not in a herdr terminal (no HC_TERMINAL_ID): run execute-plan from the plan's herdr tab.");
    // Names tab `id`, trying RENAME_TRIES times RENAME_GAP_MS apart while herdr-app has no such tab
    // yet, each try bounded by RENAME_TIMEOUT_MS; whether it took.
    const renameTab = async (id, name) => {
        for (let attempt = 1; attempt <= RENAME_TRIES; attempt += 1) {
            const answer = await call("herdr-app", ["do", "tab.rename", JSON.stringify({ id, name })], { timeout: RENAME_TIMEOUT_MS });
            if (answer.status === 0) return true;
            if (!/no tab/i.test(`${answer.stdout}${answer.stderr}`) || attempt === RENAME_TRIES) return false;
            await wait(RENAME_GAP_MS);
        }
        return false;
    };

    return {
        // Starts one entry session as a child: its worktree on `branch` — the one already checked
        // out on it, else a new one, cut from `cutFrom` when the branch is new — then `hc run --bg`.
        // A new branch names `cutFrom`, without `origin/`, as its merge base: the plan or parent
        // branch its run targets (local ADR 0080 §3, 0081 §1); an existing one keeps what its first
        // start named. `repository` (owner/name) goes on the child's record, and `clone` — the
        // repository's main checkout — as its `cwd`: the plan session's own worktree may be released
        // before the child is, and the child's Release runs git there (`cwd` when none is named).
        async start({ cwd, clone = null, repo, repository = null, entryId, title, branch, cutFrom, brief }) {
            await call("git", ["-C", cwd, "fetch", "--quiet", "origin"]);
            const listed = await call("git", ["-C", cwd, "worktree", "list", "--porcelain"]);
            if (listed.status !== 0) throw failed("git worktree list", listed);
            let folder = worktreeOf(listed.stdout, branch);
            let added = false;
            if (!folder) {
                folder = worktreeFolder({ root, repo, branch });
                const args = cutFrom ? ["worktree", "add", "--no-track", "-b", branch, folder, cutFrom] : ["worktree", "add", folder, branch];
                const answer = await call("git", ["-C", cwd, ...args]);
                if (answer.status !== 0) throw failed("git worktree add", answer);
                added = true;
            }
            const mergeBase = cutFrom ? await writeMergeBase({ call, folder, branch, base: String(cutFrom).replace(/^origin\//, "") }) : {};
            const got = await call("hc", ["get", self, "--json"]);
            const space = got.status === 0 ? labelsOf(got.stdout)["herdr.space"] ?? null : null;
            const transcriptId = String(newId());
            const name = childName(title, entryId);
            // The person's entry-session profile and the clone's account, read now and only for a
            // start (agent-settings.mjs).
            const { profile, pluginCacheFile, configDir = null, defaultAccount = false, account = null, reason = null, accounts = 0 } = await launch({ cwd });
            const tab = newTab();
            const ran = await call("hc", runArguments({ name, folder, space, tab, entryId, transcriptId, launcher, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, labelWorktree }));
            if (ran.status !== 0) {
                // Nothing runs in a worktree made for it: take it and its branch back, so a retry starts clean.
                if (added) {
                    await call("git", ["-C", cwd, "worktree", "remove", "--force", folder]);
                    if (cutFrom) await call("git", ["-C", cwd, "branch", "-D", branch]);
                }
                throw failed("hc run", ran);
            }
            const terminal = startedTerminal(ran.stdout);
            // A record that cannot be kept never fails a child already running; it is said instead.
            let unkept = {};
            try {
                await childRecords.put({ transcriptId, kind: "plan-child", repository, cwd: clone ?? cwd, folder, branch, title: String(title ?? ""), entryId, terminal, parent: self, configDir, startedAt: now() });
            } catch (failure) {
                unkept = { recordUnkept: failure?.message ?? String(failure) };
            }
            // herdr calls a new tab by its number; name it by the entry. herdr-app learns of the tab
            // from hc's event stream, so it may not exist yet: an unknown id is refused ("no tab"),
            // never another tab renamed, and is tried again. A failed rename leaves the number and
            // never fails the start.
            const tabName = space !== null ? tabNameOf(title) : null;
            const tabNamed = tabName ? { tabNamed: await renameTab(tab, tabName) } : {};
            // With no account configured the answer says nothing of accounts.
            const chosen = account && accounts > 0 ? { account: account.name, accountReason: reason } : {};
            return { entryId, terminal, name, transcriptId, folder, branch, tab: space !== null, ...tabNamed, ...chosen, ...mergeBase, ...unkept };
        },
        // This plan session's children, live and finished: the `hc ls` rows whose parent is this
        // terminal, or one it was resumed away from (hc ls takes no parent filter), each with the
        // entry its `backlog.entry` label names — `hc ls` rows carry no labels, `hc get` does —
        // else the one its worktree names, and the terminal it was started under (`parent`).
        async children() {
            const answer = await call("hc", ["ls", "--json", "--all"]);
            if (answer.status !== 0) throw failed("hc ls", answer);
            const rows = JSON.parse(answer.stdout)?.terminals;
            if (!Array.isArray(rows)) throw new Error("hc ls answered no terminals list.");
            const parents = planParentsOf(records(), rows);
            const plan = parents.get(self);
            const listed = [];
            for (const row of rows.filter((r) => r.parent && (r.parent === self || (plan && parents.get(String(r.parent)) === plan)))) {
                const got = await call("hc", ["get", row.address, "--json"]);
                const label = got.status === 0 ? labelsOf(got.stdout)["backlog.entry"] ?? null : null;
                listed.push({ terminal: row.address, parent: row.parent, entryId: label ?? entryOfFolder(row.cwd), state: row.state, status: row.status ?? null, turn: row.turn ?? null, cwd: row.cwd });
            }
            return listed;
        },
    };
}
