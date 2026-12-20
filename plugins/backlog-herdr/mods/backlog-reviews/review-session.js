// One Claude session per reviewed pull request: the Walkthrough and Review cards on a pull request's
// page, what starts, follows and ends that session, and which terminals are review sessions. Pure,
// so the tests load it without herdr; main.js runs what it answers and review-session.mjs does the
// file and git work.
//
// - A card's skill starts the session in the repository's registered clone, through the launcher New
//   session uses, under the entry sessions' profile and the repository's account, in a background tab
//   (focus false), its first message the skill with the pull request's URL. It never gets a worktree.
// - The session is read-only and cannot post: Edit, NotebookEdit and every MCP tool are withheld
//   (--disallowedTools), and the launcher's --backlog-review marks it for the plugin's hook
//   (hooks/review-policy.mjs), which holds Write to its one scratch folder under the temp folder
//   and the shell to the plugin's own walkthrough.mjs. The hook's handler blocks a call it fails
//   on (hooks/hooks.json), so those tools stay held when the hook cannot start. An account without
//   the plugin under the id the launcher enables, an installed plugin without that hook or one
//   that lets a call through when the hook fails, or a launcher that does not take the option,
//   starts no session (startRefusal).
// - The other skill goes to the same session (`hc send`); with its terminal gone the recorded
//   conversation is resumed first (--resume), that skill its first message.
// - The terminal is labelled REVIEW_LABEL=<owner/name>#<number> and claude.session=<id>: Shaping,
//   Agents and Projects leave it out (isReviewTerminal), so it is reached only from the page.
// - A terminal started or resumed marked is labelled HELD_LABEL=1 too. A live one without it — a
//   session started before the launcher marked one — is never sent to: it is stopped and its
//   conversation resumed marked (deliveryOf "restart").
// - A card is "not-started", "running" or "done"; running may be waiting on the person.
// - Merged or closed, the pull request's refs and stored folder are removed and its idle session
//   ended; while its clone is not known, or a ref could not be removed, the folder is kept.

export const REVIEW_LABEL = "backlog.review";
export const SESSION_LABEL = "claude.session";
// Set to "1" on a terminal whose claude was started with REVIEW_OPTION, so the review hook holds it.
export const HELD_LABEL = "backlog.review.held";
// The tools a review session starts without: it changes no file in place, and an MCP connector the
// person configured could post. Write stays, held by the hook to the skills' scratch file.
export const WITHHELD_TOOLS = "Edit,NotebookEdit,mcp__*";
// The launcher's option that marks the session for the review hook (BACKLOG_REVIEW=1).
export const REVIEW_OPTION = "--backlog-review";

// The skills a card runs, in card order. `output` is what marks it done (review-session.mjs status).
export const SKILLS = Object.freeze([
  Object.freeze({ id: "walk", title: "Walkthrough", command: "/backlog-herdr:pr-walkthrough", skill: "pr-walkthrough", what: "Claude explains what changed and why, in the best order to read it.", act: "Walk me through it" }),
  Object.freeze({ id: "review", title: "Review", command: "/backlog-herdr:pr-review", skill: "pr-review", what: "Claude looks for problems and drafts remarks. You decide which ones are posted.", act: "Review it" }),
]);

export const NO_CLONE_CARD = "Clone this repository first: Backlog has no clone folder for it, and the session works there.";
export const NO_BACKLOG_CARD = "Backlog could not be asked where this repository is cloned. Open Backlog, then pick the pull request again.";
export const NO_POLICY_CARD = "Install or update the backlog-herdr plugin for this session's account first: it is not installed there as backlog-herdr@jsdotnet-backlog, the installed one has no review hook, or it lets a call through when its hook fails, so the session could not be held read-only.";
export const OLD_LAUNCHER = "Update the Backlog mods first, from the Mods tab: the installed launcher does not take --backlog-review, so the session could not be held read-only.";
export const LOOKING = "Looking up where this repository is cloned…";
export const READING_SESSION = "Reading this pull request's session…";
export const WAITING = "Claude is waiting for your permission or an answer.";
export const STARTING = "Starting a Claude session in the clone…";
// How long a start may take to show its terminal, and Claude to report in it, before it has failed.
export const FIND_MS = 30_000;
export const REPORT_MS = 90_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// `owner/name#412`, the key a session is labelled and looked up under; null for anything else.
export function sessionKey(repository, number) {
  return REPOSITORY.test(String(repository ?? "")) && Number.isInteger(number) && number > 0 ? `${repository}#${number}` : null;
}

// `owner/name#412` read back into { repository, number }, or null.
export function keyParts(key) {
  const m = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/.exec(String(key ?? ""));
  return m ? { repository: m[1], number: Number(m[2]) } : null;
}

