// The plan file, version 1: what the herdr IDE's Plan tab and Projects draw a plan from. This maps
// the plan as devbook.session-host@1's `publish` hands it over, and writes it. The reader is
// mods/backlog-delivery/plan-file.js; JSdotNet/Backlog has a writer of its own.

import path from "node:path";

export const PLAN_FILE_VERSION = 1;
export const SOURCE = "devbook-plan";
export const STATUSES = Object.freeze(["draft", "ready", "in-progress", "done", "archived"]);
const RENAME_TRIES = 5;
const RENAME_GAP_MS = 50;

const word = (v) => String(v ?? "").trim();
const listOf = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(word).filter(Boolean);

// The file's name part of a plan tag, in lower case without its `+`. Null for one that is empty or
// would leave the plans folder.
export function planSlug(tag) {
  const slug = word(tag).replace(/^\+/, "").toLowerCase();
  return slug && !/[\\/:]|^\.\.?$/.test(slug) ? slug : null;
}

export const planFilePath = (appHome, tag) => `${String(appHome).replace(/\\/g, "/").replace(/\/+$/, "")}/backlog/plans/${planSlug(tag)}.json`;

// The plan file of { title, tag, steps: [{ number, id, title, type, after, status, blocked }] }. A
// step's title carries its number, as its session's does. The view has no place for `blocked`: that
// is the run's to report. Throws on a plan that cannot be drawn, naming what is wrong.
export function planFileOf(plan, { now = () => new Date() } = {}) {
  const tag = planSlug(plan?.tag);
  if (!tag) throw new Error(`"${plan?.tag ?? ""}" is no plan tag.`);
  if (!Array.isArray(plan.steps)) throw new Error("The plan has no list of steps.");
  const ids = new Set();
  const entries = plan.steps.map((step, i) => {
    const id = word(step?.id), status = word(step?.status).toLowerCase().replace(/[\s_]+/g, "-");
    if (!id) throw new Error(`Step ${i + 1} has no id.`);
    if (ids.has(id.toLowerCase())) throw new Error(`Two steps have the id "${id}".`);
    ids.add(id.toLowerCase());
    if (!STATUSES.includes(status)) throw new Error(`Step "${id}" has the status "${step.status ?? ""}": give one of ${STATUSES.join(", ")}.`);
    const title = word(step.title) || id, number = word(step.number);
    return {
      id, title: number && !title.startsWith(`${number} - `) ? `${number} - ${title}` : title,
      type: word(step.type).toLowerCase() || "prompt", status,
      effort: Number.isFinite(step.effort) && step.effort >= 0 ? step.effort : null,
      after: listOf(step.after), repo: word(step.repo) || null,
    };
  });
  return {
    version: PLAN_FILE_VERSION, source: word(plan.source) || SOURCE, tag, title: word(plan.title) || tag,
    writtenAt: now().toISOString().replace(/\.\d{3}Z$/, "Z"), entries,
  };
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Replaces `file` whole: a temp file beside it, then a rename, so a reader sees the old file or the
// new one. Windows refuses the rename while a reader holds the file: that is tried again.
export function writeAtomically(file, text, { fs, tries = RENAME_TRIES, gapMs = RENAME_GAP_MS }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}-${Date.now()}.tmp`;
  try {
    fs.writeFileSync(temp, text, "utf8");
    for (let attempt = 1; ; attempt += 1) {
      try {
        fs.renameSync(temp, file);
        return;
      } catch (error) {
        if (attempt >= tries || !["EPERM", "EACCES", "EBUSY"].includes(error.code)) throw error;
        pause(gapMs);
      }
    }
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

// Writes the plan under `appHome`; answers { path, tag, steps }.
export function writePlanFile(plan, { appHome, fs, now }) {
  const file = planFileOf(plan, { now });
  const target = planFilePath(appHome, file.tag);
  writeAtomically(target, `${JSON.stringify(file, null, 2)}\n`, { fs });
  return { path: target, tag: file.tag, steps: file.entries.length };
}
