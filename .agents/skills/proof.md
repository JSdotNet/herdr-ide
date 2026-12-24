---
name: proof
description: "Show that each proving test in this repository fails when the claim it proves is switched off, and report a verdict per chapter or rule — PROVEN, VACUOUS, MISWIRED, or INCONCLUSIVE — as evidence manifest items. Use when: a nightly or guarded run proves the invariants, a test may be vacuous, 'would this test fail without the rule', 'prove the rules'."
goal: "Show each proving test fails without its claim: run every proving test twice, its claim on and then switched off, and return one evidence manifest item of kind proof per claim — the chapter address, or rule:<id> where only the rule id is known, as claim; the proof report's path under the git worktree root; verdict PROVEN when every proving test passed with the claim on and failed on an assertion with it off, VACUOUS when one passed with it off, MISWIRED when one failed with it off but never reached the claim, INCONCLUSIVE when one failed with it off on anything but an assertion; outcome passed for PROVEN and failed otherwise — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every claim whose test failed with the claim on, which has no verdict."
---

# Proof

Prove each test can fail. **Edit this file** — how a claim is switched off, and by what, is
yours; what comes back is fixed by the wrapper's goal and the manifest shape in
`.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Run

<!-- devbook seeds no recipe here: switching a claim off depends on how the code names its
     rules. Write the command that runs each proving test with its claim on and off and writes
     a report — a rules package's proof run, or a mutation tool's run limited to the code at each
     invariant's Enforced at: line — then delete this comment. Until then, say that no proof ran. -->

No recipe yet: return no items, and say the proof did not run.

## Map

A claim is an invariant chapter. Read each chapter's address, `rule`, and `tests` from the
graph `node .devbook/_tools/devbook-meta/build.mjs --print` writes to standard output. A report
entry keyed by a rule id belongs to the chapter whose `rule` names it; one no chapter names is
claimed as `rule:<id>`.

## Return

One manifest item per claim, paths relative to the worktree root:

| Field | Value |
| --- | --- |
| `claim` | the chapter address, `<path>#<slug>`, or `rule:<id>` |
| `kind` | `proof` |
| `path` | the report the run wrote |
| `verdict` | the weakest verdict across the claim's proving tests: `VACUOUS`, then `MISWIRED`, then `INCONCLUSIVE`, then `PROVEN` |
| `outcome` | `passed` for `PROVEN`, `failed` for the rest |

Beside the items, name the test behind every verdict but `PROVEN`. Then list every claim whose
test failed with the claim on — an ordinary red test, `test-evidence`'s to report — and every
chapter with a `rule` no run reached. Never write a chapter.
