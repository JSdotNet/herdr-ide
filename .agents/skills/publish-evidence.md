---
name: publish-evidence
description: "Publish every evidence file a run produced — captures, journey runs and shots, test results — where a reviewer can open it after the worktree is gone, pinned to the commit it proves, and write the run's evidence manifest. Use when: a flow's Verify phase has finished capture and journeys, the nightly build publishes evidence/main, 'publish the evidence', a pull request needs links to its screenshots."
goal: "Put every evidence file a run produced where a reviewer can open it after the worktree is gone, pinned to the commit it proves, and write the manifest: one manifest.json in the version 1 shape devbook's evidence-manifest.schema.json fixes, beside the files it lists, every item naming its kind, its path relative to the manifest, and its outcome, and a claim wherever the producing procedure named one; read nothing from outside the git worktree root; and when publishing fails, leave the files at their local paths and say that they are local and why."
---

# Publish Evidence

Copy a run's evidence out of the worktree and index it. **Edit this file** — where evidence goes,
how long it stays, and the commands are yours; what comes back is fixed by the wrapper's goal
and `.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Where it goes

| The run | Destination | Kept |
| --- | --- | --- |
| The nightly build of the default branch | the orphan branch `evidence/main` | the latest run only: each push replaces the branch with one new commit |
| A feature branch, `policy["evidence.featureBranch"]` `true` in `.devbook/config.json` | the orphan branch `evidence/<branch-slug>`, one folder per commit | until its pull request merges or closes, when the workflow below deletes it |
| A feature branch in CI, the policy absent or `false` | a CI artifact; the manifest's `artifact` is its URL | the CI's artifact retention |
| A feature branch on a person's machine, the policy absent or `false` | nowhere: the files stay local | until the worktree goes — say so |

`<branch-slug>` is the branch name lowercased, every run of characters other than `a-z0-9` one
`-`, trimmed of `-`: `claude/guest-checkout` is `claude-guest-checkout`. No evidence branch is
ever merged, and nothing here is committed to a code branch.

## Assemble

One folder per run, `.evidence/publish/<short-sha>/`, `<short-sha>` the commit the run
proved (`git rev-parse --short HEAD`, the tree clean). Copy in what the run's procedures
returned — never a file outside the worktree root:

```
<short-sha>/
├─ manifest.json
├─ capture/        capture's checkpoints and failures, their names kept
├─ journeys/       each <scenarios file without .md>/<journey>/ folder journey-run wrote, path kept
└─ tests/          test-evidence's result files, red/ beside them
```

Write `manifest.json`: `branch`, `commit` (full or short), `ranAt` (the run's start), `depth`
(the depth Verify ran), and one item per file — the items `test-evidence` and `journey-run`
returned and one per capture entry, `path` rewritten relative to the folder. A capture entry
may arrive with a `claim`, the address of the chapter it shows, and a `role`: its item keeps
both. An entry without a `claim` is published without one. Then validate the manifest; an
invalid one is a failed publish:

```bash
node .devbook/_tools/devbook-meta/evidence-manifest.mjs .evidence/publish/<short-sha>/manifest.json
```

Then run the check on it, which writes `trace.md` and `trace.json` beside it; they publish with
the run. On a feature branch, pass `--base` with the branch the pull request targets, so each
row the change added or touched is marked and the rules it removed are listed:

```bash
node .devbook/_tools/devbook-meta/build.mjs --check --results .evidence/publish/<short-sha>/manifest.json --base origin/<target-branch>
```

The nightly workflow below runs it without `--base`, and a blocking flag fails the job after the
push.

## Publish to a branch

Builds the commit from the folder through a scratch index, so the code checkout is never
switched. `REF` is `evidence/main` or `evidence/<branch-slug>`; `REPLACE=1` for `evidence/main`.

```bash
set -euo pipefail
SHA=$(git rev-parse --short HEAD); DIR=.evidence/publish
export GIT_INDEX_FILE=$(mktemp); rm -f "$GIT_INDEX_FILE"
PARENT=""
if [ -z "${REPLACE:-}" ] && git fetch -q origin "$REF" 2>/dev/null; then
  PARENT=$(git rev-parse FETCH_HEAD); git read-tree "$PARENT"
fi
git --work-tree="$DIR" add -f -- "$SHA"
TREE=$(git write-tree)
COMMIT=$(git commit-tree "$TREE" ${PARENT:+-p "$PARENT"} -m "evidence: $SHA")
git push ${REPLACE:+--force} origin "$COMMIT:refs/heads/$REF"
rm -f "$GIT_INDEX_FILE"
echo "$COMMIT"
```

A file is then `https://github.com/<owner>/<repo>/blob/<COMMIT>/<short-sha>/<path>`, pinned by the
evidence commit; append `?raw=true` for an image a pull request shows inline.

