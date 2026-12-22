// The herdr adapter of the session-host port (session-host-port.mjs, local ADR 0094 §4): each of
// the five operations as the herdr command that does it, measured in herdr-ide's docs/rehearsal.md against
// herdr-app 0.1.18 and hc 0.1.23.
//
//   Start       `git worktree add -b herdr/<name> <root>/<repo>/<name> origin/HEAD` in the clone
//               folder (HEAD where it has no origin/HEAD), `git config branch.<branch>.gh-merge-base
//               <default branch>` in it (writeMergeBase), then
//               `herdr-app do tab.new` with that folder, argv running Claude through the
//               start-claude.ps1 launcher, under `pwsh -NoExit`, with --backlog-unattended
//               orchestrator (when the launcher takes it), --session-id <a new id> and the
//               entry-session profile's --permission-mode (auto unless the person chose
//               acceptEdits or dontAsk) and --settings, the account's --config-dir when it is not
//               Default, and the brief as `task` — a plan's brief naming herdr's execute-plan
//               (herdrBrief)
//   Report id   that new id: Claude's transcript id, the one the session's link_session carries
//   List        `hc ls --json --all`
//   Read state  the terminal's `status` there: working → working, blocked → waiting, idle or
//               done → idle; a live terminal that has not reported yet is working (hc's own rule)
//   Deliver     `hc send <terminal> <message>`, which waits for a person's unfinished draft and
//               refuses a blocked program; a dialog's answer to a terminal blocked on a question
//               (`hc get`'s status kind) is preceded by `hc interrupt`, Esc, which ends the dialog
//               as the person's own Esc does — Claude records the question as declined — so the
//               send lands as the next turn (local ADR 0094 §9)
//   Clean Up    the project manager's Release (pm-call.mjs release, local ADR 0094 §16 item 9):
//               once the session's tab ended (its terminal gone, finished or back to a bare shell)
//               and its worktree holds no uncommitted change (`git status --porcelain`): the
//               Docker resources labelled backlog.worktree=<worktree> — `docker compose -p <project>
//               down -v` for a compose project all of whose containers carry the label, then
//               `docker rm -f -v`, `docker volume rm` and `docker network rm` for what is left
//               with it, and the Aspire networks those containers used, by name, once no container
//               uses them; never `docker system prune` — then `git worktree remove <worktree>`
//               (never forced) and `herdr-app do tab.close` on the terminal's `herdr.tab`
//               (`terminal.kill` where it has none); the record keeps `cleanedAt`. It names, and
//               leaves, each unlabelled container whose compose folder or devcontainer folder lies
//               inside the worktree. The project manager runs it (pm-call.mjs release, local ADR
//               0094 §16 item 9) over records whose writes go to its own state, never the orchestrator's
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
// `orchestrator`, the marker that lets it open its pull request unattended (herdr-ide's hooks/pr-policy.mjs).

import { profileArguments } from "./agent-settings.mjs";
import { portSession, sessionHost, WORKTREE_LABEL } from "./session-host-port.mjs";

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

// Whether a launcher's text declares it takes --backlog-worktree (start-claude.ps1's
// "# accepts: --backlog-worktree" line), which sets BACKLOG_WORKTREE for claude. An older launcher
// is passed none, as with the marker: its session's resources then carry no label, and the project
// manager's Release leaves them.
export function launcherTakesWorktree(text) {
    return /^\s*# accepts: --backlog-worktree\s*$/m.test(String(text ?? ""));
}

