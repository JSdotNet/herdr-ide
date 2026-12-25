// The delivery runs on this computer, read from the files the surfaces write, with no app running.
// A run is one JSON file, and two surfaces write one:
//
//   <home>/.claude/backlog/<key>/runs/<runId>.json                     the Backlog app
//   <home>/.claude/delivery-surface-dashboard/<key>/runs/<runId>.json  the dashboard plugin
//   $DELIVERY_SURFACE_DASHBOARD_STATE_DIR/runs/<runId>.json            the dashboard, moved: no key
//
// Both formats are private to their writer. So a field is read where it has the type expected and is
// left out otherwise, an unknown field is ignored, and a file that is not a run costs that run alone.
// Nothing here writes, moves or deletes a file.
//
// A run has the shape Backlog's list_runs answered, which ./run-state.js and the mods read, plus:
// runIds, every id it is filed under, and files, where it was read from.
//
// The canonical copy lives in backlog-delivery; backlog-projects, backlog-notify and backlog-chat hold
// byte for byte copies, held by tests/shared-copies.test.mjs. Free of herdr: the file reads (./claude-files.js)
// and exec are passed in. runs.test.mjs holds this.

import { createHash } from "crypto";

const BACKLOG = "backlog";
const DASHBOARD = "delivery-surface-dashboard";
// The surface whose file is the record of a run both reported.
const RANK = { [DASHBOARD]: 0, [BACKLOG]: 1 };
// How far apart two surfaces' starts of one run may be.
const WINDOW_MS = 5 * 60_000;
// How long a finished run is answered from memory. One still open is read every time.
const ENDED_MS = 5 * 60_000;
// How long a folder shared by many worktrees is answered from memory.
const SHARED_MS = 30_000;

const STATE_DIR = "DELIVERY_SURFACE_DASHBOARD_STATE_DIR";

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const lower = (v) => String(v ?? "").toLowerCase();
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (o, name) => (typeof o?.[name] === "string" ? o[name] : null);
const whole = (o, name) => (Number.isFinite(o?.[name]) ? Math.round(o[name]) : null);
const object = (o, name) => (isObject(o?.[name]) ? o[name] : null);
const moment = (o, name) => (Number.isFinite(Date.parse(text(o, name) ?? "")) ? o[name] : null);
const at = (time) => Date.parse(time ?? "") || 0;
// "undefined" is what a JavaScript writer left for a name it did not have.
const named = (name) => typeof name === "string" && name.trim() !== "" && name !== "undefined";

