---
name: test-evidence
description: "Run this repository's tests and report, per test, the devbook chapter it proves, the level it proves it at, and whether it passed — as evidence manifest items. Use when: a flow's Build & Test phase runs the suites, recording a new test's failing run first, building the trace from chapters to test results, 'which chapters do the tests prove'."
goal: "Run the tests and say per test which chapter it proves, at which level, and whether it passed: return one evidence manifest item per test result — kind test, or red-run for a new test's deliberate failing run, the chapter address as claim, the result file's path under the git worktree root, outcome passed, failed, or skipped — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every tests link no result answered."
---

# Test Evidence

Run the suites and tie each result to the chapter that links it. **Edit this file** — the
runner, its result format, and where results land are yours; what comes back is fixed by the
wrapper's goal and the manifest shape in `.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Run

<!-- This seed runs .NET tests. Replace the command for another runner, then delete this comment. -->

```bash
dotnet test --logger "trx" --results-directory .evidence/tests
```

One TRX file per test project lands under `.evidence/tests/`, which is never committed: keep
`.evidence/` in `.gitignore`. A build error is no result:
say so and return no items. For a new test's failing run — red first, before the code that
makes it pass — run only that test into its own folder:

```bash
dotnet test --filter "FullyQualifiedName~<test>" --logger "trx;LogFilePrefix=<name>" --results-directory .evidence/red
```

`<name>` is the test's own name. A prefix, unlike `LogFileName`, adds the framework and time to
the file name, so a later run or another project never overwrites an earlier failing run.

## Map

Every chapter's `tests` field lists `<level>:<runner>:<selector>` links; read them from the
graph `node .devbook/_tools/devbook-meta/build.mjs --print` writes to standard output, which
carries each chapter's address and `tests` and writes nothing. For each
`dotnet` link, match its selector against each TRX `UnitTestResult`: a selector names a test
when it equals the result's fully qualified `testName` or is a namespace or class prefix of it
followed by a dot. A test no link names is reported once, never given a claim.

## Return

One manifest item per matched result, paths relative to the worktree root:

| Field | Value |
| --- | --- |
| `claim` | the chapter address that links the test, `<path>#<slug>` |
| `link` | the `tests` entry it answers, as the chapter writes it; not on a `red-run` |
| `kind` | `test`; `red-run` for the failing run above |
| `path` | the TRX file the result is in |
| `outcome` | TRX `Passed` → `passed`, `Failed` or `Error` → `failed`, `NotExecuted` → `skipped` |

Beside the items, say per claim the level its link names. Then list every `tests` link no
result answered — a link to a test that did not run or does not exist — one line each. Never
write a chapter, and never drop a failed result.
