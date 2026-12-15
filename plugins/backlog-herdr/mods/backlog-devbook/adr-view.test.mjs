// node --test adr-view.test.mjs — a decision or debt record read as the Adr artboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STEPS, bareTitle, contextLeadOf, decisionRowsOf, recordOf, statusFacts, touchesOf, trackLineOf, trackOf } from "./adr-view.js";
import { chapterOf } from "./devbook-source.js";
import { chapterDelivery } from "./delivery-state.js";

const meta = (lines = []) => ["```meta", ...lines, "```"].join("\n");
const record = ({ title = "ADR 0072: The Tasks pane groups by plan", head = [], status = "Accepted.", decision = "", context = "**A plan runs unattended.** It lands on the plan branch.\n\nMore." } = {}) =>
  [`# ${title}`, "", meta(head), "", "## Status", "", meta(), "", status, "", "## Context", "", meta(), "", context, "", "## Decision", "", meta(), "", decision].join("\n");

const ADR = ".devbook/arc42/adr/0072-the-tasks-pane-groups-by-plan.md";

test("a numbered file under adr/ or tdr/ is a record; a README or another chapter is not", () => {
  assert.deepEqual({ ...recordOf(ADR) }, { tag: "ADR", subject: "decision", number: "0072", scope: "Local" });
  assert.deepEqual({ ...recordOf(".devbook/arc42/adr/guidelines/0003-aspire.md") }, { tag: "ADR", subject: "decision", number: "0003", scope: "Org" });
  assert.deepEqual({ ...recordOf(".devbook/arc42/tdr/0002-no-home.md") }, { tag: "TDR", subject: "debt", number: "0002", scope: "Local" });
  assert.equal(recordOf(".devbook/arc42/adr/README.md"), null);
  assert.equal(recordOf(".devbook/arc42/09-architecture-decisions.md"), null);
  assert.equal(recordOf(".devbook/domain/work/0001-x.md"), null);
});

test("the title loses its ADR nnnn: prefix", () => {
  assert.equal(bareTitle("ADR 0072: The Tasks pane groups by plan"), "The Tasks pane groups by plan");
  assert.equal(bareTitle("TDR 0002: The conventions have no home"), "The conventions have no home");
  assert.equal(bareTitle("No prefix"), "No prefix");
});

test("the Status section yields built, the amendment, the pull requests and the plan", () => {
  const facts = statusFacts(record({
    status: "Accepted and built. The entries of the plan `+plan-first-tasks` built it on\n`plan/plan-first-tasks`, which merged into main in PR #2018 on 2026-11-25. The fixes\nfollow in PR #2089. The 2026-12-03 amendment of §1–§3, the rail always shown, lands with its code.",
  }));
  assert.equal(facts.word, "accepted");
  assert.equal(facts.built, true);
  assert.equal(facts.successor, null);
  assert.deepEqual(facts.pullRequests, ["2018", "2089"]);
  assert.deepEqual(facts.plans, ["plan-first-tasks"]);
  assert.match(facts.amendment, /^The 2026-12-03 amendment of §1–§3.*lands with its code\.$/);
});

test("not built is not built, and only a whole record superseded names a successor", () => {
  assert.equal(statusFacts(record({ status: "Proposed, not yet built." })).built, false);
  assert.equal(statusFacts(record({ status: "Accepted. Its last sentence is superseded by ADR 0056." })).successor, null);
  assert.equal(statusFacts(record({ status: "Accepted — supersedes the earlier choice." })).successor, null);
  assert.equal(statusFacts(record({ status: "Accepted and built. Superseded by ADR 0090 on 2026-12-01." })).successor, "0090");
  assert.equal(statusFacts(record({ status: "Decided. This decision was superseded by [ADR 0091](0091-x.md)." })).successor, "0091");
});

test("a dated amendment blockquote is history: it names pull requests, never the status", () => {
  const facts = statusFacts(record({ status: "Proposed.\n\n> **Amended 2026-11-19.** Built, and pull\n> request #1913 deleted its code." }));
  assert.equal(facts.word, "proposed");
  assert.equal(facts.built, false);
  assert.deepEqual(facts.pullRequests, ["1913"]);
});

test("to be built and built on are not built; a dated superseded still names its successor", () => {
  assert.equal(statusFacts(record({ status: "Accepted, to be built by the plan." })).built, false);
  assert.equal(statusFacts(record({ status: "Accepted; it is built on ADR 0038." })).built, false);
  assert.equal(statusFacts(record({ status: "Superseded, 2026-11-19, by local ADR 0057." })).successor, "0057");
  assert.equal(statusFacts(record({ status: "In progress since May." })).word, "in-progress");
  assert.equal(statusFacts(record({ status: "Proposed.\n\n> **Superseded, 2026-11-19, by\n> [ADR 0057](0057-x.md) (proposed).** Retired." })).successor, "0057");
});

test("pull requests survive an Oxford comma, and a +10 is no plan", () => {
  const facts = statusFacts(record({ status: "Accepted in PRs #1, #2, and #3, about +10 lines, by `+my-plan`." }));
  assert.deepEqual(facts.pullRequests, ["1", "2", "3"]);
  assert.deepEqual(facts.plans, ["my-plan"]);
});

test("an org record with no Status section reads its lead: inherited is decided", () => {
  const md = "# ADR 0003: Aspire\n\n```meta\nrelated: []\n```\n\nInherited from the organization's ADR 0003 (decided 2025-11-10).\n\n## Decision\n\nUse it.\n";
  const r = recordOf(".devbook/arc42/adr/guidelines/0003-aspire.md");
  assert.equal(STEPS[trackOf(r, statusFacts(md)).current], "Decided");
});

