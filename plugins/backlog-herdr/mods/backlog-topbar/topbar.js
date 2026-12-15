// The top bar's logic without herdr: Claude's weekly limit as the bar shows it, the bell's
// label, and the window buttons it draws as the window's title bar. main.js draws it;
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

// The bell's tooltip and accessible name, from backlog.needsYou and the last read's error.
export function bellLabel(published, error) {
  const count = published?.count ?? 0;
  if (error) return `Backlog unreachable: ${error}`;
  return count ? `Notifications, ${count} waiting on you` : "Notifications, nothing waiting on you";
}

// get_agent_limits (local ADR 0080 §4, §6), as the daily budget meter and the Stop all agents
// button read it: { killSwitch, killSwitchSetAt, budget: { day, dailyTokens, spentTodayTokens,
// leftTodayTokens, reached, itemCapTokens }, pausedRepositories, entriesAtCap }.

// "1.2 M", "350 k", "900": a token count as the tooltip says it.
export function tokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} k`;
  return String(n);
}

// Today's spend against the daily budget: { pct, reached }, pct null with no budget set or no
// reading. Clamped to 0..100; a budget spent past reads 100.
export function budgetDay(limits) {
  const b = limits?.budget;
  if (!b || typeof b.dailyTokens !== "number" || b.dailyTokens <= 0) return { pct: null, reached: false };
  const spent = b.spentTodayTokens ?? 0;
  const pct = Math.max(0, Math.min(100, Math.round((100 * spent) / b.dailyTokens)));
  return { pct, reached: Boolean(b.reached) || spent >= b.dailyTokens };
}

// The budget meter's tooltip.
export function budgetTip(limits, error) {
  if (error) return `Backlog unreachable: ${error}`;
  const b = limits?.budget;
  if (!b) return "No reading of today's token budget yet";
  const spent = tokens(b.spentTodayTokens ?? 0);
  if (typeof b.dailyTokens !== "number") return `Today (UTC): ${spent} tokens spent, no daily budget — set one in Backlog's Settings, Agent limits`;
  const tail = b.reached ? " — reached: no session starts until tomorrow (UTC)" : `, ${tokens(b.leftTodayTokens ?? 0)} left`;
  return `Today's token budget: ${spent} of ${tokens(b.dailyTokens)} spent${tail}`;
}

// The kill switch button: its label, its tooltip, and the value a click sets.
export function stopButton(limits, error) {
  if (limits?.killSwitch) {
    return { label: "Release agents", on: false, tip: "Every orchestrating agent is stopped — click to let them start sessions again" };
  }
  const tip = error
    ? `Backlog unreachable: ${error}`
    : "Stops the orchestrator and every project manager at their next check-in; running sessions finish their turn";
  return { label: "Stop all agents", on: true, tip };
}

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
