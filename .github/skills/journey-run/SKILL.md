---
name: journey-run
description: "Walk this repository's journeys through its e2e suite and record, per journey, each part's outcome and each screenshot label's PNG in run.json beside its scenarios file — and return them as evidence manifest items. Use when: devbook:scenario-run runs journeys, proving a journey, refreshing a stale run or missing screenshots, 'run the journeys'."
---

**Goal, fixed by devbook:** Walk each journey and record its parts, outcomes and shots: for every journey the run covered whole, write run.json version 3 — exactly as .devbook/_tools/scenarios/README.md under The run fixes it — and one PNG per shot: label into the journey's run folder beside its scenarios file, writing nothing for a filtered run or one that executed none of its parts; and return one evidence manifest item of kind journey per run.json written and one of kind screenshot per PNG it took, each claiming the journey's address, in the version 1 shape devbook's evidence-manifest.schema.json fixes.

Read `.agents/skills/journey-run.md` and follow it. It is this repository's own procedure; where it
and the goal above disagree, the procedure is what needs fixing.