// The argv tab.new runs: the launcher, marked `orchestrator` when it takes the marker (`marks`), on
// a conversation named up front, under the entry-session profile the person set (agent-settings.mjs;
// auto when none is) and the chosen account's config folder (`configDir`, null for Default;
// `defaultAccount` when Default was chosen on purpose). herdr wraps it in the default shell and
// appends `task` as one more argument (herdr-ide's docs/rehearsal.md).
// -NoExit, before -File (after it every argument is the script's): once Claude ends, the launcher's
// own shell stays, holding the BACKLOG_UNATTENDED and CLAUDE_CONFIG_DIR it set, so a bare
// `claude --resume <id>` the person types in that tab stays marked and on the same account. herdr's
// own wrapper shell is not ours to set anything in. The launcher keeps -NoExit in its resume command.
// `worktree`, when given, is the worktree's folder, passed as --backlog-worktree so the session's
// compose, devcontainer and Aspire runs label what they create with it. With `resume`, the
// conversation is taken up again (`--resume <id>`), as the launcher's own resume command does for a
// restored terminal, instead of named for a first start.
export function launchArgv({ launcher, transcriptId, shell = "pwsh", profile = null, pluginCacheFile = null, configDir = null, defaultAccount = false, marks = false, worktree = null, resume = false }) {
    const marker = marks ? ["--backlog-unattended", "orchestrator"] : [];
    const owner = worktree ? ["--backlog-worktree", worktree] : [];
    return [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-NoExit", "-File", launcher, ...marker, ...owner, resume ? "--resume" : "--session-id", transcriptId, ...profileArguments(profile, { pluginCacheFile, configDir, defaultAccount })];
}

// The app's plan brief, exactly as SessionRequests writes it: Desktop's execute-plan, a plan tag
// (IsPlanTag: a letter, then letters, digits, '_' or '-') and the landing.
const DESKTOP_PLAN_BRIEF = /^\/backlog-(?:desktop|tools):execute-plan (\+[A-Za-z][\p{L}\p{Nd}_-]*) (branch|stacked)$/u;

// The prompt a herdr tab runs for a brief. The app names Desktop's execute-plan, which cannot start
// herdr tabs; a herdr plan tab runs herdr's own (local ADR 0094 §4: each host's adapter runs the
// fixed brief with its own commands). Only the skill's qualifier changes, and only for a brief of
// exactly that shape; every other brief — an entry, a ship, a fixer — passes unchanged.
export function herdrBrief(brief) {
    const plan = typeof brief === "string" ? DESKTOP_PLAN_BRIEF.exec(brief) : null;
    return plan ? `/backlog-herdr:execute-plan ${plan[1]} ${plan[2]}` : brief;
}

// The tab.new arguments for one start. `focus: false` keeps the person's own tab in front.
export function tabNewArguments({ title, folder, launcher, transcriptId, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks = false, labelWorktree = false }) {
    return { name: String(title ?? ""), folder, argv: launchArgv({ launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, worktree: labelWorktree ? folder : null }), task: herdrBrief(brief), focus: false };
}

// The tab.new arguments that resume a recorded session in its own worktree: the launcher on
// `--resume <transcript id>`, under the profile and account a start there takes now, and no task —
// the conversation already holds its brief. With `labelWorktree`, the resumed session keeps the
// worktree its Docker resources are labelled with.
export function resumeTabArguments({ title, folder, launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks = false, labelWorktree = false }) {
    return { name: String(title ?? ""), folder, argv: launchArgv({ launcher, transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, worktree: labelWorktree ? folder : null, resume: true }), focus: false };
}

// `hc ls --json` read: the terminals, live and finished. Throws on output that is not herdr's.
export function terminalsOf(stdout) {
    const parsed = JSON.parse(String(stdout ?? ""));
    if (!Array.isArray(parsed?.terminals)) throw new Error("hc ls answered no terminals list.");
    return parsed.terminals;
}

// ── A session's terminals, across its resumes ───────────────────────────────────────────────
//
// A resume opens a new terminal in the same worktree and leaves the old one open, a shell. The
// record keeps every terminal left (formerTerminals): herdr counts its addresses up and saves the
// counter with its terminals (terminals.json, next_id), so a kept one names no later terminal
// unless that state is deleted.

// The live terminals in a record's worktree its session may run in: none it was resumed away from,
// unless Claude runs there again — the person resumed it by hand in the shell it left.
export function liveTerminalsOf(record, rows) {
    const left = new Set([record?.previousTerminal, ...(record?.formerTerminals ?? [])].filter(Boolean));
    return (rows ?? []).filter((r) => r.state === "live" && samePath(r.cwd, record?.folder) && (!left.has(r.address) || r.agent === "claude-code"));
}

const isClaude = (row) => row.state === "live" && row.agent === "claude-code";

// The hc ls row a record's terminal is: the terminal recorded while hc still lists it, unless it
// holds no Claude and the one Claude in its worktree runs in another — the person resumed it there
// by hand. Else the one live terminal in its worktree — a tab.new terminal starts there, and no
// other start shares it; two there (the person opened another) match none.
export function terminalRowOf(record, rows) {
    const there = liveTerminalsOf(record, rows);
    const kept = record?.terminal ? (rows ?? []).find((r) => r.address === record.terminal) : null;
    if (kept) {
        const claudes = isClaude(kept) ? [] : there.filter(isClaude);
        return claudes.length === 1 ? claudes[0] : kept;
    }
    return there.length === 1 ? there[0] : null;
}

// The terminal a recorded session's state is read from, whether it can be recorded or not: its own
// (terminalRowOf) while that runs. Else, where several live ones in its worktree may be it, one
// running Claude comes before a bare shell, so a running session is still counted, and never
// relaunched beside itself nor cleaned up under itself.
export function runningRowOf(record, rows, now = Date.now()) {
    const there = liveTerminalsOf(record, rows);
    const own = terminalRowOf(record, rows);
    if (own && own.state === "live" && !shellOnly(own, record, now)) return own;
    return there.find(isClaude) ?? own ?? there.find((r) => !shellOnly(r, record, now)) ?? there[0] ?? null;
}

// The plan record each terminal address is a parent for: the plan's own terminal, and every one it
// was resumed away from, since a child keeps the parent it was started under. Between a resume and
// the orchestrator recording the new terminal, the live terminals in the plan's worktree stand in.
export function planParentsOf(records = [], rows = []) {
    const parents = new Map();
    for (const r of records.filter((x) => x?.kind === "plan")) {
        const found = r.terminal ? [] : liveTerminalsOf(r, rows).map((row) => row.address);
        for (const address of [r.terminal, r.previousTerminal, ...(r.formerTerminals ?? []), ...found].filter(Boolean)) parents.set(String(address), r);
    }
    return parents;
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

// What a blocked terminal is blocked on, from `hc get --json`: question, permission or auth; null
// when it does not say or the output is not herdr's.
export function blockKind(stdout) {
    try {
        const status = JSON.parse(String(stdout ?? ""))?.status;
        return status && typeof status === "object" && status.state === "blocked" ? (status.kind ?? null) : null;
    } catch {
        return null;
    }
}

// What `hc send` (or the `hc interrupt` before it) answered, as the port's delivery answer.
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

// ── Clean Up ────────────────────────────────────────────────────────────────────────────────

// The label values a worktree's resources may carry: the folder as recorded (forward slashes) and
// as Windows writes it, since BACKLOG_WORKTREE reaches a tool in either spelling.
export function worktreeLabelValues(folder) {
    const forward = String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
    if (!forward) return [];
    return [...new Set([forward, forward.replace(/\//g, "\\")])];
}

const lines = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// What the unlabelled-container read asks docker for, one tab-separated row per container.
const UNLABELLED_FORMAT = `{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project.working_dir"}}\t{{.Label "devcontainer.local_folder"}}\t{{.Label "${WORKTREE_LABEL}"}}`;

// The containers `rows` (UNLABELLED_FORMAT's) names that carry no backlog.worktree label yet whose
// compose project's working folder or devcontainer folder lies inside `folder`: what a release
// cannot take as the worktree's, and says. { id, name, via: "compose" | "devcontainer", path }.
export function unlabelledInside(rows, folder) {
    const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
    const root = norm(folder).toLowerCase();
    if (!root) return [];
    const inside = (p) => norm(p) !== "" && (norm(p).toLowerCase() === root || norm(p).toLowerCase().startsWith(`${root}/`));
    const found = [];
    for (const row of rows ?? []) {
        const [id = "", name = "", workingDir = "", localFolder = "", label = ""] = String(row).split("\t").map((c) => c.trim());
        if (!id || label) continue;
        if (inside(workingDir)) found.push({ id, name, via: "compose", path: norm(workingDir) });
        else if (inside(localFolder)) found.push({ id, name, via: "devcontainer", path: norm(localFolder) });
    }
    return found;
}

// Removes the Docker resources one worktree owns — those labelled backlog.worktree=<folder> — and
// nothing else. A compose project goes with `docker compose -p <project> down -v` only when every
// container in it carries the label; whatever still carries it after that goes one by one. Never
// `docker system prune`. A container's anonymous volumes go with it (`docker rm -v`); the Aspire
// networks its containers used, which carry no label, go by name once no container uses them.
// `call(command, args)` answers { status, stdout, stderr }. Answers what it removed, the unlabelled
// containers inside the worktree it left (unlabelledInside) — `unlabelledUnread`, docker's reason,
// when that read failed — `available: false` when docker cannot
// be asked — `installed: false` when there is no docker at all, else its engine is not running —
// and `failed` with each command that did not succeed.
export async function removeWorktreeDocker({ call, folder }) {
    const removed = { projects: 0, containers: 0, volumes: 0, networks: 0 };
    const failed = [];
    const values = worktreeLabelValues(folder);
    // One filter call per spelling: docker ANDs repeated label filters.
    const labelled = async (args) => {
        const ids = new Set();
        for (const v of values) {
            const answer = await call("docker", [...args, "--filter", `label=${WORKTREE_LABEL}=${v}`]);
            if (answer.status !== 0) return { ok: false, answer, ids: [] };
            for (const line of lines(answer.stdout)) ids.add(line);
        }
        return { ok: true, ids: [...ids] };
    };
    const first = await labelled(["ps", "-a", "--no-trunc", "--format", "{{.ID}}\t{{.Label \"com.docker.compose.project\"}}"]);
    // 127: no docker on this machine, so nothing it could own. Any other failure: its engine is down.
    if (!first.ok) return { available: false, installed: first.answer.status !== 127, reason: (first.answer.stderr || first.answer.stdout || `docker exited ${first.answer.status}`).trim(), removed, failed };
    const containers = first.ids.map((line) => {
        const [id, project = ""] = line.split("\t");
        return { id: id.trim(), project: project.trim() };
    });
    const owned = new Set(containers.map((c) => c.id));
    // Read before anything goes: the unlabelled containers inside it, and the Aspire networks its own used.
    const everyContainer = await call("docker", ["ps", "-a", "--no-trunc", "--format", UNLABELLED_FORMAT]);
    const unlabelled = everyContainer.status === 0 ? unlabelledInside(String(everyContainer.stdout).split(/\r?\n/).filter((l) => l.trim()), folder) : [];
    // A read that failed is said, so the release line never reads it as no unlabelled container.
    const unlabelledUnread = everyContainer.status === 0 ? null : (everyContainer.stderr || everyContainer.stdout || `docker exited ${everyContainer.status}`).trim();
    const aspireNetworks = new Set();
    if (owned.size) {
        const inspected = await call("docker", ["inspect", "--format", "{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}", ...owned]);
        if (inspected.status === 0) for (const name of String(inspected.stdout).split(/\s+/)) if (/^aspire-/i.test(name)) aspireNetworks.add(name);
    }
    for (const project of [...new Set(containers.map((c) => c.project).filter(Boolean))]) {
        const all = await call("docker", ["ps", "-a", "-q", "--no-trunc", "--filter", `label=com.docker.compose.project=${project}`]);
        if (all.status !== 0 || !lines(all.stdout).every((id) => owned.has(id))) continue;
        const down = await call("docker", ["compose", "-p", project, "down", "-v"]);
        if (down.status === 0) removed.projects += 1;
        else failed.push(`docker compose -p ${project} down -v`);
    }
    // What compose took went with its project; what still carries the label goes by id.
    const rest = await labelled(["ps", "-a", "-q", "--no-trunc"]);
    if (!rest.ok) failed.push("docker ps");
    else {
        removed.containers = containers.length - rest.ids.length;
        if (rest.ids.length) {
            // -v: a container's anonymous volumes are its own and go with it.
            const rm = await call("docker", ["rm", "-f", "-v", ...rest.ids]);
            if (rm.status === 0) removed.containers += rest.ids.length;
            else failed.push("docker rm");
        }
    }
    for (const [kind, key] of [["volume", "volumes"], ["network", "networks"]]) {
        const found = await labelled([kind, "ls", "-q"]);
        if (!found.ok) {
            failed.push(`docker ${kind} ls`);
            continue;
        }
        if (!found.ids.length) continue;
        const rm = await call("docker", [kind, "rm", ...found.ids]);
        if (rm.status === 0) removed[key] = found.ids.length;
        else failed.push(`docker ${kind} rm`);
    }
    for (const name of aspireNetworks) {
        const using = await call("docker", ["ps", "-a", "-q", "--no-trunc", "--filter", `network=${name}`]);
        if (using.status !== 0 || lines(using.stdout).length) continue;
        const rm = await call("docker", ["network", "rm", name]);
        if (rm.status === 0) removed.networks += 1;
        else failed.push(`docker network rm ${name}`);
    }
    return { available: true, removed, failed, unlabelled, ...(unlabelledUnread ? { unlabelledUnread } : {}) };
}

// ── The target branch and the account a start leaves behind ────────────────────────────────

// Names `base` as `branch`'s merge base in `folder` (`branch.<branch>.gh-merge-base`): the branch
// the Factory reads as the run's target when the branch has no upstream (local ADR 0094 §22), and
// the base `gh pr create` opens the pull request on. Never the tracking upstream, which would make
// `base` the branch's push target. Answers {} once written, else { mergeBaseUnset: why } — the run
// then reads its target as unknown and its gates go to the person; the start goes on.
export async function writeMergeBase({ call, folder, branch, base }) {
    if (!base) return { mergeBaseUnset: "no base branch to name" };
    const written = await call("git", ["-C", folder, "config", `branch.${branch}.gh-merge-base`, base]);
    if (written.status === 0) return {};
    return { mergeBaseUnset: `git config gh-merge-base failed: ${(written.stderr || written.stdout || `exit ${written.status}`).trim()}` };
}

// An orchestrator start's merge base: the default branch as the remote has it (`origin/HEAD`'s
// short name without `origin/`). A clone with no origin/HEAD names none rather than guess.
async function nameMergeBase({ call, cwd, folder, branch, remote }) {
    if (!remote) return { mergeBaseUnset: "the clone has no origin/HEAD, so no default branch" };
    const head = await call("git", ["-C", cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
    const base = head.status === 0 ? head.stdout.trim().replace(/^origin\//, "") : "";
    if (!base || base === "HEAD") return { mergeBaseUnset: `the default branch could not be read: ${(head.stderr || head.stdout || `exit ${head.status}`).trim()}` };
    return writeMergeBase({ call, folder, branch, base });
}

// What a start keeps of the account it launched on, beside `configDir`, so a relaunch resumes
// there: `accountKept` marks a record that holds it, `defaultAccount` that Default was chosen on
// purpose, and the account's own plugin-cache file.
function launchedOn({ defaultAccount = false, pluginCacheFile = null }) {
    return { accountKept: true, ...(defaultAccount ? { defaultAccount: true } : {}), ...(pluginCacheFile ? { pluginCacheFile } : {}) };
}

// The launch a relaunch takes: the profile the person sets now, under the account the record kept.
// The plugin-cache switch is read now too; the file is the kept account's. A record from before the
// account was kept resumes under the clone's current account, as it always did.
function resumedOn(record, current) {
    if (record?.accountKept !== true) return current;
    return { ...current, configDir: record.configDir ?? null, defaultAccount: record.defaultAccount === true, pluginCacheFile: current?.pluginCacheFile ? (record.pluginCacheFile ?? null) : null };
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
export function herdrHost({ run, records, newId, launcher, root = WORKTREE_ROOT, shell = "pwsh", launch = async () => ({ profile: null, pluginCacheFile: null }), sleep = async () => {}, now = () => Date.now(), findTries = 10, findDelayMs = 500, marks = false, labelWorktree = false }) {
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

    // A record's terminal row (terminalRowOf), recorded when it was not yet; the terminal it takes
    // the place of is kept among the left ones, as at a relaunch.
    const rowOf = (record, rows) => {
        const row = terminalRowOf(record, rows);
        if (!row || row.address === record.terminal) return row;
        const left = record.terminal ? { formerTerminals: [...new Set([...(record.formerTerminals ?? []), record.terminal])] } : {};
        records.put({ transcriptId: record.transcriptId, terminal: row.address, ...left });
        return row;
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
            const mergeBase = await nameMergeBase({ call, cwd, folder, branch, remote: remote.status === 0 });
            // The person's entry-session profile and the clone's account, read now and only for a
            // start (agent-settings.mjs).
            const { profile, pluginCacheFile, configDir = null, defaultAccount = false, account = null, reason = null, accounts = 0 } = await launch({ cwd });
            const tab = await call("herdr-app", ["do", "tab.new", JSON.stringify(tabNewArguments({ title, folder, launcher, transcriptId, brief, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, labelWorktree }))]);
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
            records.put({ transcriptId, requestId: requestOf(background), title: String(title ?? ""), cwd, folder, branch, terminal: null, startedAt: now(), ...chosen, ...kept, ...launchedOn({ configDir, defaultAccount, pluginCacheFile }), ...mergeBase });
            return { transcriptId };
        },
        // Beyond the port: resumes a recorded session whose Claude ended — a usage limit it stopped
        // on reset — through the launcher's resume command, in a new tab on its own worktree, under
        // the account it started on (local ADR 0094 §15): its transcript is in that account's folder.
        async relaunch(id) {
            const record = recordOf(id);
            if (!record?.folder) throw new Error(`No recorded worktree for session ${id}.`);
            const { profile, pluginCacheFile, configDir = null, defaultAccount = false } = resumedOn(record, await launch({ cwd: record.cwd }));
            const tab = await call("herdr-app", ["do", "tab.new", JSON.stringify(resumeTabArguments({ title: record.title, folder: record.folder, launcher, transcriptId: record.transcriptId, shell, profile, pluginCacheFile, configDir, defaultAccount, marks, labelWorktree }))]);
            if (tab.status !== 0) throw failed("herdr-app do tab.new", tab);
            // The new terminal is found again in its worktree, as at a start. Every terminal it left
            // is kept: a plan's children still name the one they were started under as their parent.
            const formerTerminals = [...new Set([...(record.formerTerminals ?? []), record.previousTerminal, record.terminal].filter(Boolean))];
            records.put({ transcriptId: record.transcriptId, terminal: null, previousTerminal: record.terminal ?? record.previousTerminal ?? null, formerTerminals, startedAt: now() });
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
                // The pull request it watches until its tab ends: the one its worktree last had checked
                // out at a mend, else an update fixer's own.
                const prNumber = Number.isInteger(record.watchedPullRequest) ? record.watchedPullRequest : record.pullRequest;
                listed.push({ ...portSession({ id: record.transcriptId, name: record.title, prNumber, repository: record.repository }), archived, terminal: row?.address ?? record.terminal ?? null, requestId: record.requestId ?? null });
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
        async deliver(id, message, { dialog = false } = {}) {
            const { row } = await resolve(id);
            if (!row || row.state !== "live") return { delivered: false, reason: `No live terminal runs session ${id}.` };
            // A dialog's answer to a terminal still blocked on that question: Esc ends the dialog, as
            // the person's own would, so the message lands as the next turn (local ADR 0094 §9). Only
            // a question block — Esc on a permission or auth block would refuse what the person is asked.
            if (dialog && row.status === "blocked") {
                const got = await call("hc", ["get", "--json", row.address]);
                if (got.status === 0 && blockKind(got.stdout) === "question") {
                    const stopped = await call("hc", ["interrupt", "--json", row.address]);
                    if (stopped.status !== 0) return sendOutcome(stopped);
                }
            }
            return sendOutcome(await call("hc", ["send", "--json", row.address, message]));
        },
        // Clean Up: only a session started here, only once its tab ended, never a worktree with
        // uncommitted changes. Docker first, while the label's folder is still named in the record;
        // a worktree git refuses to remove stays, with git's reason, and nothing else is touched
        // after it, so the next tick tries again.
        async cleanUp(id) {
            const record = recordOf(id);
            if (!record?.folder) return { outcome: "skipped", reason: "not started by this orchestrator" };
            if (record.cleanedAt) return { outcome: "skipped", reason: "already cleaned up" };
            const rows = await terminals();
            const row = rowOf(record, rows);
            const running = runningRowOf(record, rows, now());
            if (running && running.state === "live" && !shellOnly(running, record, now())) return { outcome: "skipped", reason: "its tab is still running" };
            const listed = await call("git", ["-C", record.cwd, "worktree", "list", "--porcelain"]);
            if (listed.status !== 0) return { outcome: "skipped", reason: `git worktree list failed: ${(listed.stderr || listed.stdout).trim()}` };
            const present = listed.status === 0 && lines(listed.stdout).some((l) => l.startsWith("worktree ") && samePath(l.slice("worktree ".length), record.folder));
            if (present) {
                const status = await call("git", ["-C", record.folder, "status", "--porcelain"]);
                if (status.status !== 0) return { outcome: "skipped", reason: `git status failed: ${(status.stderr || status.stdout).trim()}` };
                if (lines(status.stdout).length) return { outcome: "skipped", reason: "uncommitted changes" };
            }
            const docker = await removeWorktreeDocker({ call, folder: record.folder });
            // An engine that is down may still hold the worktree's resources: keep everything, so
            // the label's folder is not forgotten, and try again next tick.
            if (!docker.available && docker.installed) return { outcome: "skipped", reason: `Docker is not reachable: ${docker.reason}` };
            const failed = [...docker.failed];
            if (present) {
                const removed = await call("git", ["-C", record.cwd, "worktree", "remove", record.folder]);
                if (removed.status !== 0) return { outcome: "partial", reason: `git worktree remove: ${(removed.stderr || removed.stdout).trim()}`, docker };
            } else {
                await call("git", ["-C", record.cwd, "worktree", "prune"]);
            }
            let tab = false;
            if (row) {
                let tabId = row.labels?.["herdr.tab"] ?? null;
                if (!tabId) {
                    const got = await call("hc", ["get", row.address]);
                    try {
                        tabId = got.status === 0 ? JSON.parse(got.stdout)?.labels?.["herdr.tab"] ?? null : null;
                    } catch {
                        tabId = null;
                    }
                }
                const closed = tabId
                    ? await call("herdr-app", ["do", "tab.close", JSON.stringify({ id: tabId, confirmed: true })])
                    : row.state === "live"
                      ? await call("herdr-app", ["do", "terminal.kill", JSON.stringify({ terminal: row.address })])
                      : { status: 0 };
                tab = closed.status === 0;
                if (!tab) failed.push(tabId ? "herdr-app do tab.close" : "herdr-app do terminal.kill");
            }
            const cleaned = failed.length === 0;
            if (cleaned) records.put({ transcriptId: record.transcriptId, cleanedAt: now() });
            return {
                outcome: cleaned ? "cleaned" : "partial",
                ...(failed.length ? { reason: `failed: ${failed.join(", ")}` } : {}),
                removed: { ...docker.removed, worktree: present, tab },
                ...(docker.unlabelled?.length ? { unlabelled: docker.unlabelled } : {}),
                ...(docker.unlabelledUnread ? { unlabelledUnread: docker.unlabelledUnread } : {}),
            };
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
