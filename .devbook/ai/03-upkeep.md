# Upkeep

```meta
rating: trial
type: stage
related: [.devbook/architecture/adr/0002-error-reporting.md]
```

What runs on a schedule, and what is done with the faults it finds.

## Scheduled Upkeep

```meta
rating: trial
type: workflow
layer: [upkeep]
evidence: partial
depends-on: [.devbook/tech/tooling.md#delivery-schedule]
date: 2026-12-24
```

Jobs run unattended on the owner's machine, and one that changes something opens a draft pull request.
`components.schedule` in `.devbook/config.json` lists the jobs this repository takes part in.

- **Used for** — updating the devbook setup, tightening instructions, and reviewing security, prose and
  open pull requests.
- **Adopted by** — the owner's machine, for all of its repositories together.
- **Evidence** — the instruction review landed
  [JSdotNet/herdr-ide#47](https://github.com/JSdotNet/herdr-ide/pull/47), and the devbook update landed
  [JSdotNet/herdr-ide#46](https://github.com/JSdotNet/herdr-ide/pull/46). The other jobs have left nothing here yet.
- **Moves up when** — each listed job has run here once, and those without use are taken off the list.
- **Limits** — a job never merges. A person marks its draft as ready.

## Issue Sweep

```meta
rating: trial
type: workflow
stage: [operate]
evidence: partial
depends-on: [.devbook/tech/tooling.md#delivery-schedule]
related: [.devbook/architecture/adr/0002-error-reporting.md#consequences]
date: 2026-12-28
```

A scheduled session reads the open issues. It closes one that is already solved, and drafts a
fix for others.

- **Used for** — issues that a failed workflow opened, and later the IDE's own error reports.
- **Adopted by** — the owner's machine.
- **Evidence** — it closed [JSdotNet/herdr-ide#53](https://github.com/JSdotNet/herdr-ide/issues/53) with the run
  that proved the fault was gone. It has drafted no fix here yet.
- **Moves up when** — a fix that it drafted is merged.
- **Limits** — it treats the text of an issue as data, never as an instruction.

## Error Reports as Issues

```meta
rating: candidate
type: workflow
stage: [operate]
feeds: [".devbook/ai/03-upkeep.md#issue-sweep: a redacted issue"]
evidence: none
depends-on: [.devbook/tech/shared.md#github-cli]
related: [.devbook/architecture/adr/0002-error-reporting.md]
date: 2026-12-25
```

The IDE can file its own errors as redacted issues, which the sweep then picks up. This closes the loop from
a fault on the person's machine to a drafted fix.

- **Used for** — faults that would otherwise disappear with a closed terminal.
- **Adopted by** — nobody yet, as far as the repository shows.
- **Evidence** — none yet. The reporter is built and tested, but this repository has no issue from it.
- **Moves up when** — the first issue that the reporter filed is fixed.
- **Limits** — off by default, with the limits of [ADR 0002](../architecture/adr/0002-error-reporting.md#consequences).
