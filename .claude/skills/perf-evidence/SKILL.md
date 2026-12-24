---
name: perf-evidence
description: "Run the count tests and benchmarks this repository's quality scenarios name, and report per scenario the value measured against its budget, as evidence manifest items. Use when: a nightly or performance run measures the quality scenarios, a query-count or benchmark result must reach the trace, 'are we within budget', 'measure the quality scenarios'."
---

**Goal, fixed by devbook:** Measure the counts and benchmarks quality scenarios name: run every count and bench test a quality scenario's tests field links, and return one evidence manifest item of kind perf per link run — the scenario's chapter address as claim, the result file's path under the git worktree root, value as measured, budget as the most it may be, unit as what both count, outcome passed when value is within budget, failed when it is over, skipped with no value when the test did not run — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every count or bench link no result answered.

Read `.agents/skills/perf-evidence.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
