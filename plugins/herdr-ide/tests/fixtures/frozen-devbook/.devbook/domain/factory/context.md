# Factory

```meta
index: root
type: context
c4: [backlog.desktop.factory]
code: [src/Modules/Factory]
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#22-the-repository-commits-its-factory-configuration-and-backlog-keeps-the-autonomy-record, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#24-only-the-person-raises-a-level-and-the-ceiling-caps-it, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#25-the-sequencer-tools-need-factorysequence, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#26-gates-reuse-what-backlog-already-asks-and-watches, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#27-backlogs-merge-queue-merges-and-no-agent-does, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#28-in-herdr-a-run-reaches-the-sequencer-through-backlog-herdrsequencer, .devbook/arc42/05-building-block-view.md#desktop-app, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts]
```

Factory sequences each repository's delivery runs by the
[factory configuration](domain.md#factory-configuration) that repository commits. It
also decides how much of a run Backlog hands over. It answers devbook's delivery
sequencer for every run it pins, holds the run's gates, and at the highest
[autonomy level](domain.md#autonomy-level) carries a pull request to merged.

Inside the boundary:

- the factory configuration as Backlog reads, checks and proposes it, and the
  [draft](domain.md#draft) this device keeps beside it;
- each repository's [autonomy record](domain.md#autonomy-record): the person's level,
  the committed policy, and the protected paths;
- each [sequencer run](domain.md#sequencer-run): what it pinned, where it stands in
  its lane, and the answer each gate holds;
- the [ship watch](domain.md#ship-watch) over a run's pull request, the
  [merge queue](domain.md#merge-queue)'s merges, and each
  [repository pause](domain.md#repository-pause).

Outside it:

| Concern | Answered by |
| --- | --- |
| A pull request's state, readiness and merge commands | [Repositories](../repositories/domain.md#pull-request-status) |
| A run's record, its Personal Validation question, the resume and ship requests | [Sessions](../sessions/domain.md#session-request) |
| The project manager's check-in and its spend limits | [Sessions](../sessions/context.md) |
| Telling and asking the person | [Notifications](../notifications/context.md) |
| An entry's status, and the facts behind the Work gates | [Work](../work/context.md) |
| Carrying the autonomy record between devices | [Sync](../sync/context.md) |
| The factory contract: schema, blocks, refusal codes and walk | devbook's delivery plugin, which Factory conforms to |

```mermaid
flowchart LR
    Person -->|edits| Config[Factory configuration]
    Config -->|pull request merges| Repo[Repository]
    Person -->|raises or lowers| Record[Autonomy record]
    Repo -->|pinned at start_run| Run[Sequencer run]
    Record -->|effective level| Run
    Run -->|gate| StandIn[Stand-in]
    Run -->|pull request opened| Watch[Ship watch]
    Watch -->|cleared head| Queue[Merge queue]
    Queue -->|red target| Pause[Repository pause]
    Run -->|blocked in a row| Pause
```

A run follows only what it pinned, and a pause stops new runs and merges alike.
The level reaches a run only downward; the
[invariants](domain.invariants.md#autonomy-record) hold that.

No stand-in reviewer is wired yet. Every review answers that none is available, so at
Factory and Dark Personal Validation waits for the person or a project manager.

## Factory

```meta
type: feature-flag
key: factory
default: off
related: [.devbook/domain/factory/features.md#factory-map, .devbook/domain/factory/features.md#editing-the-configuration, .devbook/domain/factory/features.md#autonomy, .devbook/domain/factory/features.md#pause-and-resume, .devbook/domain/factory/features.md#sequencing-delivery-runs, .devbook/domain/factory/features.md#shipping-to-merged, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.TakeoverSurfaceRegistrationTests.Each_takeover_registers_in_the_takeover_group_behind_its_flag]
```

On, the shell offers the Factory tab and the sequencer tools join the MCP endpoint.
Off, the tab is left out and the tools leave the endpoint. A run then finds no
sequencer in Backlog, and walks its committed configuration or the delivery engine's
built-in order.

It is off by default and marked `DEV` in `AppFeatures.cs`, the settings screen's mark
for a feature still under construction
([Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).
The key is `FactoryFeatures.Factory` in `Backlog.Modules.Factory.Contracts`.

## Over MCP

Six use-case files at the module's root answer five of the six `delivery.sequencer@1`
operations on the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel):
`GetConfiguration`, `NextStep`, `CompleteStep`, `WaitGate` and `DecideGate`, plus
`ListHeldGates`, each a `Tool` that sends its own handler.
They sit behind the [`factory`](#factory) flag and need the `factory:sequence` scope,
which only the Backlog delivery grant holds. The sixth, `start_run`, stays the Sessions
delivery surface's tool under `runs:write`.

A ship block names its brief, the repository, pull request and head, in place of a run
id on `next_step` and `complete_step`.

## Interfaces

- **Factory surface.** `FactorySurface.razor`, the `factory` takeover: the map or grid,
  the settings panel, the autonomy control, the ship band and the four figures. It
  sends the use cases its Contracts publish, from `ReadFactoryConfiguration` to
  `ResumeFactory`, and holds none of the ports.
- **Published language.** `Backlog.Modules.Factory.Contracts`: the tab's twelve use
  cases, and the ports their handlers send through, `IFactoryConfigurations`, `IFactoryAutonomy`, `IAutonomyLevelChanges`,
  `IFactoryPauses` and the `AutonomyRecord` with its replica kind. No MCP tool, import
  or sync pull depends on `IAutonomyLevelChanges`, `RaiseAutonomy` or `LowerAutonomy`;
  an architecture test holds every tool's source to that.
- **Timers.** The ship watch timer looks over every sequenced run for the ship flow and
  the merge queue, and the parked-run watch resumes a run whose parked fact cleared.

## Dependencies

### Outbound dependencies

| Depends on | DDD pattern | Mechanism and contract |
| --- | --- | --- |
| [Repositories](../repositories/context.md) | Customer/Supplier | `IFactoryProposals`, `IOpenPullRequestCount`, `IShipPullRequests`, `IMergeQueueActs` |
| [Sessions](../sessions/context.md) | Customer/Supplier | `IRunRecords`, `IRunResumer`, `IShipSessionQueue`, `IProjectManagerGates`, `IAgentSpendLimits` |
| [Work](../work/context.md) | Customer/Supplier | `IEntryStatusMover`, `IGateFacts` |
| [Notifications](../notifications/context.md) | OHS + Published Language | `IGateNotices`, `IShipNotices`, `IMergeQueueNotices` over `NotificationPublishing`, Notifications' publish, close and answer use cases |
| [Sync](../sync/context.md) | OHS + Published Language | `IFactoryConfigurationReplication`, kind `autonomy` |
| GitHub | ACL | `IFactoryConfigurationFiles`, `IAutonomyRepositoryFactsSource` |

The adapter folders of `Backlog.Modules.Factory`, `Repositories/`, `Sessions/`, `Work/`,
`Gates/`, `Notifications/`, `Sync/`, `GitHub/` and `Git/`, implement each port against
the supplier's `.Contracts`.

### Inbound dependents (known)

| Consumer | DDD pattern | What it relies on |
| --- | --- | --- |
| Desktop shell | OHS + Published Language | The Factory surface behind the `factory` flag |
| [MCP channel](../../arc42/05-building-block-view.md#mcp-channel) | OHS + Published Language | The six sequencer use cases under `factory:sequence` |
