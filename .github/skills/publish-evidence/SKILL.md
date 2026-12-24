---
name: publish-evidence
description: "Publish every evidence file a run produced — captures, journey runs and shots, test results — where a reviewer can open it after the worktree is gone, pinned to the commit it proves, and write the run's evidence manifest. Use when: a flow's Verify phase has finished capture and journeys, the nightly build publishes evidence/main, 'publish the evidence', a pull request needs links to its screenshots."
---

**Goal, fixed by devbook:** Put every evidence file a run produced where a reviewer can open it after the worktree is gone, pinned to the commit it proves, and write the manifest: one manifest.json in the version 1 shape devbook's evidence-manifest.schema.json fixes, beside the files it lists, every item naming its kind, its path relative to the manifest, and its outcome, and a claim wherever the producing procedure named one; read nothing from outside the git worktree root; and when publishing fails, leave the files at their local paths and say that they are local and why.

Read `.agents/skills/publish-evidence.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
