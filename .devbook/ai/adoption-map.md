# AI Adoption Map

```meta
rating: adopted
type: adoption-map
index: root
related: [.devbook/architecture/01-introduction-and-goals.md#goal-fast-iteration]
```

How this repository is developed with AI. The skills and hooks that the plugin `herdr-ide` ships are its
product, and the [architecture](../architecture/05-building-block-view.md#the-herdr-ide) describes those.

## Files

| File | Covers |
| --- | --- |
| [01-build.md](01-build.md) | How a change is planned, made and brought to a pull request |
| [02-check.md](02-check.md) | What holds a session back, and how finished work is checked |
| [03-upkeep.md](03-upkeep.md) | What runs on a schedule, and what is done with the faults it finds |

## Adoption picture

```mermaid
graph LR
  decide --> specify --> code --> verify --> pr((pull request)) --> integrate --> release --> operate --> decide
  subgraph layers[Underneath the path]
    thread[thread]
    upkeep[upkeep]
    harness[harness]
  end
  plan[Plan Runs] --- specify
  plan --- code
  direct[One Session per Change] --- code
  direct --- verify
  flows[Delivery Flows] --- code
  flows --- verify
  gate[The Person Opens the Pull Request] --- verify
  gate --- harness
  check[Plan Check] --- verify
  jobs[Scheduled Upkeep] --- upkeep
  sweep[Issue Sweep] --- operate
  errors[Error Reports as Issues] --- operate
  plan -->|the merged plan| check
  check -->|the gaps to close| direct
  errors -->|a redacted issue| sweep
  classDef stage fill:#fff,stroke:#333,color:#333;
  classDef adopted fill:#cde7c9,stroke:#3c7a35,color:#1c3a19;
  classDef trial fill:#fff1c2,stroke:#b58a00,color:#4a3800;
  classDef candidate fill:#e6e6e6,stroke:#7a7a7a,color:#333;
  classDef retired fill:#e5e5e5,stroke:#808080,color:#404040,stroke-dasharray:4;
  class decide,specify,code,verify,integrate,release,operate,thread,upkeep,harness stage;
  class plan,direct,gate adopted;
  class check,jobs,sweep trial;
  class errors candidate;
  class flows retired;
```

- `decide` is empty: a person decides what to do next.
- `integrate` is empty: a pull request merges by itself once the required checks pass, without AI.
- `release` is empty: a version reaches a person when they update the plugin.
- `thread` is empty: no usage here keeps the chapters and the code in step. The scheduled job for it has
  left no result yet.

## How to read it

`rating` uses the [same five words as `tech/`](../tech/technology-graph.md#how-to-read-it), but rates a way of
working instead of a tool. `date` is the day the rating was set.

The scheduled usages run on [delivery-schedule](../tech/tooling.md#delivery-schedule).

To change a rating, change the chapter's `rating`, `date` and evidence, and the `class` line above, together.
