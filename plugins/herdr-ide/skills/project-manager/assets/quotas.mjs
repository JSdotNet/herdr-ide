// The herdr IDE's pickup quotas (local ADR 0094 §18 and §20): how much the IDE picks up from Backlog's
// queue. Free of herdr and Node, so tests/quotas.test.mjs runs it.
//
// Stored in <herdr app home>/backlog/quotas.json, which the Agents tab of the Backlog settings dialog
// and the top bar's Stop all write:
//   { version: 1, dailyTokens, itemCapTokens, sessions, plans, stopAll }
// A field absent or null limits nothing more than Backlog does. The orchestrator and the project
// managers merge the file into Backlog's limits, the stricter value winning.
//
// The canonical copy lives in backlog-area; backlog-topbar holds a byte for byte copy, held by
// tests/shared-copies.test.mjs.

export const VERSION = 1;

// Under herdr's app home (`appHome()` in a mod).
export const QUOTAS_FILE = "backlog/quotas.json";

// The token fields, then the counts, in the file's order.
export const TOKEN_FIELDS = Object.freeze(["dailyTokens", "itemCapTokens"]);
export const COUNT_FIELDS = Object.freeze(["sessions", "plans"]);
export const FIELDS = Object.freeze([...TOKEN_FIELDS, ...COUNT_FIELDS, "stopAll"]);

// The least each number may be: a plan count of 0 starts no plan session; nothing else may be 0.
const LEAST = Object.freeze({ dailyTokens: 1, itemCapTokens: 1, sessions: 1, plans: 0 });

const slashed = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
export const quotasPath = (appHome) => `${slashed(appHome)}/${QUOTAS_FILE}`;

// No quota at all: what a missing file means.
export const NONE = Object.freeze({ dailyTokens: null, itemCapTokens: null, sessions: null, plans: null, stopAll: false });

const fieldOf = (field, value) => {
  if (field === "stopAll") return value === true;
  return Number.isInteger(value) && value >= LEAST[field] ? value : null;
};

// The stored quotas, read from their text: { state, quotas, problems }.
// - state "missing": no file (text null); quotas NONE.
// - state "unreadable": not JSON, not an object, or a `version` other than 1; quotas NONE. A higher
//   version is a newer IDE's file, which this one never writes over (`newer` true).
// - state "ok": every field of the right type is kept; one of the wrong type is read as absent and
//   named in `problems`.
export function quotasFrom(text) {
  if (text === null || text === undefined) return { state: "missing", quotas: { ...NONE }, problems: [], newer: false };
  let given;
  try {
    given = JSON.parse(String(text));
  } catch {
    return { state: "unreadable", quotas: { ...NONE }, problems: ["quotas.json is not JSON"], newer: false };
  }
  if (!given || typeof given !== "object" || Array.isArray(given)) {
    return { state: "unreadable", quotas: { ...NONE }, problems: ["quotas.json is not an object"], newer: false };
  }
  if (given.version !== VERSION) {
    const newer = Number.isInteger(given.version) && given.version > VERSION;
    return { state: "unreadable", quotas: { ...NONE }, problems: [`quotas.json has version ${JSON.stringify(given.version ?? null)}, not ${VERSION}`], newer };
  }
  const quotas = {};
  const problems = [];
  for (const field of FIELDS) {
    const value = given[field];
    quotas[field] = fieldOf(field, value);
    const absent = value === undefined || value === null;
    if (!absent && (field === "stopAll" ? typeof value !== "boolean" : quotas[field] === null)) problems.push(`${field} is not ${field === "stopAll" ? "true or false" : `a whole number of at least ${LEAST[field]}`}`);
  }
  return { state: "ok", quotas, problems, newer: false };
}

// The file's text: every field, in FIELDS order, null where unset, so the text is stable.
export const quotasText = (quotas) =>
  `${JSON.stringify({ version: VERSION, ...Object.fromEntries(FIELDS.map((f) => [f, fieldOf(f, quotas?.[f])])) }, null, 2)}\n`;

// The quotas with one field set; null clears a number. Throws why a value is refused.
export function withQuota(quotas, field, value) {
  if (!FIELDS.includes(field)) throw new Error(`${field} is not a quota.`);
  const base = Object.fromEntries(FIELDS.map((f) => [f, fieldOf(f, quotas?.[f])]));
  if (field === "stopAll") {
    if (typeof value !== "boolean") throw new Error("Stop all is on or off.");
    return { ...base, stopAll: value };
  }
  if (value === null) return { ...base, [field]: null };
  if (!Number.isInteger(value) || value < LEAST[field]) throw new Error(`${LABELS[field]} is a whole number of at least ${LEAST[field]}, or empty for none.`);
  return { ...base, [field]: value };
}

export const LABELS = Object.freeze({
  dailyTokens: "Daily token budget",
  itemCapTokens: "Per-entry token cap",
  sessions: "Sessions at once",
  plans: "Plans at once",
  stopAll: "Stop all",
});

// What the person typed into a quota's box, as the number to keep: "" is none; a token field also
// takes thousands separators and a k or M suffix ("2 000 000", "2M", "400k", "1.5M"). Throws why the
// text is no number.
export function parseQuota(field, text) {
  const s = String(text ?? "").trim().replace(/[\s,_']/g, "");
  if (s === "") return null;
  const tokens = TOKEN_FIELDS.includes(field);
  const m = tokens ? /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(s) : /^(\d+)$/.exec(s);
  if (!m) throw new Error(`${LABELS[field] ?? field}: ${text} is not ${tokens ? "a token count, e.g. 2M or 400k" : "a whole number"}.`);
  const scale = { "": 1, k: 1_000, m: 1_000_000 }[(m[2] ?? "").toLowerCase()];
  const value = Math.round(Number(m[1]) * scale);
  if (!Number.isSafeInteger(value)) throw new Error(`${LABELS[field] ?? field}: ${text} is too large.`);
  return value;
}

// A quota as its box shows it: "" for none, a token count with thousands spaces.
export const quotaShown = (value) => (value === null || value === undefined ? "" : String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " "));