## Publish to a CI artifact

Upload the run folder as one artifact named `evidence-<short-sha>` — on GitHub Actions,
`actions/upload-artifact` and its `artifact-url` output — then set that URL as the manifest's
`artifact` and upload `manifest.json` again as `evidence-manifest-<short-sha>`.

## Journey runs

With this procedure adopted, a journey's run folder is published, never committed. Keep the run
folders out of git, once, in the commit that adopts it:

```bash
printf '%s\n' '.devbook/domain/**/scenarios/*/' '.devbook/domain/**/scenarios.*/*/' >> .gitignore
git rm -r -q --cached --ignore-unmatch -- ':(glob).devbook/domain/**/scenarios/*/**' ':(glob).devbook/domain/**/scenarios.*/*/**'
```

## The workflow

<!-- Copy this block to .github/workflows/evidence.yml and replace the "Produce the evidence"
     step with the commands that run your suites and write .evidence/publish/<short-sha>/
     with its manifest. Then delete this comment. -->

```yaml
name: evidence
on:
  schedule: [{ cron: "17 3 * * *" }]
  workflow_dispatch:
  pull_request:
    types: [closed]
permissions:
  contents: write
jobs:
  nightly:
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { ref: "${{ github.event.repository.default_branch }}", fetch-depth: 0 }
      - name: Produce the evidence
        run: echo "Replace with the commands that write .evidence/publish/<short-sha>/" && exit 1
      - name: Publish to evidence/main
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          SHA=$(git rev-parse --short HEAD); RUN=".evidence/publish/$SHA"
          node .devbook/_tools/devbook-meta/evidence-manifest.mjs "$RUN/manifest.json"
          # The trace lands beside the manifest; a blocking flag fails the job after the push.
          CHECK=0
          node .devbook/_tools/devbook-meta/build.mjs --check --results "$RUN/manifest.json" || CHECK=$?
          if [ -f "$RUN/trace.md" ]; then cat "$RUN/trace.md" >> "$GITHUB_STEP_SUMMARY"; fi
          export GIT_INDEX_FILE=$(mktemp); rm -f "$GIT_INDEX_FILE"
          git --work-tree=.evidence/publish add -f -- "$SHA"
          COMMIT=$(git commit-tree "$(git write-tree)" -m "evidence: $SHA")
          git push --force origin "$COMMIT:refs/heads/evidence/main"
          exit "$CHECK"
  cleanup:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: read
    steps:
      - name: Delete the pull request's evidence branch
        if: github.event_name == 'pull_request'
        env:
          GH_TOKEN: ${{ github.token }}
          HEAD_REF: ${{ github.event.pull_request.head.ref }}
        run: |
          SLUG=$(printf '%s' "$HEAD_REF" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g')
          gh api -X DELETE "repos/${{ github.repository }}/git/refs/heads/evidence/$SLUG" || echo "no evidence/$SLUG"
      # A pull request merged with the workflow token sends no `closed` event, so the
      # nightly run deletes what the step above never saw.
      - name: Delete the evidence branches closed pull requests left
        if: github.event_name != 'pull_request'
        env:
          GH_TOKEN: ${{ github.token }}
          REPOSITORY: ${{ github.repository }}
        run: |
          slugs() { tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g'; }
          # Both lists are read whole first: a failed read stops the step before any deletion.
          REFS=$(gh api --paginate "repos/$REPOSITORY/git/matching-refs/heads/" --jq '.[].ref | ltrimstr("refs/heads/")')
          CLOSED=$(gh pr list --repo "$REPOSITORY" --state closed --search "sort:updated-desc" --limit 500 --json headRefName,isCrossRepository --jq '.[] | select(.isCrossRepository | not) | .headRefName')
          CLOSED=$(printf '%s\n' "$CLOSED" | slugs)
          # A branch that still exists keeps its evidence: its name may be in use again.
          LIVE=$(printf '%s\n' "$REFS" | sed '/^evidence\//d' | slugs)
          for SLUG in $(printf '%s\n' "$REFS" | sed -n 's|^evidence/||p'); do
            [ "$SLUG" != main ] || continue
            printf '%s\n' "$CLOSED" | grep -qxF -- "$SLUG" || continue
            if printf '%s\n' "$LIVE" | grep -qxF -- "$SLUG"; then continue; fi
            echo "deleting evidence/$SLUG"
            gh api -X DELETE "repos/$REPOSITORY/git/refs/heads/evidence/$SLUG" || echo "::warning::could not delete evidence/$SLUG"
          done
```

## Return

The manifest's path, and where each file now opens: the evidence commit and its URL prefix, the
artifact URL, or — when nothing was published — the local folder and the reason. A push or an
upload that failed is that reason: leave the folder in place, report every item at its local
path, and never call a local file published.
