// What gates.mjs concludes about a run at Personal Validation, free of files and processes so
// tests/gates.test.mjs can hold it. Every check names why it fails; what cannot be told fails too, since
// the person then decides. See ADR 0008.

import { checksOf } from "./decide.mjs";
import { heldForPerson } from "./held-gates.mjs";

export const ALWAYS_PROTECTED = Object.freeze([".devbook/config.json", ".github/workflows/**", "LICENSE", "LICENSE.*", "infra/**", "**/*.bicep"]);
const DEVBOOK = ".devbook/**";
const SPECS = Object.freeze([".devbook/domain/**/requirements*.md", ".devbook/domain/**/*invariants*.md"]);

const isText = (value) => typeof value === "string" && value.trim() !== "";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

// Without a last `/**`: a folder that is itself the changed entry, as a submodule or a link is, counts too.
const cleaned = (glob) => glob.trim().replace(/\\/g, "/").replace(/^(?:\.?\/)+/, "").replace(/\/+$/, "").replace(/(?<=[^/])(?:\/\*\*)+$/, "");
const TOKENS = /\*\*\/|\*\*|\*|\?|[^*?]+/g;
const PATTERNS = { "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" };
const patternOf = (glob) => cleaned(glob).match(TOKENS)?.map((t) => PATTERNS[t] ?? t.replace(/[.+^${}()|[\]\\]/g, "\\$&")).join("") ?? "";

// Whether a glob names a path or a folder above it: `**` any depth, `*` and `?` within one name.
export const globMatches = (glob, file, { exact = false } = {}) => new RegExp(`^${patternOf(glob)}(?:/.*)?$`, exact ? "s" : "is").test(file);

const isReadable = (glob) => cleaned(glob) !== "" && !/^!|[{}[\]]/.test(cleaned(glob));

// Why the changed `files` are the person's to approve; null files could not be read.
export function pathFailures(files, protectedPaths) {
  if (!files) return ["The change's files could not be read, so a protected path cannot be ruled out."];
  if (files.length === 0) return ["The branch changes no file."];
  const failures = protectedPaths.filter((glob) => !isReadable(glob)).map((glob) => `The protected path ${glob} is no glob this check reads: use *, ** and ? only.`);
  const guarded = [...ALWAYS_PROTECTED, ...protectedPaths.filter(isReadable)];
  for (const file of files) {
    if (guarded.some((glob) => globMatches(glob, file))) failures.push(`It changes the protected path ${file}.`);
    else if (globMatches(DEVBOOK, file) && !SPECS.some((glob) => globMatches(glob, file, { exact: true }))) failures.push(`It changes ${file}, a devbook file that is no requirement or invariant.`);
  }
  return failures;
}

// ---------------------------------------------------------------------------
// The build
// ---------------------------------------------------------------------------

const DONE = Object.freeze([["phase-review", "Review", "clean"], ["phase-build-test", "Build & Test", "green"], ["phase-verify", "Verify", "passed"]]);

// The last outcome of a phase since the code was last changed, or null.
export function lastOutcome(run, phase) {
  const built = run.outcomes.findLastIndex((o) => o.phase === "phase-implement");
  return run.outcomes.slice(built + 1).findLast((o) => o.phase === phase) ?? null;
}

// Why a pull request's checks are not green. `soon`: they may still become so. A job that was skipped
// proves nothing, so one has to have succeeded.
export function checkFailures(pr) {
  const { state, failing, pending } = checksOf(pr.statusCheckRollup);
  const ran = (pr.statusCheckRollup ?? []).some((c) => (c.conclusion || c.state) === "SUCCESS");
  if (state === "green" && ran) return { failures: [], soon: null };
  const said = { failing: `fail: ${failing.join(", ")}`, pending: `still run: ${pending.join(", ")}`, none: "are not there", green: "were all skipped" }[state];
  return { failures: [`The checks of pull request ${pr.number} ${said}.`], soon: { pending: "always", none: "handover" }[state] ?? null };
}

const BAD = Object.freeze({ "phase-review": "blockers", "phase-build-test": "red", "phase-verify": "failed", "phase-ready": "missing" });

// Why the run's own steps speak against it, whatever a pull request's checks say.
export const stepFailures = (run) => Object.entries(BAD).filter(([phase, bad]) => lastOutcome(run, phase)?.outcome === bad)
  .map(([phase, bad]) => `The run's last ${phase.slice(6)} step ended ${bad}.`);

