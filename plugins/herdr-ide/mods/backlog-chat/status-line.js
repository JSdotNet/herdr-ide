// The one line over the box that says what the session does, without herdr. main.js draws it where no
// card stands (a question, a permission prompt); status-line.test.mjs holds it.

import { gateDismissed, gateHeldUntil, gateQuestion, awaitsValidation, isOpen } from "./run-state.js";

// Claude's own message once its turn is over and only background work runs on: "1 shell still running".
const BACKGROUND = /^\d+ .*\bstill running\b/i;
export const onlyBackground = (msg) => BACKGROUND.test(String(msg ?? "").trim());

// The titles of the background work a terminal reports, from `hc get`'s answer; empty when it names none.
export function backgroundTitles(stdout) {
  let terminal;
  try { terminal = JSON.parse(stdout); } catch { return []; }
  return Object.values(terminal?.records ?? {})
    .filter((r) => r?.state === "working" && typeof r.title === "string" && r.title.trim())
    .map((r) => r.title.trim());
}

// The call Claude waits on: the last one unanswered with nothing said after it, or null. A call left
// unanswered further up belongs to a turn that was cut off.
export function callUnderWay(items) {
  for (let i = (items ?? []).length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "tool") { if (item.result === undefined) return item; }
    else if (!item.mid) return null;
  }
  return null;
}

// What a run waits on at its Personal Validation, or null when it waits on nobody.
export function gateText(run, now = Date.now()) {
  if (!awaitsValidation(run)) return null;
  const at = run.title ? `: ${run.title}` : "";
  if (gateQuestion(run) || gateDismissed(run)) return `Waiting for your approval${at}`;
  const held = gateHeldUntil(run);
  // A hold that ran out leaves the gate to the person.
  if (held && Date.parse(held) <= now) return `Waiting for your approval${at}`;
  if (held) return `Waiting for the project manager's approval${at}`;
  return isOpen(run) ? `Waiting at Personal Validation${at}` : `Parked at Personal Validation${at}`;
}

const more = (names) => (names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0]);
const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const pad = (n) => String(n).padStart(2, "0");

// "12:43" today, "24 Dec 12:43" on another day.
export function clock(ms, now = Date.now()) {
  const at = new Date(ms), today = new Date(now);
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (at.toDateString() === today.toDateString()) return time;
  return `${at.getDate()} ${at.toLocaleString("en-GB", { month: "short" })} ${time}`;
}

// The line, { text, state }, or null for none. state: "working" (drawn with the spinner and Stop),
// "waiting" (on a person) or "idle".
// - status, since: herdr's for the agent; msg: what Claude reports it is doing
// - background: backgroundTitles; subs: what each running sub-agent is about
// - items: the transcript's; describe(item): a call in words
// - run: the session's delivery run, or null
export function statusLine({ status, since = null, msg = null, background = [], subs = [], items = [], describe = () => "", run = null, now = Date.now() }) {
  const gate = gateText(run, now);
  const said = oneLine(msg);
  if (status === "working") {
    const working = (text) => ({ text, state: "working" });
    if (onlyBackground(said)) {
      if (gate) return working(gate);
      return working(background.length ? `Waiting on a background task: ${oneLine(more(background))}` : said);
    }
    if (said) return working(said);
    const call = callUnderWay(items);
    const doing = call ? oneLine(describe(call)) : "";
    if (doing) return working(doing);
    if (subs.length) return working(`Waiting on ${subs.length === 1 ? "a sub-agent" : "sub-agents"}: ${oneLine(more(subs))}`);
    return working(items.length ? "Thinking…" : "Working…");
  }
  if (status !== "idle" && status !== "done") return null;
  if (gate) return { text: gate, state: "waiting" };
  // Before Claude's first reply herdr's time is when it started, not when it finished.
  const interrupted = (i) => i.kind === "note" && i.text === "Interrupted";
  const last = items.findLast((i) => i.kind === "claude" || i.kind === "tool" || interrupted(i));
  if (!since || !last) return null;
  return { text: `${interrupted(last) ? "Stopped" : "Finished"} ${clock(since, now)}`, state: "idle" };
}
