# Sessions

```meta
type: domain
```

## Delivery Run Recording

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/features.md#record-a-run-as-it-happens, .devbook/domain/sessions/domain.invariants.md#delivery-run-recording]
```

The capability a session uses to record a `Delivery Run` here as it happens, rather
than this context finding one afterwards in a folder another tool wrote. It has eight
operations, named by the delivery engine:

- bring the surface forward;
- start a run;
- record a prompt;
- set a run's context;
- update a stage;
- finish a run;
- list runs;
- get one run.

**The names belong to the engine.** A session finds a surface by matching operation
names against the tools it has, so these names are a wire contract with something
outside this repository. Renaming one stops the surface being found. The session
then reports no surface attached, which is also a normal outcome, so
the fault cannot be told from it.

**Scope is a worktree the caller states, never a folder this product is sitting in.**
The process recording a run is the application's, and one clone's worktrees share a
repository but have as many directories. The caller names the folder its run is about,
and the worktree key is derived from it. `Run Attachment` runs the same derivation from
the other side, which puts a recorded run and its session on one row.

**Starting a run for a skill already under way
[reattaches to it](domain.invariants.md#invariant-starting-a-run-already-under-way-reattaches-to-it).**
A session that picks work back up says so by starting again. A second file would be
the one run listed twice, with its stages split between them.

**A stage is addressed by its position, not its name.** The whole stage list is fixed
when the run begins, so the surface can show what is still to come. A name is a label
on a position, not a key, and two stages may carry one name.
[An index outside the list is refused](domain.invariants.md#invariant-a-stage-outside-the-runs-list-is-refused)
rather than ignored.

**A stage moves only to a status a caller may ask for.**
[Any other is refused](domain.invariants.md#invariant-an-unknown-stage-status-is-refused),
`pending` included, because only starting a run writes it.

**What started a run is
[written once](domain.invariants.md#invariant-what-started-a-run-is-never-rewritten).**
Starting a run takes the trigger, the schedule and the repository, and
[refuses a trigger the engine does not name](domain.invariants.md#invariant-an-unknown-trigger-is-refused).
Finishing a run takes a sync sweep's verdicts. They are
kept on the run and, where it named its repository, filed per chapter as the
Devbook context's `Sync Verdict`.

**It records what it observes and claims nothing else.** The model a run resolved is
something the run states, so it is kept. What a run consumed is not something an
operation can say, because a call arrives without its session. Those
figures come from `Delivery Run Telemetry` or are absent, and
[an absent figure is left out](requirements.md#requirement-a-figure-a-run-did-not-measure-is-left-out).

## Delivery Run Telemetry

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.md#delivery-run-recording, .devbook/domain/sessions/features.md#what-a-run-cost-reported-by-the-session-itself, .devbook/domain/sessions/requirements.md#what-a-run-cost-reported-by-the-session-itself]
aliases: [DeliveryRunTelemetry, hook telemetry, telemetry forwarder]
```

The measured half of a `Delivery Run`. A coding session reports events about itself, and this service attributes them to the run the session is driving. The events are:

- a tool starting and finishing;
- a delegated agent;
- the context being compacted;
- a turn or the session ending.

`Delivery Run Recording` keeps what the run is told; this service keeps what is
measured.

