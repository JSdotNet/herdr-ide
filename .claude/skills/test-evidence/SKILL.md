---
name: test-evidence
description: "Run this repository's tests and report, per test, the devbook chapter it proves, the level it proves it at, and whether it passed — as evidence manifest items. Use when: a flow's Build & Test phase runs the suites, recording a new test's failing run first, building the trace from chapters to test results, 'which chapters do the tests prove'."
---

**Goal, fixed by devbook:** Run the tests and say per test which chapter it proves, at which level, and whether it passed: return one evidence manifest item per test result — kind test, or red-run for a new test's deliberate failing run, the chapter address as claim, the result file's path under the git worktree root, outcome passed, failed, or skipped — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every tests link no result answered.

Read `.agents/skills/test-evidence.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