const sameKey = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

// The labels a review session's terminal gets.
export const sessionLabels = (key, transcriptId) => [`${REVIEW_LABEL}=${key}`, `${SESSION_LABEL}=${transcriptId}`, `${HELD_LABEL}=1`];

// Whether a review session's terminal was started marked for the review hook.
export const isHeld = (terminal) => labelsOf(terminal)[HELD_LABEL] === "1";

// Whether a terminal is a pull request's review session: Shaping, Agents and Projects leave it out.
export const isReviewTerminal = (terminal) => Boolean(labelsOf(terminal)[REVIEW_LABEL]);

// The live terminal labelled for `key`, else null.
export function sessionTerminal(terminals, key) {
  return (terminals ?? []).find((t) => t?.state === "live" && sameKey(labelsOf(t)[REVIEW_LABEL], key)) ?? null;
}

const argvWords = (argv) => (Array.isArray(argv) ? argv : []).flatMap((a) => String(a).trim().split(/\s+/))
  .map((w) => w.replace(/^['"`]+|['"`]+$/g, "")).filter(Boolean);

// The live, not yet labelled terminal whose launch argv names `transcriptId` after --session-id or
// --resume: the one a start or a resume opened. Else null.
export function startedTerminal(terminals, transcriptId) {
  return (terminals ?? []).find((t) => {
    if (t?.state !== "live" || labelsOf(t)[REVIEW_LABEL]) return false;
    for (const argv of [t.argv, t.foreground?.argv]) {
      const words = argvWords(argv);
      for (let i = 0; i + 1 < words.length; i++) if ((words[i] === "--session-id" || words[i] === "--resume") && words[i + 1] === transcriptId) return true;
    }
    return false;
  }) ?? null;
}

// The pull request's address, built from the repository and the number, never one GitHub gave.
export const pullUrl = (repository, number) => (sessionKey(repository, number) ? `https://github.com/${repository}/pull/${number}` : null);

// The first message a skill's start or send is: the skill and the pull request's URL.
export function skillMessage(id, repository, number) {
  const skill = SKILLS.find((s) => s.id === id);
  const url = pullUrl(repository, number);
  if (!skill || !url) throw new Error(`No skill ${id} for ${repository}#${number}.`);
  return `${skill.command} ${url}`;
}

// The tab a session runs in: `Review webshop #412`.
export function sessionTabName(alias, repository, number) {
  const name = String(alias ?? "").trim() || String(repository ?? "").split("/")[1] || "pull request";
  return `Review ${name} #${number}`;
}

// The account a start or resume runs under: a resume under the one recorded at the start, where the
// conversation is; a start under the repository's (`launch`, agent-settings.js launchProfile).
export function accountOf(record, launch, resume) {
  if (!resume) return { configDir: launch?.configDir ?? null, defaultAccount: Boolean(launch?.defaultAccount) };
  const configDir = recordOf(record).configDir;
  // Recorded under Default while accounts exist: the launcher clears an inherited CLAUDE_CONFIG_DIR.
  return { configDir, defaultAccount: !configDir && (launch?.accounts ?? 0) > 0 };
}

// The tab a start opened: the one not there before (`before`, tab ids) named as asked, so a start
// whose terminal was never found can still be closed.
export function openedTab(tabs, before, name) {
  const was = new Set((before ?? []).map(String));
  return (tabs ?? []).find((t) => t && !was.has(String(t.id)) && t.name === name)?.id ?? null;
}

// Whether the installed launcher takes --backlog-review (the "# accepts: --backlog-review" line of
// start-claude.ps1). An older one would hand the option to claude, which stops on it.
export function launcherHolds(text) {
  return /^\s*# accepts: --backlog-review\s*$/m.test(String(text ?? ""));
}

// Why no session may start or be resumed, or null when one may: `policy` is review-session.mjs
// status's answer on the plugin's hook in the account the session runs under — the recorded one
// for a resume — and `launcherText` the installed launcher as read.
export function startRefusal({ policy, launcherText }) {
  if (policy !== true) return NO_POLICY_CARD;
  return launcherHolds(launcherText) ? null : OLD_LAUNCHER;
}

// The tab.new arguments a card's start (or, with `resume`, a resume of the recorded conversation)
// runs: the launcher in the clone, on a conversation named up front, marked for the review hook,
// under the entry sessions' launch profile (profileArguments of agent-settings.js, handed in as
// `profileArgs`), WITHHELD_TOOLS withheld, in a background tab. Throws without a clone, a launcher
// or a conversation id.
export function startArguments({ clone, launcher, transcriptId, profileArgs = [], message, name, resume = false, shell = "pwsh" }) {
  const folder = slashed(clone);
  if (!folder) throw new Error(NO_CLONE_CARD);
  if (!launcher) throw new Error("No launcher is known to start Claude with.");
  if (!UUID.test(String(transcriptId ?? ""))) throw new Error("A review session needs a conversation id (a UUID).");
  if (profileArgs.includes("--permission-mode") && profileArgs[profileArgs.indexOf("--permission-mode") + 1] === "bypassPermissions") {
    throw new Error("A review session never starts in bypassPermissions.");
  }
  const argv = [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher, resume ? "--resume" : "--session-id", transcriptId,
    REVIEW_OPTION, ...profileArgs, "--disallowedTools", WITHHELD_TOOLS];
  return { name, folder, argv, ...(message ? { task: message } : {}), focus: false };
}

// The record review-session.mjs keeps beside the walkthrough: { transcriptId, configDir, sent:
// { walk, review }, stopped: { walk, review } } — times in ms. Whatever was stored, read safely.
export function recordOf(value) {
  const v = value && typeof value === "object" ? value : {};
  const times = (o) => Object.fromEntries(SKILLS.map((s) => [s.id, Number.isFinite(o?.[s.id]) ? o[s.id] : null]));
  return {
    transcriptId: UUID.test(String(v.transcriptId ?? "")) ? v.transcriptId : null,
    configDir: typeof v.configDir === "string" && v.configDir ? v.configDir : null,
    sent: times(v.sent),
    stopped: times(v.stopped),
  };
}

// A skill's state on its card, first match wins:
//   running      sent again after its output was stored (`outputsAt`, ms), to a live session, not
//                stopped since: a rerun — the walkthrough of an older head, one that could not be read;
//   done         its output is stored (walk: walkthrough.json; review: review.json, also when it found nothing);
//   not-started  never sent, stopped after it was sent, or sent but its session is gone;
//   running      sent to a live session — `waiting` when herdr reports it blocked or Backlog lists
//                its conversation as waiting on the person.
// `session` is { live, status } of the labelled terminal and its agent, or null.
export function skillState(id, { record, outputs = {}, outputsAt = {}, session = null, waiting = false } = {}) {
  const r = recordOf(record);
  const sent = r.sent[id];
  const going = Boolean(sent) && (r.stopped[id] ?? 0) < sent && Boolean(session?.live);
  const asks = going && (session.status === "blocked" || Boolean(waiting));
  if (outputs[id] && !(going && Number.isFinite(outputsAt?.[id]) && sent > outputsAt[id])) return { state: "done", waiting: false };
  if (!going) return { state: "not-started", waiting: false };
  return { state: "running", waiting: asks };
}

// Whether the installed backlog-herdr carries a skill, from review-session.mjs's `skills` answer.
export const hasSkill = (skills, name) => Array.isArray(skills) && skills.includes(name);

// The cards the Overview draws, in SKILLS order; Review only while the installed plugin has its
// skill. Each: { id, title, command, what, state, waiting, text, actions: [{ id, label, primary }],
// disabled, again } — `again`, on a done card, why it cannot be run again now, else null. `clone` is the clone folder, `false` when Backlog could not be asked, null when it has
// none, undefined while it is asked. `ready` is false until the session's record has been read. `busy` is the id of a skill whose start or send is under way, `error` a failed one's reason.
// `policy` is false when the session's account has no plugin with the review hook (NO_POLICY_CARD).
export function cardsOf({ skills = [], clone, ready = true, policy = true, record = null, outputs = {}, outputsAt = {}, session = null, waiting = false, busy = null, error = null } = {}) {
  const shown = SKILLS.filter((s) => s.id === "walk" || hasSkill(skills, s.skill));
  const states = Object.fromEntries(shown.map((s) => [s.id, skillState(s.id, { record, outputs, outputsAt, session, waiting })]));
  const running = shown.find((s) => states[s.id].state === "running");
  return shown.map((s) => {
    const { state, waiting: asks } = states[s.id];
    const card = { id: s.id, title: s.title, command: s.command, what: s.what, state, waiting: asks, text: s.what, actions: [], disabled: null, error: error?.id === s.id ? error.text : null };
    if (busy === s.id) return { ...card, text: STARTING };
    if (state === "running") {
      return { ...card, text: asks ? WAITING : `Claude is running ${s.command} in its session.`,
        actions: [{ id: "show", label: "Show progress", primary: asks }, { id: "stop", label: "Stop", primary: false }] };
    }
    // Done, Open shows the session while it is there; its result stays on the page's own tabs.
    if (state === "done") return { ...card, actions: session?.live ? [{ id: "show", label: "Open", primary: false }] : [], again: startBlocked({ ready, policy, clone, busy, running }) };
    const blocked = startBlocked({ ready, policy, clone, busy, running });
    if (blocked) return { ...card, disabled: blocked };
    return { ...card, actions: [{ id: "start", label: s.act, primary: s.id === "walk" }] };
  });
}

// Why a skill cannot be started (or started again) now, or null when it can: the record not read,
// no plugin with its review hook in the session's account, the clone folder unknown or missing, or another
// start or skill under way.
export function startBlocked({ ready = true, policy = true, clone, busy = null, running = null } = {}) {
  if (!ready) return READING_SESSION;
  if (policy === false) return NO_POLICY_CARD;
  if (clone === undefined) return LOOKING;
  if (clone === null) return NO_CLONE_CARD;
  if (clone === false) return NO_BACKLOG_CARD;
  if (busy || running) return `Waits for ${running ? running.title.toLowerCase() : "the start"} to finish.`;
  return null;
}

// How a card's start reaches Claude: a live held session gets the message (`hc send`); an unlabelled
// live terminal already running the recorded conversation — one herdr restored without its labels —
// whose launch argv carries REVIEW_OPTION is labelled and gets it (`adopt`); a live one of either
// kind that is not held is stopped (`stop`, a herdr command) and its conversation resumed marked,
// a new one started where none is recorded (`restart`); a recorded conversation with no terminal is
// resumed with the message; else a new session starts with it. `terminals` is herdr's list, for
// the restored one.
export function deliveryOf({ record, terminal, terminals = [] }) {
  const r = recordOf(record);
  const restart = (t) => ({ how: "restart", address: t.address, stop: undoStart({ terminal: t, tab: labelsOf(t)["herdr.tab"] ?? null }).steps[0], transcriptId: r.transcriptId });
  if (terminal?.state === "live") return isHeld(terminal) ? { how: "send", address: terminal.address } : restart(terminal);
  const restored = r.transcriptId ? startedTerminal(terminals, r.transcriptId) : null;
  if (restored) {
    const marked = [restored.argv, restored.foreground?.argv].some((argv) => argvWords(argv).includes(REVIEW_OPTION));
    return marked ? { how: "adopt", address: restored.address, transcriptId: r.transcriptId } : restart(restored);
  }
  if (r.transcriptId) return { how: "resume", transcriptId: r.transcriptId };
  return { how: "start" };
}

// What a failed start or resume leaves to undo: its tab closed (terminal killed when no tab is known),
// and its record dropped — a start made it, and a resume that failed names a conversation that cannot
// come back, so the next click starts afresh. Never a session that was running before.
export function undoStart({ terminal = null, tab = null, created = false } = {}) {
  const steps = [];
  if (tab) steps.push({ command: "tab.close", args: { id: tab } });
  else if (terminal?.address) steps.push({ command: "terminal.kill", args: { terminal: terminal.address } });
  return { steps, forget: Boolean(created) };
}

// ---- clean-up

// The stored reviews worth asking GitHub about: each kept folder's key whose pull request the last
// read listed nowhere, in a repository that read did reach (a project it could not read says
// nothing). `stored` is [key], `reviews` the backlog.reviews document.
export function cleanupCandidates(stored, reviews) {
  const projects = Array.isArray(reviews?.projects) ? reviews.projects : [];
  const read = new Map(projects.filter((p) => p && !p.error && REPOSITORY.test(String(p.repository ?? ""))).map((p) => [String(p.repository).toLowerCase(), p]));
  return (stored ?? []).filter((key) => {
    const parts = keyParts(key);
    const project = parts ? read.get(parts.repository.toLowerCase()) : null;
    return Boolean(project) && !(project.rows ?? []).some((r) => r?.number === parts.number);
  });
}

// The review sessions to end now: live terminals labelled for a closed pull request (`closed`, keys)
// whose Claude is idle — not working and not waiting on the person. A busy one is ended on a later
// pass. Each step closes its tab, else kills its terminal.
export function sessionsToEnd(terminals, agents, closed) {
  const keys = new Set((closed ?? []).map((k) => String(k).toLowerCase()));
  const status = new Map((agents ?? []).map((a) => [a?.address, a?.status]));
  return (terminals ?? [])
    .filter((t) => t?.state === "live" && keys.has(String(labelsOf(t)[REVIEW_LABEL] ?? "").toLowerCase()))
    .filter((t) => !["working", "blocked"].includes(status.get(t.address) ?? t.status))
    .map((t) => {
      const tab = labelsOf(t)["herdr.tab"];
      return tab ? { command: "tab.close", args: { id: tab } } : { command: "terminal.kill", args: { terminal: t.address } };
    });
}
