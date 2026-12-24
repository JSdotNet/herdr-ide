// Review in panes, without herdr: a delivery run's Personal Validation question (subject
// sessions/run/<runId>, ValidationQuestions.cs) names its run, not its session. These find the
// session the run belongs to among the live terminals, the selection the Notifications page makes,
// and the layout steps that show its evidence in the Backlog layout's tool panes. main.js reads
// Backlog and runs the steps; review.test.mjs holds this.

// The session the tool panes follow (backlog-delivery's delivery.js SELECTED).
export const SELECTED = "backlog.selectedSession";

// The tool tabs a run's evidence opens on, in the order the card draws them; Devbook only when
// the question's evidence touches the devbook, so it stays last.
export const TABS = Object.freeze([
  { child: "changes", label: "Changes" },
  { child: "delivery", label: "Delivery" },
  { child: "artifacts", label: "Artifacts" },
  { child: "evidence", label: "Evidence" },
  { child: "devbook", label: "Devbook", devbook: true },
]);

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The run a question asks about: its subject sessions/run/<runId>, else null.
export function runOf(question) {
  const s = question?.subject;
  return s?.context === "sessions" && s?.type === "run" && s.id ? s.id : null;
}

// The tabs the card offers for a run question.
export function tabsFor(question) {
  const text = `${question?.bodyMarkdown ?? ""} ${question?.summary ?? ""}`;
  const devbook = /devbook/i.test(text);
  return TABS.filter((t) => !t.devbook || devbook);
}

// A worktree path as the delivery surface files runs under it (backlog-delivery's worktreeKey).
export function worktreeKey(path) {
  const p = String(path ?? "").trim().replace(/[\\/]+$/, "");
  return /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\//g, "\\") : p;
}

const sessionLabel = (terminal) => {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
};

// The live terminals worth asking about, grouped by their pane's working folder:
// [{ worktree, terminals: [{ address, tab, session }] }]. `panes` is herdr's panes(), `terminals`
// herdr's terminals().
export function candidates(panes, terminals) {
  const byAddress = new Map((terminals ?? []).map((t) => [t.address, t]));
  const groups = new Map();
  for (const p of panes ?? []) {
    if (!p?.terminal || !p.cwd || !byAddress.has(p.terminal)) continue;
    const key = worktreeKey(p.cwd);
    if (!groups.has(key)) groups.set(key, []);
    const list = groups.get(key);
    if (list.some((t) => t.address === p.terminal)) continue;
    list.push({ address: p.terminal, tab: p.tab ?? null, session: sessionLabel(byAddress.get(p.terminal)) });
  }
  return [...groups].map(([worktree, terminals]) => ({ worktree, terminals }));
}

// The terminal of `run` (as ./runs.js reads it) among one worktree's terminals: the one whose Claude
// session the run recorded, else the only terminal there, else null.
export function terminalOf(run, terminals) {
  if (!run) return null;
  const ids = new Set((run.sessionIds ?? []).map((id) => String(id).toLowerCase()));
  const own = (terminals ?? []).find((t) => t.session && ids.has(t.session));
  if (own) return own;
  return terminals?.length === 1 ? terminals[0] : null;
}

// The herdr commands that show the selected session's evidence on `child`'s tab, beside the
// Notifications page, which stays: the Tool panes area expanded (its rail hidden, as backlog-area's
// expand does), then the tab. `hidden(id)` answers whether a layout node is hidden; `exists(id)`
// whether it is there.
export function reviewSteps(child, hidden, exists = () => true) {
  const steps = [];
  if (exists("tools") && hidden("tools")) steps.push({ command: "layout.toggle", args: { id: "tools" } });
  if (exists("tools-rail") && !hidden("tools-rail")) steps.push({ command: "layout.toggle", args: { id: "tools-rail" } });
  steps.push({ command: "layout.select", args: { stack: "tool-tabs", child } });
  return steps;
}

// The node `id` in herdr's layout() tree, or null.
export function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

// What backlog.selectedSession holds once the card picked `terminal`. Picked from Notifications
// (`from` "notifications") it also names the `question` and the tool tabs its own `evidence`
// supports (notifications.js evidenceOf), which the Tool panes header reads; a question with no
// live terminal selects a null terminal, which every pane reads as nothing to follow rather than
// the focused agent.
export function selection(terminal, from = "needs-you", question = null, evidence = null) {
  const picked = { terminal: terminal?.address ?? null, tab: terminal?.tab ?? null, from };
  if (question == null) return picked;
  return evidence == null ? { ...picked, question } : { ...picked, question, evidence };
}