// The folder names both surfaces may file a worktree's runs under: its leaf, then the first eight hex
// characters of the SHA-1 of its lower-cased path. A Windows path has two, backslashes first: a surface
// hashes the path as the session spelled it, and git spells it with slashes. Empty for no path.
export function folderKeys(worktree) {
  const trimmed = String(worktree ?? "").trim().replace(/[\\/]+$/, "");
  if (!trimmed) return [];
  const windows = /^[A-Za-z]:[\\/]/.test(trimmed);
  const paths = windows ? [trimmed.replace(/\//g, "\\"), trimmed.replace(/\\/g, "/")] : [trimmed];
  const leaf = trimmed.slice(Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/")) + 1).replace(/[^a-zA-Z0-9._-]/g, "-") || "project";
  return paths.map((path) => `${leaf}-${createHash("sha1").update(path.toLowerCase()).digest("hex").slice(0, 8)}`);
}

// The one of them a worktree's runs are known by here, whichever folder holds them. Null for no path.
export const folderKey = (worktree) => folderKeys(worktree)[0] ?? null;

// What `git rev-parse --path-format=absolute --git-common-dir --show-toplevel` answered: the worktree
// and the clone it belongs to, each null when git named none.
export function placesOf(stdout) {
  const [common = "", top = ""] = String(stdout ?? "").split(/\r?\n/).map((l) => l.trim());
  const clone = /^(.+)[\\/]\.git[\\/]?$/.exec(common);
  return { worktree: top || null, clone: clone ? clone[1] : null };
}

// An older dashboard wrote stages without names, their names the keys of phaseDoneCounts in order.
function stagesOf(root) {
  const keys = Object.keys(object(root, "phaseDoneCounts") ?? {});
  const names = keys.every(named) ? keys : [];
  return (Array.isArray(root.stages) ? root.stages : [])
    .map((stage, i) => (isObject(stage) ? {
      name: named(stage.name) ? stage.name : names[i] ?? `Stage ${i + 1}`,
      status: text(stage, "status") ?? "",
      durationMs: whole(stage, "durationMs"),
      doneCount: whole(stage, "doneCount") ?? 0,
      execution: object(stage, "execution"),
    } : null))
    .filter(Boolean);
}

// Backlog's file names the decision personalValidation, the dashboard's state. The dashboard writes
// state "pending" when a run starts, long before its gate, so that one says nothing.
function approvalOf(root) {
  const held = object(root, "approval");
  const state = text(held, "state");
  const decision = text(held, "personalValidation") ?? (state === "pending" ? null : state);
  const note = text(held, "note");
  const choice = text(held, "choice");
  if (decision === null && note === null && choice === null) return null;
  return { decision, note, decidedAt: moment(held, "decidedAt"), choice };
}

// What Backlog's file keeps about asking the person at Personal Validation: the question it has open
// (`question`, a notification id; null for none asked, or one answered, closed or dismissed), whether
// the person dismissed it, which decides nothing (`dismissed`), and until when it holds the gate for
// the project manager first (`heldUntil`, null once asked). Null for none of these.
function validationOf(root) {
  const v = object(root, "validationQuestion");
  const settled = v?.answered === true || v?.closed === true;
  const dismissed = !settled && v?.dismissed === true;
  const question = settled || dismissed ? null : text(v, "notificationId");
  const heldUntil = v?.armed === true ? moment(v, "heldUntil") : null;
  return question || dismissed || heldUntil ? { question, dismissed, heldUntil } : null;
}

// One run file's text as a run, or null when it is not one: not JSON, or without an id.
export function runFrom(json, { surface, key = null, file = null } = {}) {
  let root;
  try { root = JSON.parse(json); } catch { return null; }
  const id = text(root, "id");
  if (!id?.trim()) return null;
  const status = text(root, "status") ?? "";
  return {
    id, surface, worktree: key,
    skillId: text(root, "skillId") ?? "",
    title: text(root, "title") ?? id,
    status,
    changeKind: text(root, "changeKind"),
    inProgress: lower(status) === "in_progress",
    startedAt: moment(root, "startedAt"),
    updatedAt: moment(root, "updatedAt"),
    stages: stagesOf(root),
    sessionIds: [...new Set((Array.isArray(root.sessionIds) ? root.sessionIds : []).filter((s) => typeof s === "string" && s.trim()))],
    trigger: text(root, "trigger"),
    schedule: text(root, "schedule"),
    repo: text(root, "repo"),
    runContext: object(root, "runContext"),
    approval: approvalOf(root),
    validation: validationOf(root),
    runIds: [id],
    files: file ? [{ surface, key, file }] : [],
  };
}

const namesAny = (run, sessions) => run.sessionIds.some((id) => sessions.has(lower(id)));
// A dashboard file in a clone's folder with no Backlog record beside it, naming sessions the clone has
// not run: the run of a worktree, which the dashboard kept under the clone.
const strayed = (run, known) => run.files.every((f) => f.surface === DASHBOARD) && run.sessionIds.length > 0 && !namesAny(run, known);
const gap = (a, b) => Math.abs(at(a.startedAt) - at(b.startedAt));

// Whether two files report one run: one skill, starts within WINDOW_MS, and the same session — or, in
// one worktree's folder, no session on either side.
function pairs(a, b) {
  if (a.surface === b.surface || a.skillId !== b.skillId || !a.startedAt || !b.startedAt || gap(a, b) > WINDOW_MS) return false;
  if (namesAny(a, new Set(b.sessionIds.map(lower)))) return true;
  return lower(a.worktree) === lower(b.worktree) && a.sessionIds.length === 0 && b.sessionIds.length === 0;
}

// `record` with what only `other` has. The run stays in the worktree Backlog's file names, which the
// flow gave it, and takes the gate decision made last, whichever file holds it.
function folded(record, other) {
  const named = [record, other].find((r) => r.surface === BACKLOG) ?? record;
  const later = other.approval && (!record.approval || at(other.approval.decidedAt) > at(record.approval.decidedAt));
  return {
    ...record,
    worktree: named.worktree,
    changeKind: record.changeKind?.trim() ? record.changeKind : other.changeKind,
    updatedAt: at(other.updatedAt) > at(record.updatedAt) ? other.updatedAt : record.updatedAt,
    stages: record.stages.length ? record.stages : other.stages,
    sessionIds: [...new Set([...record.sessionIds, ...other.sessionIds])],
    trigger: record.trigger ?? other.trigger,
    schedule: record.schedule ?? other.schedule,
    repo: record.repo ?? other.repo,
    approval: later ? other.approval : record.approval,
    validation: record.validation ?? other.validation,
    runIds: [...record.runIds, ...other.runIds],
    files: [...record.files, ...other.files],
  };
}

// The runs, each once however many surfaces reported it, the last updated first. Backlog's
// DeliveryRunMerging does the same; runContext alone is not folded there either.
export function mergeRuns(runs) {
  const ordered = [...runs].sort((a, b) => RANK[a.surface] - RANK[b.surface] || at(a.startedAt ?? a.updatedAt) - at(b.startedAt ?? b.updatedAt));
  const taken = new Set();
  const merged = [];
  for (const run of ordered) {
    if (taken.has(run)) continue;
    taken.add(run);
    const sameFolder = (r) => (lower(r.worktree) === lower(run.worktree) ? 0 : 1);
    const [partner] = ordered.filter((r) => !taken.has(r) && pairs(run, r)).sort((a, b) => sameFolder(a) - sameFolder(b) || gap(run, a) - gap(run, b));
    if (partner) taken.add(partner);
    merged.push(partner ? folded(run, partner) : run);
  }
  return merged.sort((a, b) => at(b.updatedAt) - at(a.updatedAt));
}

const hasEnded = (run) => ["done", "cancelled"].includes(lower(run?.status));

// The reader one mod holds. `files` is claude-files.js's { list, readText }, which answer [] and null
// for what they cannot read.
export class RunFiles {
  constructor({ files, exec, home, now = Date.now }) {
    this.files = files;
    this.exec = exec;
    this.root = `${slashed(home)}/.claude`;
    this.now = now;
    this.moved = null;
    this.movedFailedAt = null;
    this.ended = new Map();
    this.shared = new Map();
  }

  // The dashboard's moved state folder, or null. A mod has no environment, so node is asked: once,
  // or again ENDED_MS after it failed to answer.
  movedTo() {
    if (this.movedFailedAt !== null && this.now() - this.movedFailedAt >= ENDED_MS) {
      this.moved = null;
      this.movedFailedAt = null;
    }
    this.moved ??= (async () => {
      try {
        const out = await this.exec("node", ["-p", `process.env.${STATE_DIR} ? require("path").resolve(process.env.${STATE_DIR}) : ""`], { timeout: 10_000 });
        if (out?.code === 0) return slashed(out.stdout.trim()) || null;
      } catch {
        // Answered below, as a failing exit code is.
      }
      this.movedFailedAt = this.now();
      return null;
    })();
    return this.moved;
  }

  async read({ surface, key, file }) {
    const held = this.ended.get(file);
    if (held && this.now() - held.at < ENDED_MS) return held.run;
    const attempt = async () => {
      const json = await this.files.readText(file);
      return json === null ? null : runFrom(json, { surface, key, file });
    };
    // A second try: a read while the writer replaces the file fails or finds half of it.
    const run = (await attempt()) ?? (await attempt());
    if (hasEnded(run)) this.ended.set(file, { at: this.now(), run });
    else this.ended.delete(file);
    return run;
  }

  async folder(surface, key, folder) {
    for (const [file, held] of this.ended) if (this.now() - held.at >= ENDED_MS) this.ended.delete(file);
    const names = (await this.files.list(folder)).filter((name) => String(name).endsWith(".json"));
    const runs = [];
    for (const name of names) runs.push(await this.read({ surface, key, file: `${folder}/${name}` }));
    return runs.filter(Boolean);
  }

  // A worktree's runs one surface wrote, from every folder it may have filed them under.
  async filed(surface, worktree) {
    const runs = [];
    for (const name of folderKeys(worktree)) runs.push(...await this.folder(surface, folderKey(worktree), `${this.root}/${surface}/${name}/runs`));
    return runs;
  }

  async sharedFolder(key, folder) {
    const held = this.shared.get(folder);
    if (held && this.now() - held.at < SHARED_MS) return held.runs;
    const runs = await this.folder(DASHBOARD, key, folder);
    this.shared.set(folder, { at: this.now(), runs });
    return runs;
  }

  // A worktree's runs, the last updated first. The dashboard files a run under the folder it was
  // started in, so one of this worktree may be in its `clone`'s folder, or in the moved one, among
  // other worktrees' runs: from there only a run naming one of `sessions`, or one that is a file of
  // this worktree's own run too, belongs here.
  async list(worktree, { sessions = [], clone = null } = {}) {
    const key = folderKey(worktree);
    if (!key) return [];
    const wanted = new Set(sessions.filter(Boolean).map(lower));
    const moved = await this.movedTo();
    const own = await this.filed(BACKLOG, worktree);
    const cloneKey = folderKey(clone);
    const others = [];
    if (moved) others.push(...await this.sharedFolder(null, `${moved}/runs`));
    else {
      own.push(...await this.filed(DASHBOARD, worktree));
      if (cloneKey && lower(cloneKey) !== lower(key)) {
        for (const name of folderKeys(clone)) others.push(...await this.sharedFolder(cloneKey, `${this.root}/${DASHBOARD}/${name}/runs`));
      }
    }
    const known = new Set([...wanted, ...own.filter((r) => r.surface === BACKLOG).flatMap((r) => r.sessionIds.map(lower))]);
    // The shared folder may be held from SHARED_MS ago: this worktree's runs among it are read anew.
    const joined = [];
    for (const r of others) if (namesAny(r, known)) joined.push(await this.read(r.files[0]));
    const isClone = lower(cloneKey) === lower(key);
    return mergeRuns([...own, ...joined.filter(Boolean)])
      .filter((r) => namesAny(r, wanted) || (lower(r.worktree) === lower(key) && !(isClone && strayed(r, known))));
  }

  // The run a worktree holds under `runId`, by any id it is filed under; null for none.
  async find(worktree, runId, places) {
    return (await this.list(worktree, places)).find((r) => r.runIds.includes(runId)) ?? null;
  }

  // A run `list` answered, as its files hold it now; null when one of them cannot be read, so that a
  // half of the run never stands for it: the caller lists again.
  async again(run) {
    const runs = [];
    for (const place of run?.files ?? []) {
      this.ended.delete(place.file);
      runs.push(await this.read(place));
    }
    if (!runs.length || runs.includes(null)) return null;
    return runs.slice(1).reduce(folded, runs[0]);
  }
}
