# Delivery

```meta
rating: candidate
type: stage
```

## Personal Validation Gate

```meta
rating: candidate
type: guardrail
stage: [verify, integrate]
evidence: none
date: 2026-12-24
```

Every flow run stops for the owner before its pull request is marked ready for review.

- **Used for** — every `flow-code` and `flow-spec` run. Policy `autonomy.ceiling` is `manual`, so no agent answers for the owner.
- **Adopted by** — nobody yet. No flow has run here.
- **Evidence** — none yet.
- **Moves up when** — a flow run stops at the gate and the owner approves it.
