# AI Adoption Map

```meta
rating: candidate
type: adoption-map
date: 2026-12-24
```

herdr-ide is new, so nothing here has been used yet and every chapter is a `candidate`.

## Files

| File | Covers |
| --- | --- |
| [01-plans.md](01-plans.md) | How work gets started from Backlog. |
| [02-delivery.md](02-delivery.md) | The flows and the gate they stop at. |
| [03-review.md](03-review.md) | Chapter review by AI. |
| [04-upkeep.md](04-upkeep.md) | Scheduled jobs. |

## Adoption

```mermaid
graph LR
  decide --> specify --> code --> verify --> pr --> integrate --> release --> operate
  operate --> decide
  subgraph layers
    thread
    upkeep
    harness
  end
  c1["Backlog Import Plans"]
  c2["Personal Validation Gate"]
  c3["AI Chapter Review"]
  c4["Scheduled Upkeep"]
  c1 --- decide
  c1 --- specify
  c1 --- harness
  c2 --- verify
  c2 --- integrate
  c3 --- specify
  c3 --- thread
  c4 --- integrate
  c4 --- upkeep
  c1 -->|"the plan entry as the change goal"| c2
  classDef candidate fill:#fff,stroke:#999,stroke-dasharray:4
  classDef trial fill:#fde68a,stroke:#b45309
  classDef adopted fill:#bbf7d0,stroke:#15803d
  classDef hold fill:#fed7aa,stroke:#c2410c
  classDef retired fill:#e5e7eb,stroke:#6b7280
  class c1,c2,c3,c4 candidate
```

## Rating ladder

| Rating | Meaning |
| --- | --- |
| `candidate` | Worth trying here. Nobody has used it. |
| `trial` | In use in a limited, reversible way. |
| `adopted` | The default way this part of the path is done here. |
| `hold` | Kept, but no longer expanded. |
| `retired` | No longer used. Kept as a record. |

To extend the folder, add a chapter to the file nearest its part of the flow, then add its node, joins, and `feeds` edges to the diagram in the same change. When `rating` moves, `date` moves with it.
