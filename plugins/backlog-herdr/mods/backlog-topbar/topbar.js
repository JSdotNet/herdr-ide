// The top bar's logic without herdr: Claude's weekly limit as the bar shows it and the bell's
// label. main.js draws it; topbar.test.mjs holds it.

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

// The meter's tooltip.
export function weekTip(week, now = Date.now()) {
  if (!week) return "No reading of Claude's weekly limit yet — open Agent Usage";
  const reset = week.resets ? `, resets in ${until(week.resets, now)}` : "";
  return `Claude's weekly limit: ${week.pct}% used${reset} — open Agent Usage`;
}

// The bell's tooltip and accessible name, from backlog.needsYou and the last read's error.
export function bellLabel(published, error) {
  const count = published?.count ?? 0;
  if (error) return `Backlog unreachable: ${error}`;
  return count ? `Notifications, ${count} waiting on you` : "Notifications, nothing waiting on you";
}
