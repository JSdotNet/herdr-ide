---
name: pr-evidence
description: "Write a pull request's Evidence section from the run's evidence manifest — the trace rows the change touched, before and after with their tiers, the red run, the depth reached, and the frames a reviewer opens — pinned to the evidence commit. Use when: a flow writes or refreshes a pull request description, pr-body fills its Evidence section, 'put the evidence in the PR'."
goal: "Give the pull request an Evidence section a reviewer reads in a minute, from the run's evidence manifest alone: the trace rows of the chapters the change touched, a before and an after each with its tier, the red run, and the depth the run reached; at most six images inline, a failed frame first, each pinned to a commit on the evidence branch, and every other item linked; without a feature evidence branch, text and the manifest's CI artifact link instead of images; never a file the manifest does not list; and every piece of evidence that does not exist written as missing."
---

# PR Evidence

Turn the manifest into the pull request's `## Evidence`. **Edit this file** — the layout and the
URLs are yours; what comes back is fixed by the wrapper's goal and
`.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Read

1. **The manifest** `publish-evidence` returned for this run's head commit — else the local one
   under `.evidence/publish/<short-sha>/manifest.json`. None: write the section from the
   build and test output alone, tier `B` or `A`, and say no manifest was written.
2. **The trace**, `trace.json` beside the manifest. Without a `base` in it, write it:
   `node .devbook/_tools/devbook-meta/build.mjs --check --results <manifest> --base
   origin/<target-branch>`. Keep the rows with a `change` — `added`, `changed`, `test` — and
   its `removed` list; never work the rows out from the diff yourself.
3. **Where a file opens.** An evidence commit `<COMMIT>` on `evidence/<branch-slug>`:
   `https://github.com/<owner>/<repo>/blob/<COMMIT>/<short-sha>/<path>`, `?raw=true` for an
   image shown inline. Only the manifest's `artifact`: that URL, no images. Neither: the
   worktree path, said once to be local.

## Write

```markdown
## Evidence

Depth: <depth> — <what ran, or why nothing did>. Manifest: <link>.

| Chapter | Change | Expected | Linked | Result | Proof | Flag |
| --- | --- | --- | --- | --- | --- | --- |
<the marked trace rows>

Removed, no proof owed: <each `removed` chapter, or none>

**Before** (<tier>): <the red-run item, or the failing frame> — <link>
**After** (<tier>): <the passing test or the after frame> — <link>

![<claim> · <outcome>](<pinned raw URL>)
…
Also: <every other item, one link each>
```

- Tiers per `pr-body`: `S` a screenshot, `A` a test run, `B` a build or check.
- Images: `screenshot` items and a `journey`'s shots, at most six — every `failed` one first,
  then the `after` frame of each touched claim. Video, log, and the rest are links.
- A red run never recorded, a marked row with no result, a claim with no frame: write the
  line with `missing` and the reason.

## Return

The Markdown section, and the manifest path it was written from.
