---
name: perf-evidence
description: "Run the count tests and benchmarks this repository's quality scenarios name, and report per scenario the value measured against its budget, as evidence manifest items. Use when: a nightly or performance run measures the quality scenarios, a query-count or benchmark result must reach the trace, 'are we within budget', 'measure the quality scenarios'."
goal: "Measure the counts and benchmarks quality scenarios name: run every count and bench test a quality scenario's tests field links, and return one evidence manifest item of kind perf per link run — the scenario's chapter address as claim, the result file's path under the git worktree root, value as measured, budget as the most it may be, unit as what both count, outcome passed when value is within budget, failed when it is over, skipped with no value when the test did not run — in the version 1 shape devbook's evidence-manifest.schema.json fixes, and name every count or bench link no result answered."
---

# Perf Evidence

Measure what the quality scenarios promise. **Edit this file** — the runners, their output,
and where budgets live are yours; what comes back is fixed by the wrapper's goal and the
manifest shape in `.devbook/_tools/devbook-meta/evidence-manifest.schema.json`.

## Run

<!-- This seed reads .NET results: query-count tests through TRX, and BenchmarkDotNet through
     its JSON exporter. Replace either command for another runner, then delete this comment. -->

A quality scenario's `tests` carry `count:dotnet:<selector>` and `bench:dotnet:<selector>`
links; read them, with each scenario's address, from the graph
`node .devbook/_tools/devbook-meta/build.mjs --print` writes to standard output.

**Counts.** Each count test writes one line to its output, then asserts it:
`perf: <value> of <budget> <unit>`, as in `perf: 3 of 4 queries`.

```bash
dotnet test --filter "FullyQualifiedName~<selector>" --logger "trx;LogFilePrefix=<name>" --results-directory .evidence/perf
```

`<name>` is the test's own name. A prefix, unlike `LogFileName`, adds the framework and time to
the file name, so each selector's file is kept.

Read the line from the TRX `UnitTestResult` whose `testName` the selector names, under
`Output/StdOut`.

**Benchmarks.** The selector is the benchmark's full name, `<Namespace>.<Type>.<Method>`.

```bash
dotnet run -c Release --project <benchmarks project> -- --filter "<selector>*" --exporters fulljson --artifacts .evidence/perf/bench
```

Read `results/*-report-full.json`: the entry in `Benchmarks` whose `FullName` starts with the
selector, its `Statistics.Mean` in nanoseconds, converted to the budget's unit.

## Budgets

A count's budget is on its output line. A benchmark's is here — one row per selector:

| Selector | Budget | Unit |
| --- | --- | --- |

## Return

One manifest item per link run, paths relative to the worktree root:

| Field | Value |
| --- | --- |
| `claim` | the quality scenario's address, `<path>#<slug>` |
| `link` | the `tests` entry it answers, as the scenario writes it |
| `kind` | `perf` |
| `path` | the TRX or JSON file the value came from |
| `value`, `budget`, `unit` | as measured, and as the line or the table says |
| `outcome` | `passed` when `value` ≤ `budget`, `failed` when over, `skipped` with no `value` when the test did not run |

A build error is no result: say so and return no items. Then list every `count` or `bench`
link no result answered, and every benchmark with no budget row. Never write a chapter, and
never drop a value over budget.
