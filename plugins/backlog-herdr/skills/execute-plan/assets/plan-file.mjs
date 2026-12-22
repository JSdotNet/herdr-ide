// The plan file of local ADR 0094 §29, version 1: what the herdr IDE's Plan view and Projects read
// in place of get_plan_items. Pure — no herdr, no file system; write-plan-file.mjs writes it.
// tests/plan-file.test.mjs holds this.

export const PLAN_FILE_VERSION = 1;

const lower = (v) => String(v ?? "").trim().toLowerCase();

// The file's name part of a plan tag: `+herdr-sources` -> `herdr-sources`. Null for an empty tag or
// one that would leave the plans folder.
export function planSlug(tag) {
  const slug = String(tag ?? "").trim().replace(/^\+/, "");
  return slug && !/[\\/]|^\.\.?$/.test(slug) ? slug : null;
}

// `<herdr app home>/backlog/plans/<slug>.json`, forward slashes.
export const planFilePath = (appHome, tag) =>
  `${String(appHome).replace(/\\/g, "/").replace(/\/+$/, "")}/backlog/plans/${planSlug(tag)}.json`;

// Backlog's status token as the file spells it: `in_progress` or `In progress` -> `in-progress`;
// `unknown` for an entry read without a status (a plan file run without the server).
export const statusOf = (v) => lower(v).replace(/[\s_]+/g, "-") || "unknown";

const effortOf = (v) => (v != null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null);

const repoOf = (e) => {
  const list = [e.repositories, e.repo].flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
  return list.length ? String(list[0]) : null;
};

const listOf = (answer) =>
  (Array.isArray(answer?.entries) ? answer.entries : Array.isArray(answer) ? answer : []).filter((e) => e && typeof e === "object");

// The plan file of one read. `answer` is get_plan_items' answer ({ planId, entries }), or for a run
// from a plan file the same shape built from that file with each status read_item answered:
// entries carry `after` or `dependsOn`, `repo` or `repositories`, a missing type the grammar's
// default `prompt`. The title is `title`, else a `plan` entry's (never an entry itself), else the
// tag; `after` holds the plan's entry ids, a reference outside the plan kept as written. Throws
// when the tag is missing or unusable.
export function planFileOf(answer, { source = "backlog", tag = null, title = null, now = () => new Date() } = {}) {
  const planTag = tag ?? answer?.planId ?? answer?.tag;
  const slug = planSlug(planTag);
  if (!slug) throw new Error(`a plan tag is required, got ${JSON.stringify(planTag ?? null)}`);

  const all = listOf(answer);
  const plan = all.find((e) => lower(e.type) === "plan");
  const steps = all.filter((e) => e !== plan && lower(e.type) !== "plan");

  const byRef = new Map();
  for (const e of steps) {
    for (const ref of [e.id, e.planItemId]) if (ref != null && !byRef.has(lower(ref))) byRef.set(lower(ref), String(e.id ?? ""));
  }

  const entries = steps.map((e) => {
    const id = String(e.id ?? "");
    const refs = [e.after, e.dependsOn].flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
    const after = [...new Set(refs.map((r) => byRef.get(lower(r)) ?? String(r)))].filter((r) => r && r !== id);
    return { id, title: String(e.title ?? ""), type: lower(e.type) || "prompt", status: statusOf(e.status), effort: effortOf(e.effort), after, repo: repoOf(e) };
  });

  return {
    version: PLAN_FILE_VERSION,
    source,
    tag: slug,
    title: String(title ?? answer?.title ?? plan?.title ?? slug),
    writtenAt: now().toISOString().replace(/\.\d{3}Z$/, "Z"),
    entries,
  };
}
