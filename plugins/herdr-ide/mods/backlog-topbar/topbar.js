// The top bar's logic without herdr: Claude's weekly limit and the IDE's quotas as the bar shows
// them, and the window buttons it draws as the window's title bar. main.js draws it;
// topbar.test.mjs holds it.

// What the Agent Usage dialog publishes after each collection (backlog-usage/glance.js,
// publishLimits): { at, claude: { at, pct, resets, ... }, codex }.
export const USAGE_SHARED = "backlog-usage.limits";
// The mod the meter opens: the Agent Usage dialog.
export const USAGE_MOD = "backlog-usage";

// Where the weekly meter turns from the accent to a warning, then to blocked.
const TIGHT = 75;
const OVER = 90;

// Claude's week from the limits step's stdout (`collect.mjs --limits`: { limits: { claude: { week:
// { pct, resets }, at } } }) and what the dialog published, the newer of the two by `at`:
// { pct, resets, at }, or null with no reading at all. A week whose reset has passed reads 0.
export function claudeWeek(stdout, published, now = Date.now()) {
  let step = null;
  try {
    const c = JSON.parse(stdout ?? "")?.limits?.claude;
    const w = c?.week;
    if (w && typeof w.pct === "number") step = { pct: w.pct, resets: w.resets ?? null, at: c.at ?? null };
  } catch {
    // No output, or not the document: the published reading stands alone.
  }
  const p = published?.claude;
  const shown = p && typeof p.pct === "number" ? { pct: p.pct, resets: p.resets ?? null, at: p.at ?? null } : null;
  const best = !step ? shown : !shown ? step : (shown.at ?? 0) > (step.at ?? 0) ? shown : step;
  if (!best) return null;
  if (best.resets && best.resets <= now) return { pct: 0, resets: null, at: best.at };
  return { pct: Math.max(0, Math.min(100, Math.round(best.pct))), resets: best.resets, at: best.at };
}

// The other Claude accounts' weeks from the limits step's stdout (`limits.accounts`, by id: { name,
// week: { pct } }), as one short line — "Work 70%, Spare 12%" — or null when no other account has a
// reading. The meter itself stays the Default account's (~/.claude).
export function accountsLine(stdout) {
  let accounts = null;
  try {
    accounts = JSON.parse(stdout ?? "")?.limits?.accounts ?? null;
  } catch {
    return null;
  }
  const parts = Object.values(accounts && typeof accounts === "object" ? accounts : {})
    .filter((a) => typeof a?.week?.pct === "number")
    .map((a) => `${a.name} ${Math.max(0, Math.min(100, Math.round(a.week.pct)))}%`);
  return parts.length ? parts.join(", ") : null;
}

// "ok", "tight" or "over": the meter's colour.
export function level(pct) {
  return pct >= OVER ? "over" : pct >= TIGHT ? "tight" : "ok";
}

// "2 d 4 h", "3 h 10 min", "12 min": how long until `at`.
export function until(at, now = Date.now()) {
  const min = Math.max(0, Math.round((at - now) / 60_000));
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}

// The meter's tooltip; with other accounts (accountsLine) it names the reading as Default's and
// adds theirs on a line of its own.
export function weekTip(week, now = Date.now(), others = null) {
  if (!week) return `No reading of Claude's weekly limit yet — open Agent Usage${others ? `
Other accounts: ${others}` : ""}`;
  const reset = week.resets ? `, resets in ${until(week.resets, now)}` : "";
  if (!others) return `Claude's weekly limit: ${week.pct}% used${reset} — open Agent Usage`;
  return `Default's weekly limit: ${week.pct}% used${reset} — open Agent Usage
Other accounts: ${others}`;
}

// The herdr IDE's pickup quotas (local ADR 0094 §18 and §20), as the daily budget meter and the Stop all
// agents button read them: `read` is ./quotas.js quotasFrom's answer, `spend` quota-spend.mjs's
// document ({ day, spentTodayTokens, byEntry }), both null before the first read.