// Why the build does not count as good without a pull request, by the run's own steps.
export function buildFailures(run) {
  return DONE.map(([phase, name, wanted]) => [name, wanted, lastOutcome(run, phase)?.outcome ?? "not run"])
      .filter(([, wanted, outcome]) => outcome !== wanted).map(([name, wanted, outcome]) => `${name} ended ${outcome}, not ${wanted}, and there is no pull request.`);
}

// ---------------------------------------------------------------------------
// The proof
// ---------------------------------------------------------------------------

const textsIn = (value) => {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : [];
};

// The trace.json paths the run's latest Spec Check names, as it wrote them.
export function namedTraces(run) {
  const texts = textsIn(lastOutcome(run, "phase-spec-check")?.output);
  // A text that is a path as a whole may hold spaces.
  return [...new Set(texts.flatMap((t) => (/^[^\r\n]*[\\/]trace\.json$/.test(t.trim()) ? [t.trim()] : []).concat(t.match(/[^\s`'"()<>[\]*=]*trace\.json\b/g) ?? [])))];
}

const isSameCommit = (a, b) => isText(a) && isText(b) && Math.min(a.length, b.length) >= 7 && (a.startsWith(b) || b.startsWith(a));
const branchOf = (ref) => String(ref ?? "").replace(/^(?:refs\/remotes\/)?origin\//, "");

// The specs the run's own trace marks, and why they prove nothing or not enough. The trace counts at the
// head commit, or at the one under it: Spec Check runs before its own edits are committed.
export function proofOf(trace, { branch, head, parent, base }) {
  const none = (why) => ({ failures: [why], marked: [], removed: [] });
  if (!trace || !Array.isArray(trace.rows)) return none("Spec Check left no single trace.json that can be read, so nothing proves the specs it touched.");
  if (!isText(branch) || trace.branch !== branch) return none(`The trace is of branch ${trace.branch ?? "unknown"}, not ${branch || "the run's"}.`);
  if (!isSameCommit(trace.commit, head) && !isSameCommit(trace.commit, parent)) return none(`The trace is of commit ${trace.commit ?? "unknown"}, not of the head commit or the one under it.`);
  if (!trace.base || branchOf(trace.base.ref) !== base) return none(`The trace is not marked against ${base ?? "the branch the run targets"}, so the specs it touched are unknown.`);
  const marked = trace.rows.filter((row) => row?.change);
  const failures = marked.flatMap((row) => {
    const errors = (Array.isArray(row.flags) ? row.flags : []).filter((f) => f?.severity === "error").map((f) => f.flag);
    if (row.result !== "passed") return [`The spec ${row.chapter} reads ${row.result ?? "no result"}, not passed.`];
    return errors.length ? [`The spec ${row.chapter} is flagged: ${errors.join(", ")}.`] : [];
  });
  return { failures, marked, removed: Array.isArray(trace.removed) ? trace.removed : [] };
}

// Why only a person can approve this run, whatever its change.
export function runFailures(run) {
  const held = heldForPerson(run);
  return [...(run.flow === "flow-code" ? [] : [`It is a ${run.flow} run, which has no code to show.`]), ...(held ? [held] : [])];
}

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

// The JSON object of a judge's answer, taken out of a code fence when it stands in one; null for none.
export function judgeFrom(text) {
  try {
    const judge = JSON.parse(/^\s*```\w*\s*\n([\s\S]*?)\n\s*```\s*$/.exec(text)?.[1] ?? text);
    return judge && typeof judge === "object" && !Array.isArray(judge) ? judge : null;
  } catch {
    return null;
  }
}

// Why a judge's answer carries no approval of this run at this commit: [] when it does.
export function judgeRefusals(judge, { run, head }) {
  if (!judge) return ["No judge answered."];
  if (judge.run !== run || judge.head !== head) return [`The judge's answer is about run ${judge.run} at ${judge.head}, not about this run at ${head}.`];
  const found = [
    [judge.scope === true, "The judge did not find the change inside its scope and acceptance criteria."],
    [judge.evidence === true, "The judge did not find the evidence complete."],
    [judge.approve === true, "The judge did not approve."],
    [isText(judge.settledBy), "The judge named nothing that settled it."],
    [isText(judge.provider) && isText(judge.model), "The judge did not say which provider and model it ran on."],
  ].filter(([holds]) => !holds).map(([, why]) => why);
  return found.length ? [...found, ...(Array.isArray(judge.reasons) ? judge.reasons.filter(isText) : [])] : [];
}
