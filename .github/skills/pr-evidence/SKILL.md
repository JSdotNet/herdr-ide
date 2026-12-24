---
name: pr-evidence
description: "Write a pull request's Evidence section from the run's evidence manifest — the trace rows the change touched, before and after with their tiers, the red run, the depth reached, and the frames a reviewer opens — pinned to the evidence commit. Use when: a flow writes or refreshes a pull request description, pr-body fills its Evidence section, 'put the evidence in the PR'."
---

**Goal, fixed by devbook:** Give the pull request an Evidence section a reviewer reads in a minute, from the run's evidence manifest alone: the trace rows of the chapters the change touched, a before and an after each with its tier, the red run, and the depth the run reached; at most six images inline, a failed frame first, each pinned to a commit on the evidence branch, and every other item linked; without a feature evidence branch, text and the manifest's CI artifact link instead of images; never a file the manifest does not list; and every piece of evidence that does not exist written as missing.

Read `.agents/skills/pr-evidence.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
