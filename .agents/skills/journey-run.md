---
name: journey-run
description: "Walk this repository's journeys through its e2e suite and record, per journey, each part's outcome and each screenshot label's PNG in run.json beside its scenarios file — and return them as evidence manifest items. Use when: devbook:scenario-run runs journeys, proving a journey, refreshing a stale run or missing screenshots, 'run the journeys'."
goal: "Walk each journey and record its parts, outcomes and shots: for every journey the run covered whole, write run.json version 3 — exactly as .devbook/_tools/scenarios/README.md under The run fixes it — and one PNG per shot: label into the journey's run folder beside its scenarios file, writing nothing for a filtered run or one that executed none of its parts; and return one evidence manifest item of kind journey per run.json written and one of kind screenshot per PNG it took, each claiming the journey's address, in the version 1 shape devbook's evidence-manifest.schema.json fixes."
---

# Journey Run

Walk the journeys and write what each part did. **Edit this file** — the suite, its runner, and
how a spec is found are yours; what `run.json` holds and what comes back are fixed by the
wrapper's goal, `.devbook/_tools/scenarios/README.md`, and
`.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Run

<!-- This seed runs a Playwright Test suite through devbook's reporter. devbook ships another for
     an xUnit v3 suite on Microsoft.Playwright, which devbook:init offers. For any other runner,
     replace this section with its command and have it write the same run.json and PNGs: a Node
     step may call writeRun from .devbook/_tools/scenarios/report.mjs, any other writes the file
     itself. Then delete this comment. -->

`playwright.config.ts` lists `.devbook/_tools/scenarios/report.mjs` as a reporter; without it
nothing is written, so stop and say so. The specs are those whose `// scenario:` header names a
journey asked for — every such spec when all were asked for.

```bash
npx playwright test <spec files>
```

No `--grep`, `.only`, or line filter: a filtered run writes nothing, by design. Each journey
runs under its own `profile`; leave `SCENARIO_PROFILE` unset unless the caller asked for one
profile across every journey.

## Return

Read each `<scenarios file without .md>/<journey>/run.json` the run wrote. One manifest item per
journey and per PNG, paths relative to the worktree root:

| Item | `claim` | `kind` | `path` | `outcome` |
| --- | --- | --- | --- | --- |
| The run | the journey's address, `<scenarios file>#<journey>` | `journey` | its `run.json` | `failed` when a part failed, `skipped` when none failed and one is `not-run`, else `passed` |
| A label this run took | the same | `screenshot` | the label's PNG | `captured` |
| A failed part's `failureShot` | the same | `screenshot` | `fail.<part>.png` | `failed` |

A label whose shot carries an earlier `ranAt` than the run's was not taken this time: leave it
out. Name every journey asked for that has no `run.json` from this run, one line each. Never
edit a journey, a spec, a `run.json`, or a PNG by hand.
