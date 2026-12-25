// Who a message came from when another session sent it (`hc send`), and which row of the sender's own
// chat sent it. Free of herdr, so sender.test.mjs runs it; main.js draws the badge and follows it.

import { sessionKind } from "./gate.js";

// Shared state: the send a clicked badge asks the sender's chat to show, { terminal, to, text, sent, at }.
export const GOTO = "chat.goto";
// How long a chat that shows the sender keeps looking for the send, and when it settles for the
// send nearest in time: the sender's transcript may still be loading before that.
const GOTO_MS = 15_000;
const GOTO_EXACT_MS = 4_000;

const ENVELOPE = /<hc(\s[^>]*)?>([\s\S]*?)<\/hc>\s*/y;

// The messages herdr delivered as `text`, [{ text, from }], or null when it is not wholly herdr's.
// `from` is { address, name }; null for a notice of herdr's own (a child that exited).
export function deliveries(text) {
  const out = [];
  const src = String(text ?? "").trim();
  ENVELOPE.lastIndex = 0;
  for (let at = 0; at < src.length; at = ENVELOPE.lastIndex) {
    const m = ENVELOPE.exec(src);
    if (!m) return null;
    const from = /\sfrom="([^"\s]+)\s*([^"]*)"/.exec(m[1] ?? "");
    out.push({ text: m[2].trim(), from: from ? { address: from[1], name: from[2].trim() || null } : null });
  }
  return out.length ? out : null;
}

// The messages in `text`: herdr's deliveries, else the person's own words, which have no `from`.
export const messagesIn = (text) => deliveries(text) ?? [{ text: String(text ?? "").trim() }];

const words = (key) => { const s = String(key).replace(/[-_]+/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

// The badge of a message from `from`: { label, about, address }. A session labelled `backlog.agent`
// reads as that label, so a new agent has a badge without a change here. `address` is null when the
// sender is gone or on another computer, and there is no session to open.
export function senderBadge(from, terminals, agents) {
  const terminal = (terminals ?? []).find((t) => t.address === from.address);
  const agent = (agents ?? []).find((a) => a.address === from.address);
  const labels = terminal?.labels ?? {};
  const title = [agent?.tab_name, from.name, agent?.title].map((x) => String(x ?? "").trim()).find(Boolean) ?? null;
  const plan = [agent?.tab_name, agent?.title].find((x) => /:execute-plan/.test(String(x ?? ""))) ?? null;
  const entries = (terminals ?? []).filter((t) => t.parent === from.address && t.labels?.["backlog.entry"]).length;
  const label = labels["backlog.agent"] ? words(labels["backlog.agent"])
    : terminal && sessionKind(terminal, plan, entries).kind === "plan" ? "Plan orchestrator"
      : labels["backlog.entry"] ? "Plan entry"
        : labels["backlog.review"] ? "Review"
          : "Session";
  const about = title ? `${title} (${from.address})` : from.address;
  return { label, about, address: agent ? from.address : null };
}

const squash = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const PROBE = 80;
const NEAR_MS = 60_000;
const commandOf = (item) => (item.kind === "tool" && typeof item.input?.command === "string" && /\bhc\b[\s\S]*\bsend\b/.test(item.input.command) ? item.input.command : null);

// The index in the sender's `items` of the call that sent `goal`, or -1. By the message's words, which
// survive the shell's quoting once only letters and digits count; the one nearest in time when it
// said them twice. `loose` also takes a send whose command does not hold the words (they came from
// a file), when it names the receiver and ran within a minute of the delivery.
export function findSend(items, goal, { loose = false } = {}) {
  const probe = squash(goal.text).slice(0, PROBE);
  const sends = items.map((item, i) => ({ i, at: item.at, command: commandOf(item) })).filter((s) => s.command);
  const away = (s) => (s.at && goal.sent ? Math.abs(s.at - goal.sent) : Infinity);
  const nearest = (list) => list.reduce((best, s) => (!best || away(s) <= away(best) ? s : best), null);
  const exact = probe ? nearest(sends.filter((s) => {
    const command = squash(s.command);
    return command.includes(probe) && (probe.length === PROBE || command.includes(squash(goal.to)));
  })) : null;
  if (exact || !loose) return exact?.i ?? -1;
  const names = (s) => s.command.split(/[^\w/-]+/).includes(goal.to);
  return nearest(sends.filter((s) => names(s) && away(s) <= NEAR_MS))?.i ?? -1;
}

// Where the chat showing `address` goes for a clicked badge's `goal` (GOTO): the index in its `items`
// of the send, -1 to look again as more is read, or null when there is nothing (more) to look for.
export function arrival(goal, address, items, now = Date.now()) {
  if (!goal || goal.terminal !== address) return null;
  const age = now - goal.at;
  return age > GOTO_MS ? null : findSend(items, goal, { loose: age > GOTO_EXACT_MS });
}
