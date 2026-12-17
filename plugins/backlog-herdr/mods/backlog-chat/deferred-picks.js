// What the model / effort dropdown and the mode chip hold while Claude works, without herdr.
// main.js draws it; deferred-picks.test.mjs holds it.
//
// The store: { "<address>": { model?, effort?, mode? } }, one queued value per agent and kind, an
// agent with nothing queued absent. Every function returns a new store and leaves its input as is.

// The store with one agent's picks replaced by `picks`, the agent dropped when none is left.
const withPicks = (store, address, picks) => {
  const { [address]: _, ...rest } = store;
  return Object.keys(picks).length ? { ...rest, [address]: picks } : rest;
};

// A pick made while Claude works: the latest of a kind wins; picking the live value (`current`)
// takes back what was queued, since nothing would change.
export function queuePick(store, address, kind, value, current) {
  const { [kind]: _, ...others } = store[address] ?? {};
  return withPicks(store, address, value === current ? others : { ...others, [kind]: value });
}

// The Cancel row of a kind's list: that kind no longer queued.
export function cancelPick(store, address, kind) {
  if (!store[address]) return store;
  const { [kind]: _, ...others } = store[address];
  return withPicks(store, address, others);
}

// What the dropdown and the chip show as queued for an agent: { model?, effort?, mode? }.
export const queuedFor = (store, address) => (address != null && store[address]) || {};

// Claude is mid-turn: working, or asking you something (a permission prompt) inside the turn.
const busy = (status) => status === "working" || status === "blocked";

// The status picks go by: herdr's, except that a working Claude whose screen shows its turn over
// (./screen.js turnOver) counts as done. A Monitor or another background task keeps herdr at
// working after the turn ended, and a pick queued then would otherwise never apply.
export const statusOf = (status, over) => (status === "working" && over ? "done" : status);

// When an agent was first seen not busy in its current stretch (ms), null while it is busy: one
// idle tick between tool calls must not count as the turn having ended.
export const idleSince = (prev, status, now) => (busy(status) ? null : prev ?? now);

// How long Claude must have stayed stopped before a queued pick applies. The chat ticks every 2 s:
// the first stopped tick starts the clock and cannot apply, the next one can, so a turn that
// resumes at once (Claude taking queued messages) keeps the pick queued.
export const STABLE_MS = 1500;

// Whether the shown agent can take its next queued pick now. `screen` is a box of Claude's that is
// open (the picker's keys would land in it), `pending` / `listing` a run of keys already in flight:
// one run of keys at a time on a terminal.
export function canApply({ status, screen, pending, listing, idleSince: since, now }) {
  if (busy(status) || screen || pending || listing || since == null) return false;
  return now - since >= STABLE_MS;
}

// The order queued picks apply in: they share one run of keys, and the effort levels offered can
// depend on the model, so the model goes first.
const ORDER = ["model", "effort", "mode"];

// The next queued pick to apply for an agent, given what is live now ({ model, effort, mode }),
// and the store without it. Picks equal to the live value are dropped on the way, sending nothing.
// The pick returned leaves the store before its keys go out: a failed apply surfaces its note and
// is not retried.
export function nextPick(store, address, live) {
  const picks = { ...queuedFor(store, address) };
  for (const kind of ORDER) {
    if (!(kind in picks)) continue;
    const value = picks[kind];
    delete picks[kind];
    if (value !== live[kind]) return { pick: { kind, value }, store: withPicks(store, address, picks) };
  }
  return { pick: null, store: withPicks(store, address, picks) };
}

// The store without agents no longer in `addresses` (an array or a Set of the live ones), so it
// does not grow as agents come and go.
export function prune(store, addresses) {
  const live = new Set(addresses);
  return Object.fromEntries(Object.entries(store).filter(([address]) => live.has(address)));
}

// The wording, in one place: a control's queued value, the lists' footer while Claude works, and
// the controls' tooltip while something is queued.
export const queuedLabel = (value) => `${value} · after this turn`;
export const QUEUED_FOOTER = "A pick now applies when Claude stops.";
export const QUEUED_TOOLTIP = "Queued: applies when Claude stops";
