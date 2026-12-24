# Upkeep

```meta
rating: candidate
type: stage
```

## Scheduled Upkeep

```meta
rating: candidate
type: workflow
stage: [integrate]
layer: [upkeep]
evidence: none
date: 2026-12-24
```

The owner's machine runs the "All repos" bundles, and this repository takes part in the jobs that `components.schedule.enabled` names.

- **Used for** — keeping the devbook, the packages, and the open pull requests in order.
- **Adopted by** — nobody yet. No bundle has run here.
- **Evidence** — none yet.
- **Moves up when** — a scheduled job lands a kept pull request here.
- **Limits** — a schedule never runs a `flow-*`.
