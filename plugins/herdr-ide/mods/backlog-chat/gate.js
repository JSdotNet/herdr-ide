// The Personal Validation gate as a mod offers it to the person, without herdr: which run is a
// session's, whether its gate waits on them, and how Approve answers it. The Delivery and Plan tabs
// (./delivery.js) and the chat's gate bar (backlog-chat) read it alike: the canonical copy lives in
// backlog-delivery, and backlog-chat holds a byte for byte copy (tests/shared-copies.test.mjs).

import { awaitsValidation, gateDismissed, gateHeldUntil, gateQuestion, landsItself, namesSession, pickRun, worktreeKey } from "./run-state.js";
import { placesOf } from "./runs.js";

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`;
// a session the orchestrator or the app started carries `execute-plan +<tag>` in its launch argv.
// A copy of backlog-projects/projects.js planTagOf: a mod imports only its own folder.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Whether a terminal is a repository's project manager. A copy of backlog-projects/projects.js
// isManager.
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";
// Whether it is a repository's scout, likewise.
export const isScout = (t) => labelsOf(t)["backlog.agent"] === "scout";

// What the followed session is: { kind: "manager" }, { kind: "scout" }, { kind: "plan", tag } — its title or argv
// names a plan, or herdr entry sessions hang under it — or { kind: "task" }.
export function sessionKind(terminal, title, entryCount) {
  if (isManager(terminal)) return { kind: "manager" };
  if (isScout(terminal)) return { kind: "scout" };
  const tag = terminal ? planTagOf(terminal, title) : null;
  if (tag || entryCount > 0) return { kind: "plan", tag };
  return { kind: "task" };
}

// A session's own run: the newest open one that names the session, else the newest that
// does. Null when none does, as another session's run in the same checkout is not this one's.
export function ownRun(runs, sessionId) {
  const id = sessionId ? String(sessionId).toLowerCase() : null;
  return pickRun(id ? (runs ?? []).filter((r) => namesSession(r, id)) : [], id);
}

// The pull request a `gh pr list --head <branch> --state all --json number,state,isDraft,baseRefName`
// answer names: the open one first, else the newest. Null for none or an unreadable answer.
export function pullRequestOf(stdout) {
  let list;
  try { list = JSON.parse(String(stdout ?? "").trim() || "[]"); } catch { return null; }
  if (!Array.isArray(list) || list.length === 0) return null;
  const pick = list.find((p) => String(p?.state).toUpperCase() === "OPEN") ?? list[0];
  if (!Number.isFinite(Number(pick?.number))) return null;
  return { number: Number(pick.number), state: String(pick.state ?? "").toUpperCase(), draft: pick.isDraft === true, base: pick.baseRefName ? String(pick.baseRefName) : null };
}

// A worktree's branch and its pull request: { branch, pr } — pr null when gh finds none or fails.
export async function branchAndPullRequest(exec, worktree) {
  const b = await exec("git", ["-C", worktree, "branch", "--show-current"], { timeout: 10_000 }).catch(() => null);
  const branch = b?.code === 0 ? b.stdout.trim() || null : null;
  if (!branch) return { branch: null, pr: null };
  const out = await exec("gh", ["pr", "list", "--head", branch, "--state", "all", "--limit", "5", "--json", "number,state,isDraft,baseRefName"],
    { cwd: worktree, timeout: 15_000 }).catch(() => null);
  return { branch, pr: out?.code === 0 ? pullRequestOf(out.stdout) : null };
}

// Reads the worktree a folder sits in — a session may have moved into a subfolder — and the clone it
// belongs to: folder => { worktree, clone }, clone null outside git. Held per folder: neither moves.
export function placesReader(exec) {
  const held = new Map();
  return (cwd) => {
    if (!held.has(cwd)) {
      held.set(cwd, exec("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { timeout: 10_000 })
        .catch(() => null)
        .then((r) => {
          const got = r?.code === 0 ? placesOf(r.stdout) : { worktree: null, clone: null };
          if (r?.code !== 0) held.delete(cwd);
          return { worktree: worktreeKey(got.worktree || cwd), clone: got.clone ? worktreeKey(got.clone) : null };
        }));
    }
    return held.get(cwd);
  };
}

// The callout under a gate the person may approve, or null when there is nothing to approve: it waits
// on them, or Backlog holds it for the project manager and they may go first.
export function gateCallout(run, pr = null, now = Date.now(), clock = (iso) => new Date(iso).toTimeString().slice(0, 5)) {
  if (!awaitsValidation(run)) return null;
  if (!landsItself(run, pr)) return "Personal Validation waits on you: the draft pull request is ready to check.";
  const until = gateHeldUntil(run);
  if (until && Date.parse(until) <= now) return "The project manager did not decide Personal Validation in time. You can approve it now.";
  return until ? `Backlog holds Personal Validation for the project manager until ${clock(until)}, then asks you. You can approve it now.` : null;
}

// Approve on a Personal Validation callout: the gate is inline, decided in the session's own chat,
// so the button types this reply there (`hc send`), as the person would.
export const APPROVAL = "Approved: open the pull request.";

// The reply typed into a session that waits on Backlog for its gate: that session records it there.
// It names the run, so that it is read as no other gate's.
export const heldApproval = (run) => `I approve Personal Validation of delivery run ${(run.runIds ?? [run.id]).join(" / ")}. Record my approval on its gate and carry on.`;

// How Approve reaches a run's gate. A session at work waits in Backlog's wait_gate: with a question
// open its answer goes to Backlog, { via: "backlog", args } for answer_question; while the gate is
// held for the project manager, or the person dismissed the question, none is open, so the reply is typed mid-turn, which Claude
// reads between two waits. So it is too with a question open while questions do not come from Backlog
// (`asks` false). Any other session is typed the reply at its prompt, as an answer in
// Backlog would not start an idle session's next turn.
export function approvalRoute(status, run, asks = true) {
  if (status === "working") {
    const question = gateQuestion(run);
    if (question && asks) return { via: "backlog", args: { notificationId: question, choiceIds: ["approve"] } };
    if (question || gateHeldUntil(run) || gateDismissed(run)) return { via: "chat", text: heldApproval(run), midTurn: true };
  }
  return { via: "chat", text: APPROVAL, midTurn: false };
}

// Claude's own boxes (a question, a menu) end on one of these footers; typed text would land in the
// box, not the prompt.
const BOX_FOOTER = /\b(Esc to (cancel|exit|close|go back)|Enter to (continue|confirm|select|submit))\b/i;

// Whether one of those boxes is on a terminal's screen: its footer, in the last lines.
export const boxUp = (screen) => BOX_FOOTER.test(String(screen).replace(/\r/g, "").trim().split("\n").slice(-4).join("\n"));

// Whether Approve may type into the session now: null when it may, else { why, box } — box when
// Claude asks in one of its boxes (the gate asked with a question box), which the person answers in
// the session. status: the herdr agent's status; screen: `hc read` of its terminal, null unread;
// midTurn: whether the session may be typed into while it works (approvalRoute).
export function approveBlocker(status, screen, midTurn = false) {
  if (status === undefined || status === null) return { why: "the session is not running in herdr", box: false };
  // Blocked is mid-turn too (a permission prompt), as every other mod reads it.
  if ((status === "working" && !midTurn) || status === "blocked") return { why: "the session is still working", box: false };
  if (screen === null || screen === undefined) return { why: "the session's terminal could not be read", box: false };
  if (boxUp(screen)) return { why: "the session asks in a question box: answer it there", box: true };
  return null;
}

// How long a callout reads "Approval sent" before Approve can be pressed again.
export const APPROVAL_SHOWN_MS = 30_000;

// Approves the gate of the run shown as `shown`, by approvalRoute: answers Backlog's question, or types the approval. Throws why it sent nothing, with
// `box` true when the session asks in a question box. status(): the session's herdr status now; again(run): the run as its files hold it now;
// backlog: ./sources.js BacklogClient, for answer_question while questions come from Backlog; read(): the terminal's screen, null when unreadable; send(text):
// types into the session, throwing when it fails.
export async function approveGate({ shown, status, again, backlog, read, send }) {
  // The run shown may be seconds old and its gate decided since.
  const current = shown ? await again(shown) : null;
  if (!awaitsValidation(current)) throw new Error("the run no longer waits at Personal Validation");
  const asks = await backlog.follows("questions");
  // Nobody knows yet whether Backlog holds the question or the session is typed to.
  if (backlog.unread && approvalRoute(status(), current).via === "backlog") throw new Error("your choice of sources could not be read just now: try again in a few seconds");
  const route = approvalRoute(status(), current, asks);
  if (route.via === "backlog") {
    // A listener that moved is looked for again on the next press.
    return void (await backlog.call("answer_question", route.args).catch((e) => { backlog.forget(); throw e; }));
  }
  const screen = await read();
  // Asked again: the session may have started a turn while its screen was read.
  const blocker = approveBlocker(status(), screen, route.midTurn);
  if (blocker) throw Object.assign(new Error(blocker.why), { box: blocker.box });
  await send(route.text);
}