// "1.2 M", "350 k", "900": a token count as the tooltip says it.
export function tokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} k`;
  return String(n);
}

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// Today's spend: 0 when the reading is of an earlier UTC day, null with no reading.
export function spentToday(spend, now = Date.now()) {
  if (!spend || typeof spend.spentTodayTokens !== "number") return null;
  return spend.day === utcDay(now) ? spend.spentTodayTokens : 0;
}

// Today's spend against the IDE's daily budget: { pct, reached }, pct null with no budget set or no
// reading. Clamped to 0..100; a budget spent past reads 100.
export function budgetDay(read, spend, now = Date.now()) {
  const budget = read?.quotas?.dailyTokens;
  const spent = spentToday(spend, now);
  if (typeof budget !== "number" || budget <= 0 || spent === null) return { pct: null, reached: false };
  return { pct: Math.max(0, Math.min(100, Math.round((100 * spent) / budget))), reached: spent >= budget };
}

// The entries whose sessions spent the IDE's per-entry cap: [entry id].
export function entriesAtCap(read, spend) {
  const cap = read?.quotas?.itemCapTokens;
  if (typeof cap !== "number") return [];
  return Object.entries(spend?.byEntry ?? {}).filter(([, n]) => n >= cap).map(([id]) => id).sort();
}

const WHERE = "the Agents tab of the Backlog settings";

// The budget meter's tooltip. `error`: why today's spend could not be counted.
export function budgetTip(read, spend, error = null, now = Date.now()) {
  if (read?.state === "unreadable") return `quotas.json cannot be read (${read.problems.join("; ")}), so herdr sets no quota — set them again in ${WHERE}`;
  const spent = spentToday(spend, now);
  if (spent === null) return error ? `Today's spend could not be counted: ${error}` : "Counting today's spend…";
  const capped = entriesAtCap(read, spend).length;
  const caps = capped ? `\n${capped} ${capped === 1 ? "entry is" : "entries are"} at the per-entry cap` : "";
  const budget = read?.quotas?.dailyTokens;
  if (typeof budget !== "number") return `Today (UTC): ${tokens(spent)} tokens spent by the sessions herdr started, no daily budget — click to set one in ${WHERE}${caps}`;
  const tail = spent >= budget ? " — reached: herdr picks up no session until tomorrow (UTC)" : `, ${tokens(budget - spent)} left`;
  return `herdr's token budget, today (UTC): ${tokens(spent)} of ${tokens(budget)} spent${tail} — click to change it in ${WHERE}${caps}`;
}

// The Stop all button: its label, its tooltip, the value a click sets, and whether a click may write
// (never over a newer IDE's file).
export function stopButton(read, backlog = true) {
  if (read?.newer) return { label: "Stop all agents", on: true, refused: true, tip: `quotas.json is a newer herdr IDE's (${read.problems.join("; ")}): this one does not change it` };
  if (read?.quotas?.stopAll) {
    return { label: "Release agents", on: false, refused: false, tip: "herdr's Stop all is on: every orchestrating agent stops at its next check-in — click to let them start sessions again" };
  }
  return { label: "Stop all agents", on: true, refused: false, tip: `Stops the orchestrator and every project manager at their next check-in; running sessions finish their turn.${backlog ? " Backlog's own kill switch stays the app's and the phone's" : ""}` };
}

// The sessions the IDE started, from herdr's terminals(): [{ id, entry, agent }], one per transcript
// id (`claude.session`) beside a `backlog.entry`, `backlog.agent` or `backlog.request` label.
const ID = /^[A-Za-z0-9-]+$/;
const STARTED = ["backlog.entry", "backlog.agent", "backlog.request"];
export function sessionsOf(terminals) {
  const out = new Map();
  for (const t of terminals ?? []) {
    const labels = (t && typeof t.labels === "object" && t.labels) || {};
    const id = labels["claude.session"];
    if (typeof id !== "string" || !ID.test(id) || !STARTED.some((l) => labels[l])) continue;
    const own = (label) => (typeof labels[label] === "string" && ID.test(labels[label]) ? labels[label] : null);
    const key = id.toLowerCase();
    const had = out.get(key);
    out.set(key, { id: key, entry: own("backlog.entry") ?? had?.entry ?? null, agent: own("backlog.agent") ?? had?.agent ?? null });
  }
  return [...out.values()];
}

// quota-spend.mjs's --session arguments for `sessions`.
export const sessionArgs = (sessions) => sessions.flatMap((s) => ["--session", `${s.id},${s.entry ?? ""},${s.agent ?? ""}`]);

// The window buttons the bar draws itself, from herdr's window(): none where the system draws its
// own (macOS's traffic lights) or with no window, else minimise, maximise — restore once
// maximised, the same command toggling it back — and close, each { id, icon, command, label }.
export function windowButtons(w) {
  if (!w?.buttons) return [];
  return [
    { id: "topbar-minimize", icon: "win-min", command: "window.minimize", label: "Minimize" },
    w.maximized
      ? { id: "topbar-maximize", icon: "win-restore", command: "window.maximize", label: "Restore" }
      : { id: "topbar-maximize", icon: "win-max", command: "window.maximize", label: "Maximize" },
    { id: "topbar-close", icon: "win-close", command: "window.close", label: "Close", danger: true },
  ];
}

// The room the brand leaves at its left for macOS's traffic lights, which the layout places at
// x 16 (`traffic_lights`) and which span about 54 px. The brand stays as wide as the menu under it,
// so the meters keep their place: the mark and name fit in what is left.
const TRAFFIC_LIGHTS_ROOM = 64;
export function brandInset(w) {
  return w?.platform === "macos" ? TRAFFIC_LIGHTS_ROOM : 0;
}
