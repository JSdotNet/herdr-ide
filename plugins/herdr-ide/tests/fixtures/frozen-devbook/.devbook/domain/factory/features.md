# Features

```meta
type: features
```

> What the Factory lets the person and a delivery run do, in the context's own
> language. What each feature guarantees is in [`requirements.md`](requirements.md).

## Factory map

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#factory-map, .devbook/domain/factory/domain.md#factory-configuration, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository]
```

The person opens the Factory tab on one repository and sees the lanes its delivery
runs follow, as a map or as a grid, with the gates between the steps. The header says
where the configuration was read from and at which commit, whether it passes the
factory contract, and the repository's autonomy level. Four figures show today's
tokens, the runs under way, the blocked runs in a row and the open pull requests
against their limits.

### Show for target

```meta
type: sub-feature
```

The person types a target branch to preview the lanes for it. A gate whose condition
does not match that branch reads Skipped.

### Settings panel

```meta
type: sub-feature
```

Picking a step, a lane or the autonomy control opens its settings in a panel beside
the map. The person collapses the panel to a rail to give the map the full width, and
this device remembers the choice.

## Editing the configuration

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#editing-the-configuration, .devbook/domain/factory/domain.md#pending-pull-request, .devbook/domain/factory/domain.md#draft, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#22-the-repository-commits-its-factory-configuration-and-backlog-keeps-the-autonomy-record]
```

```mermaid
flowchart LR
    Edit[Edit on the map] --> Check{Passes the contract?}
    Check -->|no| Draft[Draft on this device]
    Check -->|yes| Pending{Pull request pending?}
    Pending -->|no| Open[Open a pull request]
    Pending -->|yes| Commit[Commit onto it]
    Open --> Merge[Person merges]
    Commit --> Merge
```

The person edits lanes, steps and gates on the map or in the grid, adds a gate after
any step, and routes each kind to a lane. An edit that passes is proposed as a pull
request, so the repository's own review decides what runs follow. Runs keep following
the committed configuration until that pull request merges. An edit that does not
pass stays a draft on this device, with each problem listed above the map.

### Discard draft

```meta
type: sub-feature
```

The person throws the draft away after a confirmation. The map then draws what the
pending pull request proposes, or what the repository commits.

### Export to repository

```meta
type: sub-feature
```

A repository whose configuration Backlog kept before the file moved into the
repository offers one export. It opens a pull request that adds the file, and the
person merges it.

## Autonomy

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#autonomy, .devbook/domain/factory/domain.md#autonomy-record, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#24-only-the-person-raises-a-level-and-the-ceiling-caps-it]
```

The person sets how much of a run a repository hands over, from Manual to Dark.
Raising goes one level at a time, with Windows Hello each time, and only once the
repository is ready for the target. Lowering is one click, and reaches running work at
its next gate.

### Autonomy policy

```meta
type: sub-feature
```

The person edits the limits, the switches, the stand-in reviewer and auto-merge. The
edit is proposed through the configuration's pull request, because the policy is the
repository's.

### Protected paths

```meta
type: sub-feature
```

The person lists the paths whose changes wait for them at Factory and Dark. The list
stays on their own devices, beside the level.

## Pause and resume

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#pause-and-resume, .devbook/domain/factory/domain.md#repository-pause, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
```

A repository pauses when its runs end blocked too often in a row, or when a merge
turns its target branch red. While it is paused, no run starts and nothing merges, and
the map says why. The person lifts a pause for failures in a row with Resume, which
changes no level and asks no Windows Hello. A red target's pause lifts by itself once
the target is green again.

## Sequencing delivery runs

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#sequencing-delivery-runs, .devbook/domain/factory/domain.md#sequencer, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#25-the-sequencer-tools-need-factorysequence, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#28-in-herdr-a-run-reaches-the-sequencer-through-backlog-herdrsequencer]
```

A delivery run asks Backlog which step comes next, and reports each step's outcome.
Backlog answers from the configuration the run pinned at its start, so an edit merged
later leaves a run in flight as it was. At each gate the run waits for its answer:
from the person on any paired device, from the session's chat, from the stand-in at
Factory and Dark, or from the project manager for queued work.

### Fact gates

```meta
type: sub-feature
```

A gate on dependencies, impediments, the iteration or the pull request's checks clears
once its fact clears. At its timeout it parks the run and asks the person whether to
continue. A parked run whose fact cleared is resumed by a new session.

### Held gates

```meta
type: sub-feature
```

With a project manager checked in, Personal Validation is held for it first, for one
of its ticks. The project manager lists the gates held for it, and decides those of
work the person queued.

## Shipping to merged

```meta
type: feature
feature-flag: .devbook/domain/factory/context.md#factory
related: [.devbook/domain/factory/requirements.md#shipping-to-merged, .devbook/domain/factory/domain.md#ship-flow, .devbook/domain/factory/domain.md#merge-queue, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
```

At Dark, Backlog watches a run's pull request once it opens. A failing check, a branch
behind its base or a trusted comment queues a session to deal with it. Once the head
is cleared and scored ready, the merge queue merges it onto a green target and watches
the target for two hours. A red target has its newest merge reverted and pauses the
repository. At Factory with auto-merge on, the queue merges too, and any problem comes
to the person.

### Spot check

```meta
type: sub-feature
```

A share of the queue's merges asks the person afterwards: **Looks right** lets the
merge stand, and **Revert** reverts it.
