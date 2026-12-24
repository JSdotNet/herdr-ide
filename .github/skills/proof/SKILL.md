---
name: proof
description: "Show that each proving test in this repository fails when the claim it proves is switched off, and report a verdict per chapter or rule — PROVEN, VACUOUS, MISWIRED, or INCONCLUSIVE — as evidence manifest items. Use when: a nightly or guarded run proves the invariants, a test may be vacuous, 'would this test fail without the rule', 'prove the rules'."
---

**Goal, fixed by devbook:** Show each proving test fails without its claim: run every proving test twice, its claim on and then switched off, and return one evidence manifest item of kind proof per claim — the chapter address, or rule:<id> where only the rule id is known, as claim; the proof report's path under the git worktree root; verdict PROVEN when every proving test passed with the claim on and failed on an assertion with it off, VACUOUS when one passed with it off, MISWIRED when one failed with it off but never reached the claim, INCONCLUSIVE when one failed with it off on anything but an assertion; outcome passed for PROVEN and failed otherwise — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every claim whose test failed with the claim on, which has no verdict.

Read `.agents/skills/proof.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