**The run is found from the event, never from a pointer.** The event names the session
and the folder it runs in. The worktree is that folder, or the nearest one above it
with runs filed, and
[the session's telemetry reaches only a run it drives there](requirements.md#requirement-a-sessions-telemetry-reaches-only-a-run-it-drives).

**Tokens are read from the session's transcript.** The event carries no usage. The
transcript it names does, with each delegated agent's in a file of its own beside it.
Each file is read on from where the last event left it, so
[a message is counted once](requirements.md#requirement-a-messages-tokens-are-counted-once).
A session first seen mid-way
[counts from there on](requirements.md#requirement-a-run-never-counts-what-came-before-its-session-was-seen):
a gap is lost rather than a whole conversation counted as the run's.

**A delegated agent carries what its transcript shows.** The call that ran it, a forked
skill's included, names the agent, and the agent's own transcript gives the tokens it
moved. The call's response gives the tool calls it made. Its token total stands only until the
transcript has been read, because it is the size of the agent's last request. A background
agent's call returns at its launch, so its record ends when the agent stops.
[An agent neither source gives a figure for adds nothing](requirements.md#requirement-a-delegated-agent-with-no-figures-adds-nothing).

**Best effort, and never the session's problem.** The reporter is a hook, and
[telemetry never fails the tool call it reports on](requirements.md#requirement-telemetry-never-fails-the-tool-call-it-reports-on).

## Stage Resolution

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/features.md#how-each-stage-of-a-run-ran, .devbook/domain/sessions/domain.invariants.md#stage-resolution]
aliases: [DeliveryRunStageResolution, stage execution]
```

How each stage of a `Delivery Run` ran, read off the stage's own
record, the sub-agents seen in it, and the [phase map](#phase-map) the
run resolved before it ran. It ports the delivery engine's own run view, so both say the same thing about one run.

Each value is taken from the first source in its row that has one:

| Value | Read from, in order |
| --- | --- |
| Mode | Personal Validation is always the gate. Otherwise the recorded mode, else one inferred from the stage. |
| Worker | The agent the phase map binds, then the effort runner's, then the longest-running call. |
| Model and effort | What the stage recorded running, then the runner's, then the configuration's. |
| Configured | The phase map's entry for the stage, under the qualifier it ran under, then any name of its title. |
| Sub-agent calls | Each call the `insights` saw, else each the stage's record lists, then declared agents. |
| A call's round | The round the stage's record lists against that call, else the stage's own round. |

- **Mode:** The run's recorded mode reads `delegated` as `delegate` and `forked` as `fork`. Otherwise the mode is `delegate` where a sub-agent worked in the stage, and `inline` for the rest; a mode found this way is marked inferred.
- **Worker:** The phase map's agent counts when it is among the sub-agents that ran. Next comes the agent behind a `delivery:runner-<effort>` effort runner: the configured agent, or `general-purpose` where none is. A stage that recorded running inline with no agent ran in the owner session, whatever was configured.
- **Configured:** The value's origin is the entry's own origin, or else the team default with the overlays the run context lists merged over it.
- **Sub-agent calls:** Each call the run's `insights` saw comes with its own time, tokens, tool calls and outcome. Each call from the stage's record leaves out the slices the owner session worked itself. Last comes each agent the stage declared that neither shows running.
- **A call's round:** Calls the `insights` saw take the listed rounds per agent, in order, only where the record lists as many calls of that agent as were seen. The stage's own round applies when the call is the only one the stage made. A round several calls shared stays the stage's.

**Configured against ran.** A stage is compared on its agent, its model's family and
its effort.
[A pending stage and the gate are never compared](domain.invariants.md#invariant-a-pending-stage-and-the-gate-are-never-compared).
An effort is compared only where the run recorded what ran. A configured agent that did
not resolve is a difference too.

**Inferred.** Where the run records no resolved phases, mode and agent are inferred
from what was seen, and
[the stage says so](domain.invariants.md#invariant-an-inferred-value-says-it-was-inferred).

A call under the gate is a [revise round](#revise-round)'s.

## Claude API Request Log

```meta
type: domain-service
related: [.devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/sessions/features.md#cost-as-claude-code-reports-it, .devbook/domain/sessions/domain.md#delivery-run-telemetry, .devbook/domain/sessions/domain.invariants.md#claude-api-request-log]
aliases: [ClaudeApiRequest, IClaudeApiRequestStore, ClaudeCodeOtlpLogs, cost receiver]
```

The model requests Claude Code reported making, as it reported them. There is one
record per `claude_code.api_request` event that its OpenTelemetry exporter sends to the
desktop app at `/v1/logs` (local ADR 0093 §9). Each record names the session, the prompt,
the sub-agent and the skill it ran under. It holds the model, the effort, Claude Code's
cost estimate in whole micro-dollars, the four token counts and the duration.

**A request is kept once.** The API's `request_id` is its identity:
[a request is stored once](domain.invariants.md#invariant-a-request-is-stored-once),
and [one without a `request_id` is not kept](domain.invariants.md#invariant-a-request-without-a-request-id-is-not-kept).

**Only this event is kept.** Claude Code also sends prompts, tool results, hook runs and errors.
[Only `claude_code.api_request` is kept](domain.invariants.md#invariant-only-the-api_request-event-is-kept).
Of the one kept,
[who made the request is not stored](domain.invariants.md#invariant-who-made-a-request-is-not-stored).

**An unknown figure stays unknown.** That is
[an invariant of the log](domain.invariants.md#invariant-an-unknown-figure-stays-unknown),
and the rule every measured figure in this context follows.

The records are this machine's: they live in the app's local database and do not
replicate. `Delivery Run Telemetry` counts tokens from the transcript; this log holds
the figures Claude Code itself reported, cost among them.

## Cost Attribution

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.md#claude-api-request-log, .devbook/domain/sessions/domain.md#stage-resolution, .devbook/domain/sessions/domain.session-log.md#model-price-table, .devbook/domain/sessions/features.md#cost-as-claude-code-reports-it, .devbook/domain/sessions/features.md#a-price-table-for-runs-without-telemetry, .devbook/domain/sessions/domain.invariants.md#cost-attribution]
aliases: [DeliveryRunCosts, CostFigure, DeliveryRunStageCost, cost attribution]
```

Says what a session, each stage of a delivery run and each sub-agent call cost. A
figure is the cost in whole micro-dollars and which of two sources it came from:

- **reported**: the requests in the `Claude API Request Log`, where Claude Code
  reported them;
- **estimated**: the run's own token counts at the `Model Price Table`, where it did
  not. Every estimate is marked as one.

| Unit | Reported cost | Estimated cost |
| --- | --- | --- |
| Session | The sum of every request it reported. | Its own tokens per model, plus the sub-agent share of its runs' stages. |
| Stage | The owner session's main-loop requests inside the stage's window, plus its workers' requests (below). | The owner session's share plus the sub-agents' share, each at its model. |
| Sub-agent call | Its agent's requests inside the call, by its end and duration. | The stage's sub-agent tokens, in proportion to the tokens the call reported. |

- **Session, estimated:** Its own tokens are read from its transcript. A row with no transcript of its own sums its runs' whole stages.
- **Stage, estimated:** The owner session's share is priced at the stage's model where it ran inline, else at the owner's. The sub-agents' share is priced at the one model their calls ran on; calls on several models are each priced at their own.
- **Sub-agent call, reported:** The requests run from the call's end less its duration to its end, two seconds either way for the two clocks.

**A stage's window** runs from its latest start to its completion; a stage still under
way has no end yet. The owner session is each session the run names, or the one it was
joined to by worktree and time. A request a sub-agent made has an `agent.name`, or a `query_source` of `agent:<name>`.
Its agent is one of the stage's workers when the two match as `Stage Resolution` matches
agents: the same name, or one the other with a plugin prefix.
[A stage claims only its own requests](domain.invariants.md#invariant-a-stage-claims-only-its-own-requests),
so a sub-agent still running after its stage was marked done is still its stage's.

**When the reported cost cannot be told apart,
[the unit is estimated](domain.invariants.md#invariant-a-cost-that-cannot-be-told-apart-is-estimated).**
Four cases qualify:

- A stage re-entered after requested changes, the common case. Its start is stamped
  again on every pass, so its window holds only the latest pass, and a figure over it
  would read as the whole stage.
- A stage's window holds a sub-agent's request that names no agent. A session that
  exports without `OTEL_LOG_TOOL_DETAILS` sends no `agent.name`, and every custom
  agent's `query_source` reads `agent:custom`. The stage could then claim only its main
  loop.
- A call recorded no end, unless it is the stage's one call of that agent.
- Two calls of one agent overlap, such as a fan-out.

**An estimate with an unpriced part is no figure at all:**
[the estimate is absent rather than zero](domain.invariants.md#invariant-an-estimate-with-an-unpriced-part-is-no-figure).
With no request and no price, there is no cost.

## Cost Baseline

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.md#cost-attribution, .devbook/domain/sessions/features.md#each-stage-against-its-usual-cost, .devbook/domain/sessions/domain.invariants.md#cost-baseline]
aliases: [DeliveryRunBaselines, CostAgainstUsual, CostBand, DeliveryRunCostComparison, DeliveryRunCostInsight, usual cost, cost baseline]
```

Reads a run's cost against its usual, from the figures `Cost Attribution` gives the run
and the runs before it. The median is used, not the mean, because one runaway run
would move the baseline for the next thirty.

**The earlier runs** are
[the latest 30 finished runs of the same skill that started before this one](domain.invariants.md#invariant-a-run-is-compared-with-the-latest-thirty-finished-runs-of-its-skill).

**A stage** is matched to the earlier runs' stages by name. Its figures are:

- its cost;
- its share of what the run's priced stages cost;
- its ratio to the median cost of that stage in the earlier runs that finished it and priced it.

A stage that has not finished
has no ratio. Neither has a stage that fewer than five of those runs priced.

**The bands** come from the ratio:

| Ratio | Reads | Drawn |
| --- | --- | --- |
| 0.8 or below | lower than usual | green |
| within 5% of 1, either side | typical | "typical" |
| 1.5 or above | higher than usual | highlighted |
| anything between | the plain ratio | plain, such as "1.2×" |

A ratio is written to one decimal, "2.4×". It gets two where one decimal would round it
across a band's edge, so 1.46 is "1.46×", not "1.5×" without the highlight. It
also gets two below 0.1.

**The run** is compared like for like. An earlier run is a sample only when it finished
and priced every stage this run priced, and its total is the sum of those same stages.
Summed over whatever each earlier run priced, a run from before per-stage tokens were
counted would read as cheap. The median would sink, and every later run would read
many times its usual while each stage read typical. The run needs at least five
samples and is compared only once it has finished. A run still active, blocked or
parked is owed the stages that would move its total.

**The insight** names the run's ratio and the stage that explains most of the
difference. When the run cost more than usual, that is the stage whose cost exceeds its
own median by the most. When it cost less, it is the stage furthest below its median. A
typical run names no stage.

The stage's re-entries are its done count less one, counting the implement–review loop and every revise round. Where the stage is Implement
or Review, the insight adds the run's review rounds. They are the Quality Facts' total where the
run carries them, else the highest round Implement or Review reported.

## Weekly Usage

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.md#cost-attribution, .devbook/domain/sessions/domain.md#claude-api-request-log, .devbook/domain/sessions/features.md#share-of-the-week-and-the-weekly-limit, .devbook/domain/sessions/domain.invariants.md#weekly-usage]
aliases: [WeeklyUsage, UsageWeek, WeeklyLimit, UsageShare, share of the week]
```

Says what part of the week a session or a run makes up, and, once a refusal has sized
it, what part of the weekly limit. Reported cost only: the share is of the week's
telemetry cost, and a token estimate divided by a reported sum would compare two
measurements.

**The week** is the seven days ending at the reset time that the latest all-models
weekly refusal carried. With none, it ends at the latest Fable refusal's reset time. A
reset that has passed rolls forward a whole week at a time, because the allowance
renews on the same beat each week. The reset instant belongs to the next week. With no
refusal carrying a reset time, the week is the seven days up to now.

Only refusals of the last 28 days are read; an older one neither
places the week nor sizes a limit. The total is every request reported inside the week
up to the moment it was read. A share counts nothing later, so a running session cannot outgrow the total it is divided by.

**A weekly limit** is sized by the most recent refusal of its kind. Its size is the cost
reported from seven days before that refusal's reset time up to the refusal. A refusal
that carried no reset time counts from seven days before the refusal itself. Fable's
limit counts the requests to a Fable model only. A refusal with no reported cost before
it sizes nothing.

The percentage of a limit is always an estimate, and
[it is labelled one](requirements.md#requirement-a-share-of-the-weekly-limit-is-labelled-an-estimate).
Nothing the product reads states the limit's size, and requests made on another machine
never reach this one. The estimate never feeds a [Capacity Reading](#capacity-reading).

**A session's share** is its own requests inside the week. **A run's** is the requests
its stages and their sub-agent calls claim, matched as `Cost Attribution` matches them.
[Nothing reported inside the week is no share](domain.invariants.md#invariant-nothing-reported-inside-the-week-is-no-share).

## Delivery Economics

```meta
type: domain-service
related: [.devbook/domain/sessions/features.md#delivery-economics, .devbook/domain/sessions/domain.md#cost-baseline, .devbook/domain/sessions/domain.session-log.md#delivery-run]
aliases: [DeliveryEconomics, quality measure, phase verdict, lesson card]
```

Compares a flow's configurations per phase over its finished runs in a window, so the person
can decide what each phase runs on. It reads the run's quality facts first and a stage's
latest-pass counts second; it works out no round, blocker or defect itself.

**The tiles** sum the flow up:

| Tile | What it says |
| --- | --- |
| Median run | The median whole-run cost, the 90th percentile beneath it, and how many runs were partly priced. |
| Implement + Review | Their cost over all the runs, as a share of all finished stages' cost, taken over spend, not medians. |
| Two or more review rounds | How many runs took two or more, among the runs reporting rounds, and their median whole-run cost as a ratio to one-round runs', over fully priced runs only. |
| Escaped review | The defects Verify found that review had passed, summed over the runs whose Verify reported a count. |

**A phase's share** is its median over the sum of the medians of the phases the latest run
carries, so the shares add to the whole. A phase only older runs carried has no share.

**The quality measure** is a mean over the runs that reported what it reads; a run that reported
nothing reads "not reported" and still counts toward cost. A phase is matched by name in any
casing, so "Build and Test" is Build & Test.

| Phase | Quality measure | Read from |
| --- | --- | --- |
| Scope | Share of runs scoped again after Implement started | Scope marked done more than once, over the runs whose Implement started |
| Implement | Mean review rounds | The most rounds a slice took (quality facts), else Implement's or Review's highest reported round |
| Review | Blockers per round, and the defects that escaped to Verify | The blockers per round the quality facts list, else Review's latest round; the defects Verify found |
| Build & Test | Share green first time | Build & Test marked done once |
| Verify | Share of runs with a defect found | Quality facts' escaped defects under Verify, else Verify's latest pass, over the runs reporting either |

Build & Test reads higher as better, every other measure lower.

**The verdict** is the first rule that holds:

| Verdict | When |
| --- | --- |
| Nothing to tune | The phase is under 2% of the run's cost. |
| Not compared | Only one configuration has run it; its panel suggests a cheaper model or effort through the personal overlay. |
| Worth it | The dearer configuration lowers the median run cost. |
| Try cheaper | The cheaper configuration lowers the run cost, within 10% of the dearer one's quality measure. |
| No call yet | Too few runs for a lesson, an unknown or nil whole-run difference, or a cheaper configuration whose quality falls short or is unreported. |

The two configurations compared are the lesson card's. Within 10% is measured in the measure's
worse direction, against a tenth of the dearer value or of 1, whichever is larger. A phase with
no quality measure has nothing to fall short on; a measure unreported on one side is unknown,
never assumed level.

**A lesson card** is drawn once two configurations of a phase each priced at least five runs of
it at different medians, the [Cost Baseline](#cost-baseline)'s minimum. Below it there is no
card, and the phase is never Worth it or Try cheaper. The card points to the dearer
configuration where its whole runs cost less, else to the cheaper one; one pointing to the
configuration now copies nothing. Its confidence line reads the smaller side:

| Runs on the smaller side | Confidence line |
| --- | --- |
| Under 10 | Not enough to call |
| 10 to 20 | Keep both running |
| More than 20 | Fairly confident |

## Run Attachment

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/domain.session-log.md#session-identity, .devbook/domain/sessions/features.md#under-the-session-that-drove-it, .devbook/domain/sessions/domain.invariants.md#run-attachment]
aliases: [SessionRows, attached run, run-only row, stray run]
```

Builds the list of `Session Row`s from the sessions and the runs. It decides which
`Agent Session` each `Delivery Run` ran in, and which runs stand on their own. It is a
pure function, like `Session Grouping`.

```mermaid
flowchart TD
    A[Delivery run] --> B{Names sessions<br/>in sessionIds?}
    B -->|yes| C{Does the list hold<br/>one of them?}
    C -->|yes| D[Joins the first it holds]
    C -->|no| F{Fired by a schedule?}
    B -->|no| E{A session in the same worktree,<br/>active while the run was open?}
    E -->|yes| G[Joins the one whose start<br/>is nearest the run's]
    E -->|no| F
    F -->|yes| H[One row per schedule<br/>and repository]
    F -->|no| I[A run-only row]
```

**Identity first.**
[A run that names its sessions joins by identity](domain.invariants.md#invariant-a-run-that-names-its-sessions-joins-by-identity).

**[A run that names no session needs both a place and a time](domain.invariants.md#invariant-a-run-that-names-no-session-joins-by-place-and-time).**

- **The worktree.** The run's key is compared with the key derived from the session's
  `Working Location`, or from a folder above it. A session may be started below
  the worktree's top level. Letter case is ignored, because the dashboard slugs git's
  casing of the leaf and a session records the folder as launched. A
  replicated record has no working folder, so it is matched on the worktree key it
  carried.
- **The window.** The two `Activity Window`s overlap, because several sessions work
  in a worktree over its life.

Where more than one session passes both tests, the one whose start is nearest the run's
own wins. The session that opened the run started with it. A run whose file
does not date its start is placed by its last update, the one moment it is known to
have existed.

[A run that matches nothing is never dropped](domain.invariants.md#invariant-a-run-that-matches-nothing-is-never-dropped).
The rows come back in the order
the sessions were given, then the schedules' rows, then the other run-only rows, most
recently updated first. Ordering for display is `Session Grouping`'s job.

## Liveness Assessment

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#session-state]
```

**How a session reads**

The states below are **the result of a reading, not a stored lifecycle.** Nothing in
this context transitions a session. Each reading looks at the evidence available at
that moment and says what it means. The edges are therefore labelled with what the
evidence shows, not with events, and every state can be reached
directly from a fresh reading.

```mermaid
stateDiagram-v2
    [*] --> running: liveness evidence, activity within the stale threshold
    [*] --> stalled: liveness evidence, silent for longer than the threshold
    [*] --> finished: a record, but no liveness evidence

    running --> stalled: silence passes the threshold
    stalled --> running: the agent writes again
    running --> finished: liveness evidence gone
    stalled --> finished: liveness evidence gone

    finished --> [*]
```

- `running` and `stalled` are the same evidence read against a different clock, so
  the pair can move back and forth. A session that goes quiet for an hour and
  then resumes was never anything but running.
- `finished` is terminal **for a given identity**. The agent's liveness record, written per
  process, would have to reappear, and a resumed session is a new process, not a revived one.
- [There is no `failed`](domain.session-log.invariants.md#invariant-there-is-no-failed-state).
- A reader's `Session View` is deliberately **not** on this diagram. It reads the three
  states and moves a session between none of them. A finished session that a live view
  is not showing is still finished. Whether a row is on screen belongs to the reading being displayed;
  drawing it here would turn the reader's choice into something that happens to a session.
  The Open view and its Idle badge are off it for the same reason:
  [an Idle row still reads Finished](domain.invariants.md#invariant-an-idle-row-still-reads-finished).

Decides whether a session with liveness evidence is `running` or `stalled`, by
comparing its `last_activity_at` against the `Stale Threshold`.

It is a service, not a property of the session, because the answer depends on the
current time and an `Agent Session` holds no clock. The threshold is a policy
of this context: [Stale Threshold](#stale-threshold).

Invocation semantics: query-oriented; evaluated per reading, and
[never persisted](domain.session-log.invariants.md#invariant-state-is-derived-never-carried). A session reads as stalled while the silence lasts, and as running again the moment the agent writes.

## Session View

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/domain.session-log.md#session-state, .devbook/domain/sessions/domain.session-log.md#session-row, .devbook/domain/sessions/domain.session-log.md#agent-session, .devbook/domain/sessions/features.md#open-on-the-live-sessions, .devbook/domain/sessions/features.md#sessions-from-another-machine, .devbook/domain/sessions/features.md#only-the-rows-with-a-run, .devbook/domain/sessions/domain.invariants.md#session-view]
aliases: [AgentSessionView, view, live, open, all, AgentSessionEnvironments]
```

Narrows a set of `Session Row`s to the ones a reader wants in front of
them. Those are the live ones, the ones open in the Claude desktop app, or all of them. A row is
a session with its runs, or a run the list holds no session for, and the view narrows
both alike.
[A run-only row is Finished](domain.session-log.invariants.md#invariant-a-run-only-row-is-finished),
so the live view never keeps one.

```mermaid
flowchart LR
    A[Session rows] --> B[The shell's<br/>repository scope]
    B --> C[Environment]
    C --> D[With delivery runs]
    D --> G[Plan, then Plan State]
    G --> H[Purpose]
    H --> E[View: Live, Open or All]
    E --> F[Session Grouping]
```

**[Narrow first, then group](domain.invariants.md#invariant-rows-are-narrowed-before-they-are-grouped).**
A surface applies the narrowings in the order drawn above, and only then carves what is
left into groups. The shell's
repository scope is the shell's, not this context's; the surface applies it first.

Each narrowing only removes rows, so their order does not change which rows remain. It
decides what Live's and Open's tallies count: the live or open rows among what the other
narrowings kept. The Purpose filter's counts are the rows each purpose would keep under
every other narrowing, the view included.
No narrowing reorders. Ordering is the grouping's answer, and a narrowing that
sorted would be a second answer to what "most recently active first" means.

The view decides nothing about liveness. The `Session Log`'s
[invariant on derived `Session State`](domain.session-log.invariants.md#invariant-state-is-derived-never-carried)
has settled that, so "live" here can only mean running or stalled. A second place that worked out
whether a session was still going would be a second definition of live,
free to drift from the first. The two would disagree on exactly the sessions a
reader most needs to trust.

**Open answers a question about the desktop app's record, not about liveness.**
[It admits a row](domain.invariants.md#invariant-open-admits-on-the-desktop-record-never-on-state)
when its session's archived flag is false, and never on `Session State`. The desktop
app ends an idle session's process, so an open session with no process reads Finished
and never enters Live. [A row whose session has no desktop record is never
open](domain.session-log.invariants.md#invariant-unknown-is-never-open), and neither is a run-only row. Open reads only this machine's desktop app, so a session
from another machine is never in it.

It is a service of its own, not a member of `Session Grouping`. Grouping
guarantees that every row in is a row out. A "live" grouping would break that guarantee
in the same strip as environment and agent: one control whose options sometimes rearrange the list and sometimes shorten it.

**The environment narrowing sits beside it.** `AgentSessionEnvironments` narrows the
same rows to the ones on one environment, or hands every row back when none is named.
[It keys on the environment's id](domain.invariants.md#invariant-an-environment-is-told-apart-by-its-id).
It offers only the environments the rows name, in the order
a grouping by environment draws its sections. It is not a
fourth view: a view answers a question about a session's standing, its
liveness or the desktop sidebar, and the environment one about place. Folded together, "Live" would mean "live
here" on some presses and "live anywhere" on others.

**Three narrowings read the title.** `SessionPlans` narrows to one plan tag and to one
`Plan State`, and `SessionPurposes` to one `Session Purpose`, each from the
[Session Title Reading](domain.session-log.md#session-title-reading).
[Plan State reads each plan's state off the whole reading](domain.invariants.md#invariant-a-plans-state-is-read-off-the-whole-reading)
and keeps its runs and entries. A row with no
plan has no state and matches neither Draft nor Imported. Each hands back the list it was given when nothing is named.

**Grouping is the one operation that
[never removes rows](domain.invariants.md#invariant-grouping-never-removes-a-row).**
The narrowings do: the environment, the view, the three that read the title, and the surface's own
[with delivery runs](features.md#only-the-rows-with-a-run) toggle. Only
narrowings shorten the list, so the surface can say what they left out.

It is pure, like `Session Grouping`: it holds no clock and no state, and does no I/O.
`Liveness Assessment` already spent the clock, so a reader can change view without anything being read again. Two
views of one reading are two renderings of the same facts. `All` hands back the list it
was given, as an environment narrowing with no environment named does.

Invocation semantics: query/composition-oriented; invoked per view, never stored. The view in force is the reader's choice, not part of this context's state or of
what a reading returns. A surface starts at the live view every time it is
opened.

One thing besides the reader changes the view. When a surface is asked to focus one
session and the current narrowings hide its row, the surface switches to `All` and
clears every other narrowing:

- the "with runs" toggle;
- the environment;
- the plan;
- the plan state;
- the purpose.

A request to show a session must not show an empty list.

## Session Grouping

```meta
type: domain-service
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/domain.session-log.md#session-row, .devbook/domain/sessions/domain.md#environment, .devbook/domain/sessions/features.md#session-grouping, .devbook/domain/sessions/domain.invariants.md#session-grouping]
aliases: [AgentSessionGrouping, ScheduledApart]
```

Carves a set of `Session Row`s, run-only rows included, into sections. Each section is
ordered most recently active first, and the sections sit in a stable order. There are
seven groupings:

| Grouping | Section key | Sections, in order | Heading | On the session list |
| --- | --- | --- | --- | --- |
| When | Live state, then standing, then the day last active on the reader's clock | Standing, Live now, Earlier today, Yesterday, Past week, Older | The bucket's name | Yes, and the list opens on it |
| Plan | `plan/` and the bare plan tag, lower-cased, so no tag can share the Scheduled section's key | By tag; the rows of no plan close the list under "Not part of a plan" | `+tag`, with the plan's `Plan State` where it has one | Yes |
| Purpose | The `Session Purpose`'s name | The order `Session Purpose` declares | The purpose's name | Yes |
| Repository | The repository the row shows, ignoring case | By name; the rows that name no repository close the list under "No repository" | The spelling its most recent row carries | Yes |
| Environment | The environment's id | By name, ignoring case, then by id | The name its most recent row carries | Yes, as Machine |
| None | None | One section, holding every row | None | No |
| Agent | The agent's name | The order the `Agent` enum declares | The agent's name | No |

- **When:** Standing holds the standing sessions that are not live. Live now holds the Running or Stalled sessions, whatever day they started.

A bucket or a section with nothing in it is not drawn, so no rows means no sections at
all. A renamed machine's Environment heading shows its current name, and two machines that share a name are
two sections. Each section carries its key, so a surface can tell apart two
sections whose headings match.

Under Plan, a section lists the plan's own session first, then its plan runs, then its
entries by step. Each part keeps most recently active first. Under When,
[a standing session leaves Standing only while it runs](domain.invariants.md#invariant-a-standing-session-leaves-standing-only-while-it-runs).

**An Agents section leads the list.** Before any grouping, every row whose
Session Purpose is Agent is taken out of its section into one leading "Agents" section, the dispatcher before the Brain tender and each most recently active first. It drops no
row and, with no Agent session in the view, draws no section. Every grouping applies it, None included
(local [ADR 0094 §14](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#14-alerts-use-the-notification-centre-and-the-screens-sit-in-sessions)).

**In the Open view, the scheduled runs close the list.** After any grouping,
every row whose session is a run of a desktop scheduled task is taken out of its
section into one trailing "Scheduled" section, most recently active first. The code
names of both steps and their section keys are [Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters). The step drops no row, does not draw a section it empties, and with nothing scheduled leaves the sections unchanged. Live and All never apply
it.

The surface folds that section every time it opens, and the detail panel never shows a
folded row. A session the surface is asked to focus that sits behind the fold unfolds
it.

It is a service because grouping spans sessions, and a pure one: no I/O and no state.
[Only When reads a clock and a time zone](domain.invariants.md#invariant-a-rows-day-is-read-against-the-moment-the-list-was-read),
and both are handed in. Plan, Purpose and When's Standing bucket read the
[Session Title Reading](domain.session-log.md#session-title-reading). It guarantees two properties:

- **Grouping rearranges and
  [never filters](domain.invariants.md#invariant-grouping-never-removes-a-row).**
- **Group order does not depend on group size.** When's buckets keep their own order,
  repositories, environments and plans sort by name, and agents and purposes follow
  their enums. A section therefore does not move as sessions come and go.

Invocation semantics: query/composition-oriented; invoked per view, never stored.
The grouping in force is the reader's choice, not part of this context's state.

## Session Request Queue

```meta
type: aggregate
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/features.md#start-a-session-from-an-entry, .devbook/domain/sessions/context.md#session-requests, .devbook/domain/sessions/domain.invariants.md#session-request-queue]
```

The sessions a person has asked for and no session has answered yet. It is the one
part of this context that is not a reading of evidence. A person creates a request
with a click, and a dispatcher outside the context turns it into a running session,
which the [Session Log](domain.session-log.md#session-log) then reads. The queue
never starts a session itself (local
[ADR 0094 §1](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#1-a-session-request-is-a-backlog-record-a-click-creates)).

The queue is this machine's: a request names a clone folder on this machine. It does
not replicate.

Invocation semantics: command-oriented. A click creates a request, and the person
moves it in the queue or cancels it. A dispatcher waits on the listener's long poll,
claims a request and reports its session, as local
[ADR 0094 §4](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#4-a-dispatcher-waits-on-a-long-poll-and-acts-through-a-session-host-port)
lays out. `link_session` from the started session links it.

- **The wait** hands out an answer delivery of the [Question Relay](#question-relay)
  before the Requested request at the head of the queue, and claims neither. A Manager
  names its own session on the call, which is its [dispatch wait](#loop-register).
  Every call it lets in is also [Dispatcher Contact](#dispatcher-contact).
- **A claim** the holder repeats is answered as held; the lease is not renewed.
- **A report** comes only from the dispatcher holding the claim.

Every answer carries the request's brief, built by the server from its kind and id, which a
dispatcher passes on and never writes. The route and the tools sit behind the
[`session-requests`](context.md#session-requests) flag.

**Queue order.** The person sets the order of the Requested requests in the Tasks
filter bar's session queue. Entry and plan requests share one order across every
repository on this machine. A new request joins at the end, and one the person never
moved keeps its place by when it was asked. [Only a Requested request
moves](domain.invariants.md#invariant-only-a-requested-request-moves). Only the app reorders: no dispatcher call moves a
request (local ADR 0094 §4).

**Paused.** The person can pause the queue as a whole and resume it, in the app only;
no dispatcher call pauses or resumes it. [A paused queue hands out no
request](domain.invariants.md#invariant-a-paused-queue-hands-out-no-request); answer
deliveries are still handed out.

Resumed, the route hands out the Requested request at the head of the queue again. The paused state is
this machine's: it survives a restart and does not replicate.

### Session Request

```meta
type: entity
aliases: [SessionRequest, session request, entry request, plan request, ship request, dispatcher, Manager session]
related: [.devbook/domain/sessions/domain.session-log.md#agent-session, .devbook/domain/work/features.task.md#copy-as-a-runnable-paste, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#2-each-kind-of-request-has-a-fixed-brief]
```

A person's ask for a session that runs one entry or one plan, or the app's own ask for a
session that ships a run's pull request. It carries:

- its **kind**, an entry request, a plan request or a ship request;
- the **entry id** of an entry request, or the **plan tag** of a plan request;
- for a ship request, the run's **entry id**, and the **block** — `fix-pr-checks`,
  `update-pr-branch` or `pr-merge-ready` — the **pull request number** and the **head
  commit** the event saw;
- the **repository**, as `owner/name`, and its **clone folder** on this machine;
- its **state**, and while Claimed, the dispatcher that claimed it and the lease's end;
- once Started, the **session id** the dispatcher reported;
- when the person asked;
- its **place in the queue**, once the person moved a request. A request with none is
  ordered by when it was asked.

[It carries nothing of the entry's text](domain.invariants.md#invariant-a-request-carries-no-entry-text):
the brief a dispatcher hands the new session is fixed by its kind, as local
[ADR 0094 §2](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#2-each-kind-of-request-has-a-fixed-brief)
gives it.

A plan session always runs unattended: it lands every entry on the plan's integration
branch and asks the person nothing.

A ship request is never a click. The Factory's ship flow queues one when a pull request of a
run at Dark fails its checks, falls behind or conflicts with its base, or gets a comment from
someone the repository trusts. It does so only for a run an entry request started, Started or
Linked. The ship request starts in that request's clone folder and closes with the entry
(local
[ADR 0094 §2](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#2-each-kind-of-request-has-a-fixed-brief)).
Its brief names the block, the repository, the number and the head alone.

**States.**

```mermaid
stateDiagram-v2
  [*] --> Requested: a click in the app
  Requested --> Claimed: a dispatcher claims it
  Claimed --> Requested: the lease runs out
  Claimed --> Started: the dispatcher reports the session
  Requested --> Started: the lapsed holder reports, nobody else claimed it
  Started --> Linked: the session calls link_session
  Requested --> Cancelled: the person cancels it
  Claimed --> Cancelled: the person cancels it
  Started --> Cancelled: the person clears it, its session never linked
  Linked --> [*]
  Cancelled --> [*]
```

- **Requested.** Waiting for a dispatcher. The long poll hands out the one at the head
  of the queue, and the person may move it.
- **Claimed.** One dispatcher holds it. The dispatcher may release it back to
  Requested before the lease ends. [Only a Requested request can be
  claimed](domain.invariants.md#invariant-only-a-requested-request-can-be-claimed).
- **Started.** The dispatcher reported the session it started.
- **Linked.** The started session called `link_session`. For a plan request, on any
  entry of its plan.
- **Cancelled.** The person cancelled it. A Started request can be cancelled too, when
  its session never called `link_session`. That stops no session, and a later
  `link_session` links nothing.

A pause is not a state of the request. It belongs to the [queue](#session-request-queue).

**The lease.** A claim holds the request for two minutes. [A lease that runs out
returns the request to Requested](domain.invariants.md#invariant-a-lapsed-claim-returns-the-request-to-requested),
and that invariant says when the lapsed holder's late report still counts.

**One open request per target.** [A second ask returns the open
request](domain.invariants.md#invariant-one-open-request-per-entry-or-plan).

**No expiry.** [A request never expires](domain.invariants.md#invariant-a-request-never-expires),
and [Linked and Cancelled are final](domain.invariants.md#invariant-linked-and-cancelled-are-final).

A **dispatcher** is whatever claims requests and starts their sessions. The first is
the **Manager session**, a long-lived Claude Desktop session running a skill; a direct
launch from the app is a later one. The context records a dispatcher only as the claim it
made and, anonymously, as [Dispatcher Contact](#dispatcher-contact): when any dispatcher
last waited on the route.

## Agent Limits

```meta
type: aggregate
aliases: [AgentLimitSettings, AgentLimitsReading, daily budget, per-item cap, failure pause, kill switch]
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.invariants.md#agent-limits, .devbook/domain/sessions/domain.md#session-request-queue, .devbook/domain/sessions/domain.md#loop-register]
```

What the person allows the orchestrating agents on this machine, and how much of it is left
(local [ADR 0094 §18–§20](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#18-backlog-and-the-herdr-ide-each-hold-a-budget-and-a-cap-and-the-stricter-holds)). The person sets four things, in Settings, *Agent limits*, the kill switch also on the
phone; no agent sets any of them. The herdr IDE keeps its own quotas beside them, set in herdr, and
the stricter of the two holds:

- a **daily budget**, in tokens, and a **per-item cap**, in tokens — each a whole number above
  zero, or none;
- the **kill switch**, on or off, and when it was set;
- a **resume** per repository: when the person last lifted its failure pause.

They are this machine's, kept in `backlog.db` (`SqliteAgentLimitStore`), and do not replicate.

**The reading** (`AgentLimitsReading`) sets them beside the evidence the context already holds:

- **Today's spend** — the uncached tokens (input, cache writes and output) of the
  [Delivery Runs](domain.session-log.md#delivery-run) placed on the current UTC day, the figure `list_run_usage`
  reports. A day no run recorded usage on has no spend, not zero.
- **An entry's spend** — the same tokens of every run whose references name the entry, on any day.
- **The paused repositories** — each repository whose last three dispatched
  [Session Requests](#session-request), in the order they were asked, failed. A request fails
  when its session's run finished `blocked`, or its session ended without finishing a run. It
  lands when the run finished `done` or `parked`, which resets the count. A cancelled
  request, or one whose session is still running, counts neither way. Only requests asked
  after the repository's last resume count.

**What it holds.** A Requested request is held, first match wins: by the kill switch; by its
repository's pause; by the daily budget once today's spend reached it; by the per-item cap once
its entry's spend reached it. A held request is not claimed and not handed out by the wait; a
reached limit stops no running session. A dispatcher's `check_in` answer carries the reading,
and while the kill switch is on its command is `stop` and no answer delivery is handed out or
claimed. Settings that cannot be read hold every request and delivery, so a failed read never
lets the kill switch lapse.

`AgentLimitsReader` reads the settings on every call and keeps the runs, requests and sessions it
read for 15 seconds, so a dispatcher that checks in or claims often does not reread every run
file.

## Question Relay

```meta
type: aggregate
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.invariants.md#question-relay, .devbook/domain/sessions/features.md#answer-a-sessions-question-from-elsewhere, .devbook/domain/notifications/context.md]
```

The questions sessions are waiting on, and when each one should reach the person
outside the session. A session registers a question through MCP `ask`. The relay
reads the person's [Presence](#presence) and decides whether the question stays in the
session for now or becomes a notification at once. The session asks the person in
place either way: the relay adds a second place to answer and never replaces the
first. It routes an answer given in Backlog back to the session (local
[ADR 0094 §8](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#8-a-question-is-registered-through-ask-and-presence-decides-when-backlog-publishes-it)).

The relay owns the waiting and the route. [Notifications](../notifications/context.md)
owns the notification, the replies and which reply becomes the answer. The relay
publishes through it as the Sessions source, about the session as subject, and takes
the accepted answer through the Sessions answer handler.

The relay is this machine's, like the [Session Request Queue](#session-request-queue):
presence is read on this desktop, and the questions are kept in the app's local
database. It sits behind the `notifications` flag and adds none of its own.

Invocation semantics: command-oriented, with one scheduled step. Hooks in the session
call `ask`, `get_answer` and `close` on the MCP listener. A timer publishes a question
whose notify delay has run out. The Manager claims and marks deliveries through the
dispatch wait route of the [Session Request Queue](#session-request-queue). The calls,
their shapes and the wait's hold are local
[ADR 0094 §9](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#9-an-answer-from-backlog-comes-back-as-a-delivery-and-the-first-answer-wins).
What the record leaves to this context:

- **`ask`:** It answers [the one question already registered for the same tool use](domain.invariants.md#invariant-one-waiting-question-per-tool-use).
- **`get_answer`:** It reads the question and routes nothing: an answer given in
  Backlog becomes a delivery whether anyone polls or not. It answers `open`,
  `answered` with the answers keyed by question text and a multi-select's labels
  comma-joined, or `closed` with its reason.
- **The wait:** A delivery carries the Claude desktop app's id for the session too, and
  [only a session the desktop app holds open gets one](domain.invariants.md#invariant-deliveries-come-before-session-requests-and-only-for-a-session-the-desktop-app-holds-open).
- **`claim_delivery`, `mark_delivery`:** A session that is gone gets `released`.
  [Only the dispatcher holding the claim may mark it](domain.invariants.md#invariant-only-one-manager-holds-a-delivery). `list_deliveries` lists the deliveries
  not yet delivered, or those Pending or Claimed, for a Manager that restarts.
- **The hook script:** The listener serves the hook script the desktop app embeds,
  behind its guard ([Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters)).

The hooks are one script the desktop app ships (ADR 0094 §10). On a question dialog
it registers the question through `ask` and returns at once without output, so the
dialog always opens; it never holds the dialog and never answers it. On any error it
exits 0 without output, so the session never waits on Backlog being up.

Five hooks are installed only at the user scope of the `backlog` server
registration, never in a repository's settings (local
[ADR 0094 §10](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#10-the-desktop-app-ships-the-question-hook)).
Registering the server adds exactly them, unregistering takes exactly them out and
keeps every other hook, and a rerun changes nothing. The script's path, its modes,
the hooks' timeouts and command line are [Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters).

### Waiting Question

```meta
type: entity
aliases: [WaitingQuestion, waiting question, relay question, delivery, answer delivery]
related: [.devbook/domain/sessions/domain.session-log.md#session-state, .devbook/domain/notifications/domain.md#notification, .devbook/domain/notifications/domain.md#answer]
```

One question a session asked the person and is waiting on. It carries:

- the **session id** of the session that asked;
- the **tool use id** of the question dialog, for a dialog;
- the **notification ids**, one per question published, once it is Notified;
- its **kind**: Dialog, one to four questions in a question dialog, or Prose, one
  question written at the end of a turn;
- its **route**: `session` when asked while the person was at the keyboard, or
  `backlog` when asked while they were away. The route decides when the question is
  published, never whether the session asks it;
- when it was **asked**, and when it **escalates**: the moment it becomes a
  notification if still open. That is the notify delay after it was asked, or at once
  when the person was away, but never before a project manager's hold ends;
- its **delivery state**, once Backlog accepted an answer for the Manager to send to
  the session;
- the **device** each answer came from, as the sync service authenticated it, or this
  desktop for an answer given here;
- its **state**.

**States.**

```mermaid
stateDiagram-v2
  direction LR
  [*] --> InSession: the session asks
  InSession --> Notified: escalate at passes
  InSession --> Answered: answered in the session or by a project manager
  Notified --> Answered: answered in the session or in Backlog
  InSession --> Closed: the session ends
  Notified --> Closed: the session ends
  Answered --> [*]
  Closed --> [*]
```

- **InSession.** Every question starts here, and nothing is published until its
  escalate at. While a project manager is checked in for the repository, Backlog holds
  every question here for at least one of its ticks, even when the person is away (local
  [ADR 0094 §17](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#17-a-question-or-a-gate-goes-to-the-project-manager-first)).
- **Notified.** Published as one notification per question, under the session as
  subject. [Coming back to the keyboard never takes it
  back](domain.invariants.md#invariant-presence-never-takes-a-question-back).
- **Answered.** Answered in the session, by a project manager while Backlog held it, or
  every one of its notifications has an accepted answer. [An answer given in the
  session closes the notifications with the answers](domain.invariants.md#invariant-an-answer-in-the-session-closes-the-question-everywhere),
  so every viewer shows where it was answered.
- **Closed.** The session ended. Its notifications close with it.

**How the answer returns.** An answer given in the session needs no return. Every
answer given in Backlog, to a Dialog or a Prose question on either route, returns
through a **delivery**: the relay records it for the Manager to send to the session.
A dialog still open in the session cannot take an answer from outside, so the
delivery ends that dialog first, as the person's own interrupt does, and the message
carrying the answer starts the session's next turn. How a host ends the dialog is
[Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters).

**Only a paired device answers.** An answer steers the agent, so
[it counts only from a device paired now, or this desktop](domain.invariants.md#invariant-only-a-paired-devices-answer-reaches-the-session).
The audit log on the MCP server page records a dropped answer as a `dropped answer`
naming the device.

**Delivery state.** A delivery is Pending until the Manager claims it, then Claimed.
It becomes Delivered once the Manager sent the message, or Released back to Pending
when the session could not be reached.
[Its lease and its release](domain.invariants.md#invariant-only-one-manager-holds-a-delivery)
keep a session that cannot be reached from waking the Manager on every call. A
question answered in the session first never gets a delivery. [An answer in the
session withdraws a delivery not yet
sent](domain.invariants.md#invariant-an-answer-in-the-session-withdraws-a-delivery-not-yet-sent),
and so does the session ending, so a stale answer never reaches the session later.

The Manager's capacity rule counts a dispatched session holding an open Waiting
Question as waiting, not working. The session list reads it [Waiting](domain.session-log.md#session-state)
and names the desktop app's id for it, the id the Manager started it under.

[A session has at most one open question per tool
use](domain.invariants.md#invariant-one-waiting-question-per-tool-use).

### Presence

```meta
type: value-object
aliases: [presence, away, at the keyboard, away after, notify after]
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md]
```

Whether the person is at this desktop's keyboard, as the desktop reads it at the
moment a question is asked. It is made of:

- the time since the last keyboard or mouse input on this desktop;
- whether the screen is locked;
- when the person last typed a prompt in the asking session, from hook telemetry.

The person is **away** after 10 minutes without input, or while the screen is
locked. Otherwise they are **at the keyboard**. Presence is read on the desktop only:
a phone never sees it and it never travels.

Two desktop settings shape the relay, each with its default:

| Setting | Default | What it decides |
| --- | --- | --- |
| Away after | 10 minutes | How long without input makes the person away. |
| Notify after | 15 minutes | How long an InSession question waits before it is published. |

[Presence picks the route once, when the question is
asked](domain.invariants.md#invariant-presence-picks-the-route-once). Equality is by
its parts.

The rule is platform-free and takes the platform's reading of the input, the
last input and each session's last prompt; the port and how the Windows head
answers it are [Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters). An input the platform cannot read counts as at the
keyboard, so the notify delay still publishes a question nobody answers. A
session's last prompt is forgotten when it ends or the app restarts.

The settings are kept in the desktop's workspace settings file and edited on the
Notifications settings page. Both take whole minutes (1 to 480). A value outside
those bounds is refused with the setting named.

## Schedule Register

```meta
type: aggregate
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/features.md#schedules-and-their-runs, .devbook/domain/sessions/requirements.md#schedules-and-their-runs]
aliases: [ScheduleRegister, schedule, scheduled run report]
```

The schedules this machine runs, as their runs reported them. It is evidence the runs send
about themselves, beside the records the agents leave. A run reports its start and its finish
through the MCP listener, from the `backlog-tools` hook pair of local
[ADR 0094 §11](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#11-scheduled-runs-report-themselves-and-backlog-reads-seven-states).
The register never reads Claude Desktop's own schedule or run files.

A schedule enters the register with its first start report, keyed by its schedule id. That
report carries the schedule's title, repository and cron, which a later report updates. The
register is this machine's, kept in the app's local database, and does not replicate.

Invocation semantics: command-oriented for the reports, query-oriented for the states. A
reading combines the reports with the session records the [Session Log](domain.session-log.md#session-log) reads, to
tell whether a run's session is archived, and with the clock, to tell a missed due time.

### Scheduled Run

```meta
type: entity
aliases: [ScheduledRun, run report]
```

One run of a schedule, identified by its session id. It holds:

- when it reported its start;
- when it reported its finish, with its verdict;
- the Needs-you lines its summary listed, in order;
- for a skipped run, that it skipped itself and which earlier run held it.

A run with a start and no finish reads No summary yet. A finish without a start is kept, because
the start report can be lost while the run goes on.

### Scheduled Run State

```meta
type: enum
aliases: [ScheduledRunState, schedule state]
```

What a run, and the schedule whose latest run it is, needs from the person:
`needs-you`, `held`, `failed`, `missed`, `review-ready`, `handled`, `no-summary-yet`.

- **Needs you** and **Review ready** hold only while the run's session is not archived.
- **Held** is the schedule's while its runs skip themselves for an unarchived run. Each skipped
  run reads Skipped, a line under the schedule.
- **Missed** is the schedule's alone. A schedule reads it 30 minutes past its cron's due time
  with no start report since. Backlog takes every schedule that has reported as enabled.
- **Handled** is any run whose session is archived, whatever it reported. A failed run also
  reads Handled once a later run of its schedule finished Review ready: one that began later and
  finished no earlier than the failure. Archiving is read first, so it wins when both apply.
  A failed run Handled by a later run is still unarchived, so a skip can still name it as its
  holder.

The states are a reading, never stored, as the [Liveness Assessment](#liveness-assessment)'s are.

## Loop Register

```meta
type: aggregate
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/features.md#loop-sessions, .devbook/domain/sessions/requirements.md#loop-sessions, .devbook/domain/sessions/domain.md#session-request-queue]
aliases: [LoopRegister, loop session, check_in]
```

The loop sessions this machine runs and their latest check-ins. A **loop session** is a session
whose Session Purpose is Agent: the Manager of local
[ADR 0094 §4](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#4-a-dispatcher-waits-on-a-long-poll-and-acts-through-a-session-host-port)
and the Brain tender, both under `/loop`. The goal tracker also runs under `/loop` but never
checks in, so the register never holds it.

A loop checks in two ways:

- **`check_in`**, an MCP tool it calls on every tick, with its state, its heartbeat and its
  limits;
- **the dispatch wait**, a Manager's call to the
  [wait route](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#4-a-dispatcher-waits-on-a-long-poll-and-acts-through-a-session-host-port).

The answer to `check_in` carries the `pause`, `resume` or `stop` the person last set. A
dispatcher's answer also carries the work waiting for it and, where Backlog measures one, the
[Capacity Reading](#capacity-reading) against the limits it sent. Setting the person's wish is the
register's one command. The loop obeys it, and this context still never stops a session.

Invocation semantics: command-oriented for a check-in and for the person's wish, query-oriented
for the states. The register keeps the latest check-in per session, in memory and in the app's
local database.

### Loop Check-in

```meta
type: value-object
aliases: [LoopCheckIn, check-in, heartbeat]
```

One check-in: the session id, when it arrived, the loop's own state as it says it, its heartbeat
and its limits. A limit the loop leaves out is Backlog's default. A dispatcher's check-in can
name the [account](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#21-each-start-runs-under-the-claude-account-set-for-it)
it starts its sessions on; that part is not built. It also keeps the
[Capacity Reading](#capacity-reading) Backlog took when it arrived, and the number of session
requests then waiting. None wait while the queue is paused, and the number is unknown when the
queue could not be read.

A dispatch wait is a check-in with only the session and the time. It moves the time of the
session's last `check_in` and keeps the rest, its limits and reading included. It also keeps
when that `check_in` arrived, because what the check-in said about holding stands only until
its own heartbeat has passed. A wait for a session that never called `check_in` records
nothing. Equality is by all its parts.

### Capacity Reading

```meta
type: value-object
aliases: [CapacityReading, capacity, room]
```

How much room the machine has, measured by Backlog itself at a check-in:

- the dispatched sessions working, with Waiting sessions not counted; a session a herdr terminal
  runs counts only while herdr reports it working, since an idle herdr terminal stays open after
  its turn;
- plan usage, the weekly all-models percentage Claude itself reports for one account;
- CPU, its busy share over the last 30 seconds;
- free memory.

The account is the one the check-in names, else the one the checking-in session runs on. Claude's
percentage counts until its own reset time. Plan usage reads unavailable when that percentage is
missing or unreadable, carries no reset time, or is past it
([ADR 0094 §13](../../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#13-the-app-measures-capacity)).
This source is not built yet: the code still reads the [Weekly Usage](#weekly-usage) estimate.

Against the limits the loop checked in with, it says whether there is room, and which limit is
reached when there is none. A figure Backlog cannot read is left out and holds nothing back.
Equality is by its parts.

### Loop State

```meta
type: enum
aliases: [LoopState]
```

How a loop session is doing: `listening`, `holding`, `stalled`, `not-running`.

- **Listening:** it checks in, and nothing holds it.
- **Holding:** it checks in, work waits, and its [Capacity Reading](#capacity-reading) has no
  room. Where that reading cannot decide, the loop's own word that it holds decides. A reading
  cannot decide when there is none, when a figure reads unavailable and no limit is reached, or
  when a limit is reached and the work waiting is unknown. Either holds only until the last
  `check_in`'s own heartbeat has passed.
- **Stalled:** the [Liveness Assessment](#liveness-assessment) finds its process alive, and
  nothing checked in past its heartbeat plus 10 minutes.
- **Not running:** it has no process, or its session is archived.

A dispatch wait keeps a loop off Stalled, but not Holding. The Brain tender has no queue, so it
never reads Holding. Like a session's state, a loop's state is a
reading, never stored.

## Machine Registry

```meta
type: aggregate
related: [.devbook/domain/sessions/domain.invariants.md#machine-registry, .devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/insights/features.md#personal-productivity-dashboard, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#3-who-owns-a-shared-thing, .devbook/arc42/adr/0103-dev-pcs-is-a-second-app-in-this-repository.md]
aliases: [MachineRegistry, IMachineRegistry, machine list]
```

The machines this installation knows: this device first, then each machine whose session
records Sync replicated here, by name. It answers the current machine, and every machine
known since a date.

Nobody registers a machine. The [Session Log](domain.session-log.md#session-log)'s records fill
the list on each reading, so a machine with no record since that date is not on it. When the
records cannot be read, the list holds this device alone.

Insights' machine filter reads the list. The rule it keeps is in
[its invariants](domain.invariants.md#machine-registry).

### Machine

```meta
type: entity
aliases: [machine_id, MachineId]
related: [.devbook/domain/sessions/domain.invariants.md#invariant-a-machine-is-known-by-its-device-identity, .devbook/domain/sessions/domain.md#environment, .devbook/domain/work/domain.md#device]
```

One of the person's machines. It is built over Sync's device identity, the
[Device](../work/domain.md#device) the shared kernel mints once per installation:

- `MachineId` is that identity, a GUID that survives a rename;
- `name` is for a person to recognise and never a key, because two machines can share a
  name. It is what the operating system calls this device now. For another machine it is the
  name on its records, or the id where they carry none.

How a machine is configured is [Dev PC Management](../dev-pc-management/context.md)'s, which owns
no Machine.

## Session Activity Publishing

```meta
type: domain-service
related: [.devbook/domain/sessions/features.md#session-activity-enrichment, .devbook/domain/sessions/domain.md#liveness-assessment, .devbook/domain/sessions/dependencies.md]
```

> **Not built yet:** no session publishes activity; [TDR 0024](../../arc42/tdr/0024-the-collections-mcp-reporting-path-is-unbuilt.md) records the debt.

**How optional session activity reporting works**

```mermaid
sequenceDiagram
    participant Session as Running session
    participant Capability as Reporting Capability
    participant Publisher as Session Activity Publishing
    participant MCP as Collections MCP

    Session->>Capability: is reporting configured and reachable?
    alt reporting enabled
        Session->>Publisher: started / meaningful activity / finished
        Publisher->>Publisher: sanitize, assign event_id and sequence
        Publisher->>MCP: append or upsert activity update
        MCP-->>Publisher: acknowledged
    else reporting disabled
        Capability-->>Session: local-only session
    else reporting degraded
        Publisher->>Publisher: keep local session work moving
        Publisher-->>Session: reporting marked degraded
    end
```

- **Reporting is milestone-based, not transcript-shaped.** The session emits start, meaningful deltas and finish. Token streams and tool bodies would bloat the evidence without improving the answer.
- **Capability is checked as a path state, not guessed from missing events.** No
  external updates can mean "not configured" or "temporarily unreachable".

Emits sanitized activity updates for a running session to the optional Collections
MCP when that session has reporting configured and reaches a meaningful milestone.

It publishes only the coarse facts this
context is willing to read back later as activity evidence. It never publishes:

- prompts;
- transcripts;
- tool output bodies;
- secrets.

Invocation semantics: event-triggered policy/process-manager behavior. It is invoked
from session milestones, queued asynchronously, and retried without blocking session
work. It may fall back to local-only behavior when reporting is unavailable.

## Session Activity Enrichment

```meta
type: domain-service
related: [.devbook/domain/sessions/features.md#session-activity-enrichment, .devbook/domain/sessions/domain.md#liveness-assessment, .devbook/domain/sessions/dependencies.md]
```

> **Not built yet:** no code merges external activity; [TDR 0026](../../arc42/tdr/0026-session-activity-enrichment-is-unbuilt.md) records the debt.

**How external activity enriches a reading**

```mermaid
sequenceDiagram
    participant Reader
    participant Log as Session Log
    participant Local as Local agent records
    participant MCP as Collections MCP
    participant Merge as Session Activity Enrichment
    participant Liveness as Liveness Assessment

    Reader->>Log: what have my agents been doing here?
    Log->>Local: read local session evidence
    Local-->>Log: sessions found
    opt activity reporting available
        Log->>MCP: read activity streams for known sessions
        MCP-->>Merge: activity entries by session identity
        Log->>Merge: local sessions + external activity
        Merge-->>Log: enriched sessions + reporting capability
    end
    Log->>Liveness: assess local activity windows
    Liveness-->>Log: running / stalled / finished
    Log-->>Reader: Session Catalog with optional enrichment
```

- **The enrichment path starts from known local sessions.** The MCP adds depth to a
  row the log already has and builds no second session list.
- **Ordering and de-duplication belong to the merge, not to the storage.** The
  Collections MCP may deliver duplicates or late arrivals; the Sessions
  context gives them their meaning.

Layers optional `Session Activity Stream` evidence onto the locally read `Agent
Session` so the row can say more than the local record.

The service de-duplicates entries by external `event_id`, and orders them by
per-session sequence and occurrence time. It derives the `Session Enrichment Summary`
and `Reporting Capability` that belong on the session. Local evidence stays
authoritative for whether the session exists, where it worked, and what `Session
State` it reads as. External activity enriches those facts and never replaces them.

Invocation semantics: query/composition-oriented; evaluated per reading when external
activity evidence exists, and skipped entirely when it does not.

## Shared Value Objects

```meta
type: shared-value-objects
```

> Value Objects used by more than one aggregate in this bounded context.

No value object is shared yet: the Session Log's are documented under it, and the
[Session Request Queue](#session-request-queue) shares none of them.

## Shared Enums

```meta
type: shared-enums
```

> Enums used by more than one aggregate in this bounded context.

`Agent` and `Session State` belong to the Session Log alone, so they are documented
under it. The Session Request's states are its own.

## Ubiquitous Language

```meta
type: ubiquitous-language
```

### Environment

```meta
type: term
aliases: [environment, machine_name, environment_id]
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/repositories/domain.md#environment, .devbook/domain/work/domain.md#device]
```

Where an agent ran. Today that is a development PC, named as that machine names
itself.

It also carries a stable identity beside the name it displays: `EnvironmentId`, the
product-wide device identity issued by the shared kernel
([Device](../work/domain.md#device)), which no bounded context owns.
[Grouping keys on the id](domain.invariants.md#invariant-an-environment-is-told-apart-by-its-id).

**This is not a repository's Environment.** That one is a launchable
destination of a [registered repository](../repositories/domain.md#environment), such as its local harness, a staging app or a cloud dashboard. This one is the place a session happened. The words collide and the concepts do not. The `related` link above leads a reader from either to the other.

It is also not the [Machine](#machine), though today every environment is one. A Machine is
one of the person's devices. An environment is wherever an agent can run, perhaps a container
or a hosted runner later. Where the two name the same box, `EnvironmentId` and `MachineId` are
the same device identity.

### Stale Threshold

```meta
type: term
aliases: [StaleAfter]
related: [.devbook/domain/sessions/domain.md#liveness-assessment]
```

How long a session with liveness evidence may be silent before it reads as `stalled`
rather than `running`.

It is a policy, so it is this context's, not a rendering detail. The control
library that draws a stalled chip refuses to own it: deciding
"how long is too long" needs a clock and a product opinion, and neither belongs in a
component.

### Collections MCP

```meta
type: term
aliases: [collections mcp, collection store, activity collection]
related: [.devbook/domain/sessions/dependencies.md]
```

> **Not built yet:** nothing reports into a Collections MCP; [TDR 0024](../../arc42/tdr/0024-the-collections-mcp-reporting-path-is-unbuilt.md) records the debt.

The optional MCP-backed collection a session can report sanitized activity into and the
Sessions context can read back from.

It is a transport and storage capability, not the owner of session meaning, which stays in this context.

### Session Limit

```meta
type: term
aliases: [AgentSessionLimits, PerAgent, OpenBeyondCap]
related: [.devbook/domain/sessions/features.md#say-how-much-was-left-out, .devbook/domain/sessions/domain.session-log.md#session-catalog]
```

How many of an agent's most recent sessions a reading for a list will describe.

**[An open session is never dropped by the limit](domain.session-log.invariants.md#invariant-an-open-session-is-never-dropped-by-the-session-limit).**
The [Session Catalog](domain.session-log.md#session-catalog) counts the open ones older
than the newest session the limit dropped.

The limit applies per agent, not overall. An environment can hold hundreds of records, in unequal numbers per agent. A single overall limit would be filled by whichever
agent kept more history, and would quietly empty a list whose purpose is showing both.

The limit says how much is described and never claims how much exists:
[the log says how complete it is](domain.session-log.invariants.md#invariant-the-log-says-how-complete-it-is).
It applies to the list's reading only, and
[a reading since a horizon is never capped by it](domain.session-log.invariants.md#invariant-a-reading-since-a-horizon-is-never-capped-by-the-session-limit)
([Session History](#session-history)).

### Session History

```meta
type: term
aliases: [AgentSessionLimits.History, ReplicatedSessionLimits.History, AgentSessionQuery.Since]
related: [.devbook/domain/sessions/features.md#say-how-much-was-left-out, .devbook/domain/sessions/domain.md#session-limit, .devbook/domain/sessions/domain.md#reading-depth]
```

How far back a reading since a horizon is promised to reach on every source: 26
weeks, the longest period Insights offers.

Insights' longest window and this promise move together. A longer window
would show figures for weeks no source was asked to keep, and a 26-week window has no earlier 26 weeks to compare
with.

[A reading since a horizon describes every session active at or after it](domain.session-log.invariants.md#invariant-a-reading-since-a-horizon-is-never-capped-by-the-session-limit),
so a consumer that counts is never handed the session limit as its total. A
source that keeps another environment's records has to keep two sets: the newest
sessions up to the limit, and everything inside the history. A fleet count is only as complete as the least complete store behind it.
Like the list's reading, it can be asked for at either [reading depth](#reading-depth):
the depth changes what each session carries, never which sessions are answered.

### Reading Depth

```meta
type: term
aliases: [AgentSessionDetail, AgentSessionQuery.Detail, AgentSessionQuery.TimestampsOnly]
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/domain.md#session-limit, .devbook/domain/sessions/domain.md#session-history, .devbook/domain/sessions/domain.session-log.md#session-identity, .devbook/domain/sessions/domain.session-log.md#session-state, .devbook/domain/sessions/domain.session-log.md#activity-window, .devbook/domain/sessions/dependencies.md]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentSessionSourceTests.The_timestamps_depth_keeps_the_shape_it_was_asked_of, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionRecordsTests.The_keeper_reads_its_sessions_at_full_depth, unit:dotnet:Backlog.Modules.Sessions.UnitTests.Sync.SessionSyncReadingDepthTests, unit:dotnet:Backlog.Modules.Work.UnitTests.FileSystem.LinkedSessionStatesTests.The_states_are_read_from_the_inventory_at_the_timestamps_depth]
```

How much of each session a reading carries: **full**, which is what a reading is
unless it asks otherwise, or **timestamps**. A timestamps reading carries what a
source knows without opening a transcript. That is the session's `Session Identity`,
`Session State` and `Activity Window`, each exactly as a full reading gives
it. The list's reading and a reading since a horizon can each be asked for at either
depth.

It is a depth, not a third kind of reading, because it decides which fields a session
carries, never which sessions are answered. A source that ignores it answers more
than was asked for, which is still right. Getting a horizon wrong answers the wrong set of sessions.

What only a transcript states is **absent** from a timestamps reading, never guessed.
The reading leaves out the branch, the turn count, the entry point and the work. A
past session's folder is empty, so its title falls back to the short id. A source
that holds one of those fields without opening anything, as a
`Session Record` does, may still answer it. This is the log's rule against filling a gap.

**A record is never built from a timestamps reading.** This environment amends its
own `Session Record` and a push builds the records it sends, each from a full reading
of its own. A thin reading would carry its absences into this log and every
other machine's. The timestamps depth is for a consumer that asks only when and in
what state: a task's linked-session badge, or a roadmap entry dated by its sessions.

### Human Turn

```meta
type: term
aliases: [human turn, HumanTurn]
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/work/domain.md#working-stretch, .devbook/domain/work/domain.md#actual-hours, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentActivitySourceTests.A_prompt_the_person_made_is_a_human_turn_and_its_prompt_source_is_not_what_says_so, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentActivitySourceTests.A_task_notification_or_a_hand_back_is_not_a_human_turn, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentActivitySourceTests.A_scheduled_tasks_opening_prompt_is_not_a_human_turn, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentActivitySourceTests.An_answer_to_the_agents_question_is_a_human_turn_and_no_other_tool_result_is, unit:dotnet:Backlog.Modules.Sessions.UnitTests.FileSystem.AgentSessionRecordStoreTests.Human_turns_are_kept_with_the_record, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentSessionSourceTests.A_transcript_counts_its_human_turns_and_nothing_else, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentSessionSourceTests.A_transcript_that_records_no_human_turn_has_no_turn_count, unit:dotnet:Backlog.Modules.Sessions.UnitTests.AgentSessionSourceTests.A_copilot_session_has_no_turn_count]
```

A turn the person made in a session: starting the session, or a follow-up prompt.
The person's answer to a question the agent asked is one too. In a Claude
transcript a start or a prompt is a user turn whose `origin.kind` is `human`.
An answer is the tool result of the agent's `AskUserQuestion` call.

A turn that automation sent is not a human turn. Neither is a task notification,
a subagent's hand-back, a scheduled run or any other tool result. A prompt differs: it ends a [wait](#wait) whoever sent it, and most prompts
are sent by an SDK or a skill.

Sessions
[keeps only the instant of each human turn](domain.session-log.invariants.md#invariant-a-human-turn-is-kept-as-its-instant-alone),
never its text. A session
whose transcript does not record who made a turn has no human turns; a Copilot
session is one. A session's turn count is the number of its human turns, absent where
it has none.

Screens call these turns **prompts**, as in "9 prompts": the Work links row, Insights and
the roadmap's hours. That stays the reader's word now that an answer to the agent's
question counts too, because the person sent the agent that answer as well. This model
says human turn, because a prompt here may also come from automation.

Work draws the person's
[working stretches](../work/domain.md#working-stretch) from these instants, and
Insights' [Hours worked](../insights/features.md#hours-worked) part
counts the same stretches.

### Activity Run

```meta
type: term
aliases: [AgentActivityRun]
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/domain.md#wait, .devbook/domain/work/domain.md#working-stretch]
```

A stretch in which an agent was producing. This context derives it from the agent's
own transcript: a run of transcript events with no gap longer than five minutes. Runs
of one session never overlap each other. Runs of two sessions may, and that overlap
is part of what they measure.

It is not a [Delivery Run](domain.session-log.md#delivery-run), which is another tool's record of a piece of
work. Every activity run is an instant pair, never content, so it may travel on a
replicated record.

### Wait

```meta
type: term
aliases: [AgentActivityWait]
related: [.devbook/domain/sessions/domain.md#activity-run, .devbook/domain/sessions/domain.md#human-turn]
```

A stretch in which the agent had stopped and nothing had prompted it yet. A wait is a
gap that ended in a prompt. A gap that ended in anything else is idle or abandoned time,
and is not a wait.

A prompt ended it, not necessarily a person: most are an SDK or
a skill sending the next message. So a wait never claims that a person kept the agent
waiting. A [human turn](#human-turn) is what says a person acted. Copilot cannot mark
where a wait begins, so a Copilot session carries an empty list of waits.

### Session Record

```meta
type: term
aliases: [AgentSessionRecord, AgentSessionRecords]
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/features.md#sessions-from-another-machine]
```

What this machine keeps about one of its own sessions after the agent's files are gone.
It holds the session as last read, with its working folder and title, and what its transcript
was last folded into. That is its runs, waits, limit hits and human turns. It is kept
on the machine whether sync is on or not, and is keyed on the `Session Identity`.

The record never leaves the machine as itself, so the sync whitelist does not apply to
it; sync carries the whitelisted record built from it. The [Session Log](domain.session-log.md#session-log) says how a reading amends the
record and when it answers for a session.

### Phase Map

```meta
type: term
aliases: [phases]
related: [.devbook/domain/sessions/domain.md#stage-resolution]
```

The delivery engine's configuration of how each phase of a flow runs. It binds the agent, the
model and the effort per phase, and is kept under `phases` in the repository's
`.devbook/config.json`. An entry may carry a **qualifier** after a colon, which narrows
it to one kind of change. `phase-drafting:domain`, for example, binds the drafting phase
for a change to the `domain/` folder. A person may merge an overlay of their own over
the team default. A run records the phase map it resolved, and
[Stage Resolution](#stage-resolution) compares each stage against it.

This context reads the phase map off a run and never writes or resolves one.

### Revise Round

```meta
type: term
related: [.devbook/domain/sessions/domain.md#stage-resolution, .devbook/domain/sessions/domain.md#cost-baseline]
```

One more pass a run makes after a person asks for changes at the gate, the Personal
Validation stage. Work done under the gate is a revise round's. A stage re-entered for
a revise round counts it among its re-entries.

### Dispatcher Contact

```meta
type: term
aliases: [DispatcherContact, dispatcher contact, silent dispatcher]
related: [.devbook/domain/sessions/domain.md#session-request-queue, .devbook/domain/sessions/requirements.md#start-a-session-from-an-entry, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md]
```

When a dispatcher last reached this app on the wait route: now, while a call is held.
It is kept in memory, on this desktop only, and forgotten on restart, which reads as
"not heard since the app started". It names no dispatcher, because the route is called
with the listener's token alone.

A dispatcher is **silent** after two minutes without contact, counted from the app's
start when none came. Two minutes is longer than the route's 50-second hold, so a
dispatcher between two calls never reads as gone. Not [Presence](#presence), which is
the person's.