test("the track's step: superseded, then built, then the kept state, then the Status word", () => {
  const adr = recordOf(ADR);
  const tdr = recordOf(".devbook/arc42/tdr/0002-x.md");
  const step = (facts, state = null, r = adr) => STEPS[trackOf(r, facts, state).current];
  assert.equal(step({ successor: "0090", built: true }), "Superseded");
  assert.equal(step({ built: true }, "proposed"), "Built");
  assert.equal(step({ word: "accepted" }, "proposed"), "Proposed");
  assert.equal(step({ word: "proposed" }, "decided"), "Decided");
  assert.equal(step({ word: "accepted" }), "Decided");
  assert.equal(step({ word: "proposed" }), "Proposed");
  assert.equal(step({}), "Proposed");
  assert.equal(step({ word: "identified" }, "resolved", tdr), "Built");
  assert.equal(step({ word: "identified" }, "planned", tdr), "Decided");
  assert.equal(step({ word: "identified" }, null, tdr), "Proposed");
  assert.equal(trackOf(adr, {}, "declined").declined, true);
  assert.deepEqual(trackOf(adr, { built: true }).steps.map((s) => s.phase), ["done", "done", "now", "off"]);
});

test("the line under the track: date, Local or Org, plans, then pull requests", () => {
  const md = record({ head: ["date: 2026-12-03"], status: "Accepted and built by `+plan-first-tasks` in PR #2018." });
  const model = chapterOf(ADR, md);
  const facts = statusFacts(md);
  const line = trackLineOf(recordOf(ADR), model, facts, trackOf(recordOf(ADR), facts));
  assert.deepEqual(line.map((p) => p.text), ["Decided 2026-12-03", "Local", "+plan-first-tasks", "PR #2018"]);
});

const decision = "### 1. The rail always shows\n\n```meta\n```\n\nNo switch.\n\n### 2. The plan rail\n\n```meta\n```\n\nMoved.\n\n### 3. Rows\n\nMoved.";

test("decision rows are amending where the branch changes them, else built or planned", () => {
  const now = record({ decision: decision.replace("No switch.", "No switch, ever.") });
  const base = record({ decision });
  assert.deepEqual(decisionRowsOf(now, { base, changed: true, current: 2 }).map((r) => [r.n, r.title, r.mark]),
    [["1", "The rail always shows", "amending"], ["2", "The plan rail", "built"], ["3", "Rows", "built"]]);
  assert.deepEqual(decisionRowsOf(now, { base, changed: false, current: 1 }).map((r) => r.mark), ["planned", "planned", "planned"]);
  assert.deepEqual(decisionRowsOf(now, { base: null, changed: true, current: 0 }).map((r) => r.mark), ["amending", "amending", "amending"]);
  assert.deepEqual(decisionRowsOf(now, { base: undefined, changed: true, current: 0 }).map((r) => r.mark), ["planned", "planned", "planned"]);
  assert.deepEqual(decisionRowsOf(record({ decision: "Plain text, no subsections." })), []);
});

test("the context lead is the Context section's first paragraph, a debt record's The debt", () => {
  assert.equal(contextLeadOf(record()), "**A plan runs unattended.** It lands on the plan branch.");
  assert.equal(contextLeadOf("# TDR 0002: X\n\n## Status\n\nIdentified.\n\n## The debt\n\nNo home.\nAt all.\n\nMore."), "No home.\nAt all.");
  assert.equal(contextLeadOf("# X\n\n## Status\n\nA."), "");
});

test("touches: c4 and c4-touches, the domain chapters with built/total, builds on and cited by", () => {
  const req = ".devbook/domain/work/requirements.task.md";
  const reqMd = "# Requirements\n\n## Plans view\n\n### Requirement: One\n\n```meta\ntests: [A]\n```\n\n### Requirement: Two\n\nText.\n";
  const adr = record({ head: [
    "c4: [backlog.desktop.work]", "c4-touches: [backlog.mobile]",
    `related: ["${req}#plans-view", ".devbook/arc42/adr/0038-queue.md", ".devbook/design/color-scheme.md#tones", "${req}#plans-view"]`,
  ] });
  const citing = record({ title: "ADR 0073: Redrawn", head: [`related: ["${ADR}#decision"]`] });
  const models = [
    chapterOf(ADR, adr),
    chapterOf(req, reqMd),
    chapterOf(".devbook/arc42/adr/0038-queue.md", record({ title: "ADR 0038: Queue" })),
    chapterOf(".devbook/arc42/adr/0073-redrawn.md", citing),
  ];
  const delivery = new Map([[req, chapterDelivery(req, reqMd)]]);
  const t = touchesOf(models[0], { models, delivery });
  assert.deepEqual(t.c4, ["backlog.desktop.work"]);
  assert.deepEqual(t.c4Touches, ["backlog.mobile"]);
  assert.deepEqual(t.chapters.map((c) => [c.label, c.path, c.counts]), [["REQ Task › Plans view", req, { built: 1, total: 2 }]]);
  assert.deepEqual(t.buildsOn.map((b) => [b.label, b.path]), [["0038", ".devbook/arc42/adr/0038-queue.md"]]);
  assert.deepEqual(t.citedBy.map((b) => b.label), ["0073"]);
});
