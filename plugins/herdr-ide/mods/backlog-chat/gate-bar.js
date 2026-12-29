// The gate bar over the chat's box: the shown session's delivery run waiting at Personal Validation.
// Free of herdr, so gate-bar.test.mjs runs it; main.js draws it and ./gate.js holds the gate's rules.

import { approvalRoute, gateCallout, sessionKind } from "./gate.js";

// Whether a session can have a gate of its own: a plan session's belong to its entries, and a project
// manager or a scout runs no flow. `agent` is herdr's AgentInfo, `all` its terminals().
export function ownsGate(all, address, agent) {
  const terminal = all.find((t) => t.address === address);
  const title = [agent?.tab_name, agent?.title].find((x) => /:execute-plan/.test(String(x ?? ""))) ?? null;
  const entries = all.filter((t) => t.parent === address && t.labels?.["backlog.entry"]).length;
  return sessionKind(terminal, title, entries).kind === "task";
}

// Changes whenever a run read again would draw another bar for the same herdr status.
export const gateKey = (run, pr, now = Date.now()) => JSON.stringify([gateBar({ run, pr, status: "idle", now }), gateBar({ run, pr, status: "working", now })]);

// What the bar says and whether Approve can be pressed, or null for no bar: { text, hint, approve }.
export function gateBar({ run, pr = null, status, now = Date.now() }) {
  const text = gateCallout(run, pr, now);
  if (!text) return null;
  if (status === "blocked") return { text, hint: "Claude is asking something: answer that first.", approve: false };
  const route = approvalRoute(status, run);
  if (status === "working" && route.via === "chat" && !route.midTurn) {
    return { text, hint: "Claude is working. You can approve once it stops.", approve: false };
  }
  return { text, hint: "To ask for changes, write them below. The gate stays open.", approve: true };
}
