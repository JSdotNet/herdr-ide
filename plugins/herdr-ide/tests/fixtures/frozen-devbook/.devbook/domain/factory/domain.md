# Domain

```meta
type: domain
```

## Factory Configuration

```meta
type: aggregate
related: [.devbook/domain/factory/domain.invariants.md#factory-configuration, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#22-the-repository-commits-its-factory-configuration-and-backlog-keeps-the-autonomy-record]
aliases: [FactoryConfigurationRead, FactoryConfigurationVersion, FactoryConfigurationFile, factory.json, configuration]
```

The order a repository's delivery runs follow, as the repository commits it in
`.devbook/factory.json`. Devbook's factory contract owns its shape; Backlog reads it,
checks it and proposes changes to it. It holds:

- a shared start, Update Base then Scope, before any lane;
- [lanes](#factory-lane), each claiming kinds of one flow;
- the ship flow's limits, under `ship`;
- the [autonomy policy](#autonomy-policy), under `autonomy`.

The repository is the consistency boundary. A configuration changes only when a pull
request that carries it merges. Backlog reads it from the repository's clone first,
then from the default branch on GitHub. A repository that commits no file follows the
[built-in order](#built-in-order).

The [Factory Checker](#factory-checker) checks every edit. One that passes becomes the
repository's [pending pull request](#pending-pull-request), or a commit onto it. One
that trips a [refusal](#factory-refusal) stays a [draft](#draft) on this device. What
the configuration must satisfy is in
[`domain.invariants.md`](domain.invariants.md#factory-configuration).

### Factory Lane

```meta
type: entity
aliases: [FactoryLane, lanes]
```

One path through delivery's blocks, keyed by its id. A lane names its flow,
`flow-code` or `flow-spec`, the kinds it claims, its `first` step and its
[steps](#step). Scope derives a run's kind, and the one lane that claims that kind is
the lane the run follows.

### Step

```meta
type: entity
aliases: [FactoryStep, steps]
```

One node of a lane, keyed by its id: a phase [block](#block), the ready check, or a
[gate](#gate). Its `next` maps each outcome its block reports to the step that
follows.

- A `budget` bounds how often a hand-back returns to the step.
- `withPrevious` set to `together` or `sliced` pairs a phase step with the one before
  it, so the two run as one pair.
- A `when` skips the step for kinds it does not name.
- A phase step may name its agent, skill, model, effort, MCP servers, and the skills
  run before and after it.

### Block

```meta
type: value-object
aliases: [FactoryBlocks, phase]
```

One of delivery's building blocks, such as `phase-implement` or
`personal-validation`. Delivery's engine contract fixes each block's flows, whether
every lane of that flow holds it, and the closed set of outcomes it reports. Backlog
writes those tables down and adds nothing; a block delivery adds is added there.

### Gate

```meta
type: value-object
aliases: [gate kind]
```

A step that holds a run until it has an answer. Its kind decides who answers
([ADR 0094 §26](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#26-gates-reuse-what-backlog-already-asks-and-watches)):

| Kind | Answers |
| --- | --- |
| `personal-validation`, `approval` | approve, revise, decline |
| `notification`, mode `ask` | approve, revise, decline |
| `notification`, mode `inform` | sent; it holds nothing |
| `dependencies`, `no-impediment`, `pr-checks`, `in-iteration` | cleared, parked |

The last four are [fact gates](#fact-gate). An `appliesWhen` limits a gate to a
target branch, to changed paths, or both. The `pause` gate is not in the file: the
[sequencer](#sequencer) puts it in front of a run while its repository is paused.

### Factory Refusal

```meta
type: value-object
aliases: [FactoryRefusal, FactoryRefusalCodes, refusal code]
```

One rule of the factory contract a configuration breaks: its code, such as
`unknown-step`, and where it applies. Where is a lane's step, a lane, a top-level key,
or the whole configuration. The contract's closed set of twenty-one codes is listed
under [its invariant](domain.invariants.md#invariant-a-configuration-passes-only-when-it-trips-no-refusal).

### Draft

```meta
type: entity
aliases: [FactoryConfigurationDraft]
```

An edit this device keeps beside the repository's file: one that tripped a refusal,
or one no pull request could carry. It holds the configuration as typed, every
refusal with where it applies, who saved it and when. A repository keeps one draft
per device, keyed by its alias folded to lower case. A draft does not replicate.

The person discards it on the map. An edit that the file or the pending pull request
already holds clears it too.

### Pending Pull Request

```meta
type: entity
aliases: [FactoryPendingPullRequest, FactoryPendingState]
```

The one pull request a repository's configuration edits wait in. Backlog opens it
from a new `factory/<alias-slug>-…` branch, and commits every later passing edit onto
that branch. Runs keep following the committed file until it merges.

Its state is Open, Merged, Closed, or Unknown when GitHub did not answer. Merged or
closed, it is no longer pending, and the next passing edit opens another. An unknown
one stays pending.

### Export

```meta
type: entity
aliases: [FactoryExport]
```

The one-time pull request that adds `.devbook/factory.json` from the store Backlog
kept before the configuration moved into the repository. It carries the record's
policy and never the level or the protected paths. It is offered only while the
repository commits no file, nothing is pending and this device keeps no draft. Its
pull request is then the pending one.

### Configuration Source

```meta
type: enum
aliases: [FactoryConfigurationSource]
```

Where the configuration was read from:

- **None:** the repository commits no file, so the map draws the built-in order.
- **Clone:** the `HEAD` of the repository's clone on this machine.
- **DefaultBranch:** the tip of the default branch on GitHub, for a repository with no
  clone here.
- **Unreadable:** neither answered, so whether the file exists is not known.

## Autonomy Record

```meta
type: aggregate
related: [.devbook/domain/factory/domain.invariants.md#autonomy-record, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#24-only-the-person-raises-a-level-and-the-ceiling-caps-it]
aliases: [AutonomyRecord]
```

How much of a delivery run one repository hands over. It holds:

- the [autonomy level](#autonomy-level) the person set, and when they set it;
- the [autonomy policy](#autonomy-policy) last read from the repository's file;
- the protected paths, globs such as `infra/**` that the protected-areas switch
  guards;
- the newest higher level another device set, shown and not applied.

The record is the consistency boundary for the level: only the person's click raises
it. The policy is the repository's and changes through the configuration's pull
request. The level and the protected paths are the person's, and stay out of the
file. A repository with nothing saved has the default record: Assisted, the default
policy, and no protected paths.

Only this record replicates between the person's devices, as kind `autonomy` in the
`factoryConfigurations` container.

### Autonomy Level

```meta
type: enum
aliases: [AutonomyLevel, level]
```

| Level | What the repository hands over |
| --- | --- |
| Manual | Nothing: the person starts every session, validates and merges. |
| Assisted | Starting: the dispatcher starts what the person queued. The default. |
| Factory | Personal Validation: the [stand-in](#stand-in) answers it, unless a switch sends the change to the person. |
| Dark | Merging too: the [ship flow](#ship-flow) carries a change to merged through the [merge queue](#merge-queue). |

The levels are ordered lowest first, so comparing two levels compares autonomy.

### Autonomy Ceiling

```meta
type: value-object
aliases: [autonomy.ceiling, ceiling]
```

The highest level a repository allows, committed as `policy["autonomy.ceiling"]` in
its `.devbook/config.json`. Absent or unreadable, it is Assisted. A run applies the
effective level: the lower of the person's level and the ceiling.

### Autonomy Policy

```meta
type: value-object
aliases: [AutonomyPolicy, autonomy]
```

What the repository commits under `autonomy` in its factory configuration:

- the [autonomy limits](#autonomy-limits);
- the [autonomy switches](#autonomy-switches);
- the stand-in reviewer: a provider other than the builder's, and `wait` when none is
  available;
- `autoMerge`: whether the merge queue merges at Factory.

A field the file leaves out, or holds in a shape the contract refuses, reads its
default. A run follows the policy its pinned file commits.

### Autonomy Limits

```meta
type: value-object
aliases: [AutonomyLimits, limits]
```

| Limit | Default | What it stops |
| --- | --- | --- |
| `dailyBudget` | unset | A day's spend; unset keeps Factory and Dark off |
| `itemCap` | unset | One entry's spend |
| `agentsAtOnce` | 5 | Sessions working at once |
| `openPullRequests` | 5 | Runs starting at Factory and Dark |
| `mergesPerDay` | 5 | The merge queue's merges in a day |
| `pauseAfterFailures` | 3 | Blocked runs in a row before the repository pauses |

### Autonomy Switches

```meta
type: value-object
aliases: [AutonomySwitches, switches, spot check]
```

The switches that send a change to the person at Factory and Dark although the
stand-in could answer it. All are on by default:

- `protectedAreas`: a change under a protected path;
- `devbookChanges`: every devbook change;
- `specApproval`: a feature's spec, before it is built;
- `spotCheck`: the share of the merge queue's merges the person is asked about
  afterwards, 10% by default.

### Autonomy Precondition

```meta
type: enum
aliases: [AutonomyPrecondition]
```

What raising to a target needs, read from the repository's default branch on GitHub:

- **Ceiling:** the committed ceiling allows the target. Every target needs it.
- **DailyBudget**, **RequiredPullRequestChecks**, **BranchProtection** and
  **ProtectedPaths:** a daily budget is set, the default branch requires checks and is
  protected, and at least one protected path is set. Factory and Dark need all four.

## Sequencer Run

```meta
type: aggregate
related: [.devbook/domain/factory/domain.invariants.md#sequencer-run, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#22-the-repository-commits-its-factory-configuration-and-backlog-keeps-the-autonomy-record]
aliases: [SequencerRun]
```

```mermaid
stateDiagram-v2
    [*] --> SharedStart : start_run pins
    SharedStart --> InLane : Scope's kind picks a lane
    InLane --> AtGate : reaches a gate
    AtGate --> InLane : answered
    AtGate --> Parked : fact gate times out
    Parked --> InLane : fact clears or the person continues
    InLane --> SharedStart : revise-scope
    InLane --> Done : last edge
    SharedStart --> Done : Scope escalates
```

One delivery run the Factory sequences. `start_run` pins what the run follows:

- the commit the configuration was read at, and the file's text there;
- the repository and the entry;
- the effective level and the ceiling;
- the target branch, once Update Base fixes it.

The run is the consistency boundary for its walk. It records the step or pair it
stands at, the passes and budget spent per step, and the last outcome each block
reported. It also keeps every step it passed over and the answer each gate holds for
its current visit. Only the [Lane Walker](#lane-walker) moves it. A blocked run stays
where it stands, and counts as a failure toward the repository's failures in a row.

### Gate Decision

```meta
type: value-object
aliases: [GateDecision]
```

The answer a gate holds for one visit: approve, revise or decline for a decision gate,
cleared or parked for a fact gate. It records who answered: the person, the session in
chat, the stand-in, or a [project manager](#project-manager) under the person's queue
approval. A stand-in's or project manager's answer also records the judge's provider
and model. A revise round clears it, so the gate asks afresh.

### Skipped Step

```meta
type: value-object
aliases: [SkippedStep]
```

A step the run passed over, with why: its `when` skips the run's kind, or a gate's
`appliesWhen` did not match. A passed-over gate is no approval.

## Ship Watch

```meta
type: aggregate
related: [.devbook/domain/factory/domain.invariants.md#ship-watch, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
aliases: [ShipWatch, ShipLimits]
```

The [ship flow](#ship-flow)'s watch over one run's pull request. It starts when a run at
Dark, or at Factory with auto-merge on, opens its pull request ready for review. It is
kept beside the run, one per run, and records:

- the head last seen, and the cleared head the stand-in and every merge check last
  passed;
- the rounds spent per [ship event](#ship-event);
- the event a queued session works on;
- every event already handled on a head;
- why it stopped, or how the pull request ended.

A push moves the head away from the cleared one. The merge queue merges only the
cleared head.

### Ship Event

```meta
type: enum
aliases: [ShipEvents]
```

| Event | Raised when | Block it queues |
| --- | --- | --- |
| `branch` | The branch is behind its base or conflicts with it | `update-pr-branch` |
| `checks` | A required check failed | `fix-pr-checks` |
| `comments` | Someone the repository trusts commented | `pr-merge-ready` |
| `ready` | A cleared head with green checks has no score yet | `pr-merge-ready` |

A block that reports `spent`, `needs-person` or `blocked` stops the flow and asks the
person.

## Queued Merge

```meta
type: aggregate
related: [.devbook/domain/factory/domain.md#merge-queue]
aliases: [QueuedMerge]
```

One merge the [merge queue](#merge-queue) made, and what followed it: the two hours it
watched the target branch, a revert, and the spot-check question when the merge fell
in the person's share. It counts against the day it merged on.

## Repository Pause

```meta
type: aggregate
related: [.devbook/domain/factory/domain.invariants.md#repository-pause, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
aliases: [RepositoryPause, FactoryPause, pause]
```

Stops a repository's factory: while it holds, no run starts and nothing merges. It
records why, when, the target branch and the pull request behind it. A pause for
failures in a row may hold a red target's pause beneath it, which stays once the
person resumes.

### Pause Cause

```meta
type: enum
aliases: [PauseCause, TargetRed, FailuresInARow]
```

- **TargetRed:** a merge turned its target branch red. The merge queue lifts it once
  the target reads green again.
- **FailuresInARow:** runs at Factory or Dark ended blocked as many times in a row as
  `pauseAfterFailures`. Only the person's Resume lifts it.

## Factory Checker

```meta
type: domain-service
related: [.devbook/domain/factory/domain.invariants.md#factory-configuration]
aliases: [FactoryChecker, checker]
```

Runs every refusal of devbook's factory contract on a configuration's text, and
reports each one with where it applies. Backlog's checker is held to the contract's
conformance vectors, so it refuses what devbook's own checker refuses.

An agent or skill name is checked for shape only: Backlog cannot see a machine's
plugins, and the runner resolves the name when the phase starts.

Invocation semantics: query. A save, a read for the map, and a run's pinning all call
it.

## Lane Walker

```meta
type: domain-service
related: [.devbook/domain/factory/domain.invariants.md#sequencer-run]
aliases: [LaneWalker]
```

Moves a [sequencer run](#sequencer-run) through its pinned configuration, giving the
answers devbook's own sequencer gives over the same file. It is held to devbook's walk
vectors.

It takes each edge. After Scope it enters the lane that claims the kind. A hand-back
to an earlier step spends that step's budget, and once the budget is spent it takes
the block's first outcome instead. It passes over every step whose `when` skips the
kind and every gate whose condition does not match, and records why.

One difference is Backlog's own: an `inform` gate whose condition holds is sent as the
run passes it, so the run never stands at it.

Invocation semantics: command-invoked, by the [sequencer](#sequencer); it changes only
the run it is handed.

## Stand-In

```meta
type: domain-service
related: [.devbook/domain/factory/domain.invariants.md#stand-in, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#26-gates-reuse-what-backlog-already-asks-and-watches]
aliases: [StandIn, stand-in reviewer, AutonomyReviewer]
```

```mermaid
flowchart TD
    PV[Personal Validation at Factory or Dark] --> Sw{A switch sends it to the person?}
    Sw -->|yes| Person[To the person]
    Sw -->|no| MC{Every merge check passed?}
    MC -->|no| Revise
    MC -->|yes| Rev{A reviewer on another provider?}
    Rev -->|no| Wait
    Rev -->|yes| Ans{Approved with green draft checks?}
    Ans -->|not approved or red| Revise
    Ans -->|checks still running| Wait
    Ans -->|yes| Approve
```

Decides who answers Personal Validation at an effective Factory or Dark. The merge
checks are the run's own block outcomes: Review, Build & Test, Verify, Spec Check and
the ready check for code, and Check Review and the ready check for a spec.

Some paths are protected whatever the record lists: the committed configuration,
workflows, licences and deploy files. While the stand-in waits, the person may still
answer.

Invocation semantics: query; the [sequencer](#sequencer) and the ship flow read the
facts and hand them over.

## Sequencer

```meta
type: domain-service
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#25-the-sequencer-tools-need-factorysequence, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#26-gates-reuse-what-backlog-already-asks-and-watches]
aliases: [FactorySequencing, delivery.sequencer@1]
```

Backlog's answer to devbook's delivery sequencer. It answers a repository's
configuration at a commit with the person's level merged in, pins what a run starts
with, asks the [Lane Walker](#lane-walker) for every edge, and holds every gate until
its answer comes.

A gate's answer comes from the person on any paired device or at the desktop, from the
session in chat, from the [stand-in](#stand-in), or from a
[project manager](#project-manager). Fact gates read Work and Repositories, and park the
run at their timeout. The sequencer also keeps the open pull requests and failures in
a row limits at Factory and Dark. It writes no autonomy level.

Invocation semantics: command-invoked, through the sequencer tools. `wait_gate` holds
one call for at most 50 seconds, and the runner calls again.

## Ship Flow

```meta
type: domain-service
related: [.devbook/domain/factory/domain.md#ship-watch, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
aliases: [ShipFlow]
```

For a run at Dark that opened its pull request, it starts a [ship watch](#ship-watch)
and queues one session request per [ship event](#ship-event), until a limit is spent or
a block cannot go on. Then it asks the person. A branch behind or in conflict comes
before failing checks, because a stale base fails checks that integration clears.

At Factory with auto-merge on, it only clears the head and has it scored. Any event or
push there stops the watch and goes to the person. The ship flow merges nothing.

Invocation semantics: scheduled, on the ship watch timer, and command-invoked for a
ship block's `next_step` and `complete_step`.

## Merge Queue

```meta
type: domain-service
related: [.devbook/domain/factory/domain.invariants.md#merge-queue, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does]
aliases: [MergeQueue]
```

At Dark, and at Factory with auto-merge on, it merges a watched run's pull request once
`pr-merge-ready` scored its cleared head `merge-ready`. Each merge becomes a
[queued merge](#queued-merge). It reads the head again just before merging, and merges
with the repository's own merge method.

It then watches the target's checks for two hours. A target that turns red has its
newest merge reverted through a pull request, and the repository pauses until the
target is green again. A merge in the spot-check share asks the person **Looks right**
or **Revert**.

Invocation semantics: scheduled, on the ship watch timer after the ship flow.

## Ubiquitous Language

```meta
type: ubiquitous-language
```

### Built-in order

```meta
type: term
related: [.devbook/domain/factory/domain.md#factory-configuration]
```

The order a run follows where the repository commits no factory configuration: the
delivery engine's default lanes, which the map draws.

### Fact gate

```meta
type: term
aliases: [FactGates]
related: [.devbook/domain/factory/domain.md#gate]
```

A gate the host clears by watching a fact rather than asking someone: `dependencies`,
`no-impediment`, `pr-checks` and `in-iteration`. Each carries a `timeout`, at which it
parks the run and asks the person whether to continue.

### Project manager

```meta
type: term
related: [.devbook/domain/factory/domain.md#gate-decision, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#26-gates-reuse-what-backlog-already-asks-and-watches]
```

A checked-in session that may decide Personal Validation for work the person queued,
as a delegated answer (local ADR 0094 §17). Sessions keeps its check-in. The Factory
holds the gate for one of its ticks before the person is asked.
