# ADR 0096: Entry text, import and the roadmap

```meta
date: 2026-12-20
related: [".devbook/domain/work/context.md", ".devbook/domain/work/domain.md", ".devbook/domain/work/domain.task.md#task", ".devbook/domain/work/domain.task.md#source-ref", ".devbook/domain/work/domain.task.md#projection-ref", ".devbook/domain/work/domain.plan.md#plan", ".devbook/domain/work/domain.plan.md#roadmap-item", ".devbook/domain/work/domain.plan.md#roadmap-tag", ".devbook/domain/work/domain.md#roadmap-item-gathering", ".devbook/domain/work/domain.md#working-week", ".devbook/domain/work/domain.md#day-override", ".devbook/domain/work/domain.md#working-stretch", ".devbook/domain/work/domain.md#actual-hours", ".devbook/domain/work/domain.md#linked-task", ".devbook/domain/work/domain.md#task-connector", ".devbook/domain/work/dependencies.md", ".devbook/domain/work/features.task.md#import", ".devbook/domain/work/features.task.md#repository-resolution-on-import", ".devbook/domain/work/features.task.md#re-importing-an-updated-plan", ".devbook/domain/work/features.task.md#linked-tasks", ".devbook/domain/work/requirements.task.md#linked-tasks", ".devbook/domain/work/features.plan.md#laying-out-imported-plans", ".devbook/domain/work/features.plan.md#placing-a-plan-in-time", ".devbook/domain/work/features.plan.md#reading-a-plans-steps-inside-its-item", ".devbook/domain/work/features.plan.md#laying-out-a-plan-whose-tasks-arrived-first", ".devbook/domain/work/features.plan.md#reading-the-near-term-closely", ".devbook/domain/work/features.plan.md#blocking-and-unblocking-a-day", ".devbook/domain/work/features.plan.md#setting-days-off-in-a-list", ".devbook/domain/work/requirements.plan.md", ".devbook/domain/work/context.md#story-points-a-week", ".devbook/domain/insights/features.md#hours-worked", ".devbook/domain/insights/domain.md#office-hours", ".devbook/domain/sessions/domain.session-log.md#activity-window", ".devbook/design/content-editing.md#structured-metadata-sigils", ".devbook/design/content-editing.md#scheduling-and-dependency-tokens", ".devbook/arc42/05-building-block-view.md", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/arc42/adr/0100-inbox-capture-and-clarify.md", ".devbook/arc42/adr/guidelines/0005-persistence.md"]
c4: [backlog.desktop.work, github]
c4-touches: [backlog.desktop.devbook, backlog.desktop.insights, backlog.desktop.sessions, backlog.taskStore, backlog.cloud]
```

An entry is its Markdown, and Work owns that text format, its parser and every use case over
it. A plan is the same text with more than one entry, imported by one path that clears what
nobody started and writes the new version. On the roadmap an imported plan is one Roadmap Item
joined to its tasks by the plan tag; the importer places its window from the effort the tasks
registered, the person's pace and the person's working week. Items from GitHub and spec-manager
arrive as linked tasks through one connector contract.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. A **local** decision; every bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0002 (the entry text language), 0007 (import reuses the grammar), 0013
(an imported plan is one Roadmap Item), 0019 (the roadmap counts the working week) and 0020
(external items arrive as linked tasks). The rules a person meets — intake, repository
resolution, the per-status re-import, placement, the axis and the linked-task screens — live in
Work's and Insights' chapters this record links; it keeps the architecture.

**The rules of a task lived wherever a screen needed them.** The desktop UI held the 980-line
parser, created aggregates and called their mutators by hand. A second client would have had to
reimplement the format, and an invariant added to the task could be bypassed by any caller.

**A plan is a fact an entry can already hold.** A prompt is a `prompt` entry, its order is
`after:`, a setup step is a sub-item. A dedicated plan file would be a second grammar for the
same fact.

**An imported plan had no place in time.** A person created a Roadmap Item by hand, typed its
tag and guessed a window, and the item showed nothing of how the plan was going.

**A bar counted calendar days.** A person who works five days read every bar as too short, and a
holiday or a worked Saturday made it wrong by a day.

**Work also lives in GitHub and spec-manager.** Neither reached the Tasks list, My Day or the
roadmap. Capture freezes an item the day it is triaged, and a federated pane holds no tasks.

## Decision

```meta
```

```mermaid
flowchart LR
    Paste["Pasted or uploaded entry text"] --> Parser["EntryTextParser<br/>Work.Contracts"]
    Parser --> Import["ImportPlan<br/>task entries"]
    Import --> Store["One task store"]
    Import -->|plan entries, touched tags| Intake["IRoadmapPlanIntake"]
    Intake --> Items["ImportPlanItems<br/>Roadmap Items, placed"]
    Pace["planning-pace<br/>pace + working week"] --> Items
    GH["GitHub issues"] --> Conn["ITaskConnector"]
    SM["spec-manager"] --> Conn
    Conn --> Sync["SyncLinkedTasks"] --> Store
    Store -->|gathered by tag| Items
```

### 1. Work owns the entry and its text format

```meta
```

**The module owns the entry, its text format and every use case over it. A host dispatches use
cases and holds DTOs.**

- **The text format is Work's published language.** `EntryTextParser` sits in
  `Backlog.Modules.Work.Contracts/Tasks`, beside the vocabulary (`TaskType`, `Priority`,
  `TaskStatus`) and the DTOs a caller gets instead of the aggregate. It is text in, text out,
  with no aggregate in reach; the half that touches the aggregate lives in the module.
- **This deliberately places a parser in a contracts project.** Inherited ADR 0004 reserves
  contracts projects for contracts. Here the entry text *is* the contract: an editor that cannot
  read and write it cannot edit an entry. The phone and the Inbox call the same parser.
- **Every change to an entry goes through a use case** (ADR 0085 §5), so an invariant on the
  task holds. Saving an entry from its text is the slice nearly every keystroke ends in.
- **A UI library sees the module's published surface only; the composition roots reference the
  module**, because picking the storage adapter is theirs. The rule protects reach, not
  references: nothing outside the module manipulates its aggregate.

### 2. Import reuses the grammar: a plan is multi-entry text

```meta
```

**A plan is not a file format. It is entry text with more than one `#`-titled entry.** Import
splits it with `SplitSegments`, parses each segment and creates or updates tasks. An uploaded
file and a paste feed the one path ([Import](../../domain/work/features.task.md#import)).

- **`after:` resolves in two passes, in Import, not in the parser.** Pass one parses every
  segment and collects its `id:`; pass two creates the entries, then resolves each `after:`
  value: a same-document `id:` first, then the `id:` a stored entry was imported under — the same
  plan's, then a plan the entry is tagged with, then any stored entry when exactly one carries
  it — and only then a real task id. An ambiguous id is left alone. The parser reads `after:` as
  opaque strings and stays unchanged.
- **`repo:` may register a repository in Import alone.** Import asks Repositories' registration
  for an unknown name; the token stays strict everywhere else
  ([Repository resolution on import](../../domain/work/features.task.md#repository-resolution-on-import)).
- **The plan's identity is its tag, nothing else.** `import_plan_id` is the tag every entry
  shares, verbatim; `import_item_id` is each entry's `id:`. When the document shares no tag, an
  entry carrying exactly one `+` plan tag takes that tag
  ([An entry's one plan tag is its plan when the document shares none](../../domain/work/requirements.task.md#requirement-an-entrys-one-plan-tag-is-its-plan-when-the-document-shares-none)),
  and clear-then-write runs once per plan the document names. An entry with neither still
  imports, and cannot be re-imported against.
- **A re-import clears the plan's not-yet-started entries, then writes.** Every stored entry of
  the plan whose status is `draft` or `ready` is tombstoned through the one task store (ADR 0086
  §1), so the replacement syncs (ADR 0087) instead of returning on the next pull. Matching reads
  only the two provenance fields. What happens to each task by status is
  [Re-importing an updated plan](../../domain/work/features.task.md#re-importing-an-updated-plan).
  Only Import writes `import_plan_id`, so a hand-typed entry with the plan's tag is untouched.
- **No new table, and the raw text is not kept.** Imported entries persist through the task
  repository port (guidelines 0005); nothing reads the source text back.

### 3. An imported plan is one Roadmap Item, joined by its tag

```meta
```

**An imported plan is exactly one Roadmap Item, whose Roadmap Tag is the plan's shared tag with
the sigil lifted.** The item gathers the tasks filed under its tag
([Roadmap Item Gathering](../../domain/work/domain.md#roadmap-item-gathering)), so nothing new
is identified or stored twice.

| Where | Spelling | Why |
| --- | --- | --- |
| A task's `tags` | `+slug` | What the picker offers, and what tells a plan tag from a `#` tag |
| `import_plan_id` | `+slug`, sigil kept | The shared tag as the tasks carry it, compared by ordinal equality |
| The Roadmap Tag | `slug`, bare | A slug other contexts borrow, as a chapter's `roadmap` list does |

The sigil is lifted at the boundary into the plan: `PlanTagMatch` is the read-side rule
(`CarriesPlanTag` uses it for the rollup), `RoadmapPlanIntake` the write path. A plan imported as `#slug` and again as `+slug`
is two plans to Import; a `#slug` plan still gathers, but is neither offered nor shelved. The
`+` sigil is the one sub-kind admitted to the closed sigil set
([Structured metadata sigils](../../design/content-editing.md#structured-metadata-sigils)).

### 4. A `plan` entry is the same grammar with a fourth type word

```meta
```

A roadmap-level entry is entry text whose bare type word is `plan`, beside `prompt`, `task` and
`idea`. `plan` is a grammar type word, not a value of `TaskType`.

| On the `plan` entry | On the Roadmap Item |
| --- | --- |
| `# Title` | title |
| `+slug`, required and exactly one | Roadmap Tag, bare; none or several skips the entry with a report |
| `id:` | resolution only; defaults to the tag |
| `after:` | dependency, resolved against sibling `plan` entries, then an item's tag when exactly one carries it, then a real item or milestone id |
| `repo:` | Repository Scope, held as written; never registers a repository |
| `*priority`, `due:` | Planning Priority; the window's end |
| `devbook:` | Knowledge Refs, a repository chapter or `#brain:` address (ADR 0092 §13); any other value refuses the document |
| body | notes |
| `effort:` | not honoured, reported once: the plan owns no estimate |

An unresolved `after:` is dropped and reported. **One that would close a cycle refuses the whole
import** and leaves the plan as it was, as the roadmap refuses every half-applied edit. A tag
more than one item carries updates the first by creation order, and the result reports the
ambiguity as `AmbiguousPlanTagDto`. **A
`plan` entry never becomes a task**
([The text save refuses a plan entry](../../domain/work/requirements.task.md#requirement-the-text-save-refuses-a-plan-entry)).

### 5. One document, two kinds, one intake port

```meta
```

One document may hold `plan` and task entries. Import persists the task entries **first**, by
§2, then hands the `plan` entries and the distinct `+` tags its task entries carried to
`IRoadmapPlanIntake` (`Backlog.Modules.Work.Contracts/Tasks/Services`). `RoadmapPlanIntake`
lifts the sigil and calls the plan's `ImportPlanItems` command, which creates or updates one item
per `plan` entry, re-places the import-placed items whose tag the tasks touched, and on request
creates an item for a touched tag that has none
([Laying out a plan whose tasks arrived first](../../domain/work/features.plan.md#laying-out-a-plan-whose-tasks-arrived-first)).
Placement reads the gathered effort, so it waits for the tasks.

**The plan still subscribes to nothing.** A person pressing Import is a person changing the plan;
the port carries that gesture to a command of the plan's own.

### 6. The importer places the window; the pace is the person's

```meta
```

The importer computes the window: the start from the item's predecessors, the end from `due:` or
from the gathered effort, the person's pace and the working week (§9)
([Placing a plan in time](../../domain/work/features.plan.md#placing-a-plan-in-time)).

- **The pace is story points a working week**, default 7, typed or measured over 2, 4 or 8
  weeks. It is a reading preference the person owns, not an estimate the plan registers.
- **The pace is kept per repository.** A repository without a pair reads the global pace, and an
  item filed under none is placed at it. Measured paces count each repository's finished work;
  `IPlanningVelocity.ReadPacesInUseAsync` reads every scope once.
- **The pace travels** in the `planning-pace` document (ADR 0088 §5). Measured paces stay on the
  device.
- **An item under several repositories is laid out as one part per repository**, each at its
  own repository's pace after what it waits on; the item ends at the latest part end.
  `RoadmapItemParts` and `RoadmapProjection` in `Backlog.Modules.Work.Contracts/Plans` do it,
  and every reader of an effort window goes through them.
- **A placement goes through `RoadmapPlan.PlaceByImport`**, and the import result carries each
  moved window as a `RoadmapItemScheduledDto`, the previous window included. No event is
  published for it yet.

### 7. `placed_by_import` says which rule placed a window

```meta
```

An item the importer created carries `placed_by_import` on its node in the plan document: `effort`
(both ends placed), `due-date` (start placed, end from `due:`) or absent (a person placed it). A
hand reschedule clears it, and only a fresh import sets it again: the importer never overrules a
person's window.

**An `effort`-placed item keeps up with its work by itself.** `KeepUpWithWork` runs when the
roadmap opens and when a task changes, heard through `IRoadmapWorkChanges`, pulls the plan first,
lays out only the effort still to do, from today, and writes only a window that moved. A pace
change or a pulled plan redraws by the same rule and stores nothing until then. Parts are derived
and never stored. A re-import of a roadmap document replaces an item's dependencies, so a
document can remove one; it never deletes an item.

### 8. An item draws its tasks' progress and stores none

```meta
```

`IRoadmapItemRollup` returns each gathered task's key, title, effort, status, `depends_on` and
creation order, and `RoadmapItemRollupBuilder` owns the arithmetic. The item has no status and no
percentage of its own. The app draws each bar's progress fill and keeps the steps folded
([Reading a plan's steps inside its item](../../domain/work/features.plan.md#reading-a-plans-steps-inside-its-item));
an item under several repositories is drawn once per repository band.

### 9. An effort window counts the working week in hours

```meta
```

A window sized by effort counts the person's working hours forward from its start, date by date,
skipping what is not worked; the hours needed are effort × H ÷ pace, H being the weekly pattern's
total. The pace keeps its value and unit, so nothing migrates; a week now means the working
week's hours. The working week is a weekly pattern plus
[day overrides](../../domain/work/domain.md#day-override), one per date that differs; an override
never changes H. The counting rules are Work's
([Working Week](../../domain/work/domain.md#working-week),
[Story points a week](../../domain/work/context.md#story-points-a-week) and
[the plan requirements](../../domain/work/requirements.plan.md)). `WorkingHours` in
`Backlog.SharedKernel` is the value; its whole-week skip stops at the first override.

### 10. The working week travels with the pace

```meta
```

The `planning-pace` document gains `workingWeek`: the seven days, each with its flag, start and
end in `HH:mm`, and an `overrides` array of `{ date, worked }`. It travels under the document's
one stamp, last write wins. There is **one working week per person**: the settings screen writes
the device's `working-hours.json` and the pace file together, and a pulled document replaces
both. An absent `workingWeek` reads `working-hours.json`, or the default week; an absent
`overrides` reads none. An older build that saves the document drops the keys it does not know,
and a newer device then keeps its own copy (ADR 0086 §4). Nothing prunes overrides: a past one is
history the measured pace reads.

### 11. The axis shows the hours, and actual hours come from the person's turns

```meta
```

The axis heads, the Hours switch, the day-head toggle and the Days off dialog are Work's
([Reading the near term closely](../../domain/work/features.plan.md#reading-the-near-term-closely),
[Blocking and unblocking a day](../../domain/work/features.plan.md#blocking-and-unblocking-a-day),
[Setting days off in a list](../../domain/work/features.plan.md#setting-days-off-in-a-list)). The
Hours switch is a device preference sync does not carry; the dialog writes the overrides through
the port the toggle uses.

A begun head shows the person's actual hours:
[Working Stretches](../../domain/work/domain.md#working-stretch) built from their own human turns
in agent sessions, never agent-active time. Sessions reads each session's human-turn instants
from the transcript and carries them in the replicated activity record (ADR 0087), instants only.
Work reads them through `IRoadmapActualHours` in `Backlog.Modules.Work.Contracts`, answered by
`RoadmapActualHours` in the module (`Backlog.Modules.Work/Plans`) over Sessions' activity source. When the read fails, a begun head shows nothing, never the planned
hours. The Insights "Hours worked" part splits the same stretches by
[office hours](../../domain/insights/domain.md#office-hours) through a port of its own. Both are
presentation only: they move no bar and change no pace.

### 12. External items arrive as linked tasks

```meta
```

**Every open item of a connected GitHub repository or spec-manager product becomes a task
directly, with no Inbox step, whoever it is assigned to.** Such a task is a
[linked task](../../domain/work/domain.md#linked-task). It carries one `SourceRef`, the inbound
counterpart of `ProjectionRef`: `ConnectorId` (a string, not an enum), `ExternalId`, `Url`,
`DisplayKey`, `Assignee`, `SourceState` and `SourceUpdatedAt`, in an additive `source_ref` column
and on the replica payload. The GitHub connector fetches issues only, and skips an issue that
backs a `ProjectionRef`, so a pushed task never returns as a second one.

### 13. `ITaskConnector` is the one contract

```meta
```

The port sits in `Backlog.Modules.Work.Contracts/Tasks/Connectors`. A connector supplies a
descriptor (id, name, icon, colour token), its targets and a list to pick them from, `FetchAsync`
(every open item plus those closed since a stamp, normalised to a `SourceItem`), a recognised
failure as `TaskConnectorFetchException` with its kind, `CompleteAsync`, a display key, a
normalised state (`Open`, `Active`, `Done`, `Dropped`) beside the source's status name, the
target's status names, whether an item is blocked, and capability flags. A connector whose targets
are repositories files each new task under its target. Connectors register with
`AddTaskConnector<T>()` and ship inside the app; Work names none. GitHub and spec-manager live in
`Backlog.Modules.Work`, under `GitHub/` and `SpecManager/` (ADR 0085 §8, §9).

### 14. The source owns three fields, and a status map is the person's

```meta
```

The source owns the title, the state and the assignee, overwritten by each sync; it also feeds
the blocked mark, the dependencies and the devbook pages, which the person may change on the task
([the linked-task requirements](../../domain/work/requirements.task.md#linked-tasks)). Backlog
owns the rest; the body is copied once.

A fixed map turns a normalised state into a status: `Open` → Ready, `Active` → In progress,
`Done` → Done, `Dropped` → Archived. **A connected target may override it** by source status
name. The map never applies to a `Dropped` item, reads the name and not only the state, and moves
no task when it is edited. Connectors only normalise; Work maps. The sync walks the edges of
`EntryStatusFlow` and **never reopens a local Done**: it flags the mismatch.

### 15. One id per item, tombstones respected, quiet syncs stay quiet

```meta
```

- **Identity.** `LinkedTaskIds.For(connectorId, externalId)` is a name-based UUID, so two
  desktops syncing one target create one task. Every desktop may sync; the phone never fetches.
- **Tombstones.** A task the person deleted is never re-created. Deleting a disconnected target's
  tasks marks each tombstone `deleted-with-source`; reconnecting restores them, and Restore
  deleted tasks restores every tombstone of a connected target. A restore stamps past the
  tombstone, so the live copy wins the merge.
- **A sync that changes no field leaves `UpdatedAt` alone**, so an idle machine never overwrites
  an edit made elsewhere under last write wins.
- **An item that disappears archives its task** with a flag, so the person's notes survive.

### 16. A `+` label is the plan tag; sync never creates a Roadmap Item

```meta
```

A label starting with `+` becomes the plan tag, any other a general tag, slugged; of several `+`
labels the first wins and the task is flagged. The sync writes tags and nothing else: the roadmap
changes only through a person's gesture (§5), so a new tag waits on the shelf. Promote to plan was
proposed, never built, and dropped: no action on a linked task creates a Roadmap Item.

### 17. spec-manager is reached over REST with OAuth

```meta
```

The connector calls spec-manager's REST API, so the desktop takes on no MCP client, and authorizes
with the authorization code flow with PKCE on a loopback redirect — the authorization its MCP
server uses. It never asks for a pasted token, and stores the refresh token per user in the
platform credential store (ADR 0102 §7).

### 18. The open questions are settings per connected target

```meta
```

| Setting | Default |
| --- | --- |
| Skip items untouched for longer than an age, on the first sync | Off |
| The title follows the source, or can be renamed | Follows the source |
| Sync interval | 15 minutes, on the desktop's timer (`LinkedTaskSyncWorker`) |
| Finishing a task completes its item at the source | Off |
| The repository the target's tasks are filed under | None; a GitHub repository files under itself |
| A status map by source status name | Empty |

A target's settings hold no credential. Its card in Settings offers Sync now, shows the last
failure until the next success, and Settings lists disconnected targets whose tasks it can delete
(`DeleteDisconnectedLinkedTasks`).

## Consequences

```meta
```

- **A second client reads and writes tasks correctly** by referencing Work's published surface,
  and an invariant on the task holds, because the only way in is a use case.
- **Every token added to the grammar works inside an imported plan** and on a `plan` entry the day
  it lands.
- **A re-import cannot duplicate** whatever the plan wrote, and states plainly that the plan is
  its latest version. An `after:` elsewhere naming a replaced entry dangles, and hand edits to a
  not-yet-started imported entry are lost; both are accepted.
- **The importer places, the person decides.** A dragged window is never written by the importer
  again. An `effort`-placed window shows when the work will land, not when it was hoped to; a
  person who wants a date to hold places the item or gives it a `due:`.
- **A bar reads in the days the person works**, and every device draws the same bars. Bars got
  longer when the week was counted in working hours, and a toggled date moves every bar after it.
- **Actual hours count the person, not the machine.** Work outside a session that records its
  turns reads as no hours.
- **Linked tasks take part in My Day, search, the roadmap and sync** like any other. A busy
  repository grows the list, which the Source filter answers.
- **spec-manager re-reads its whole open backlog on every sync**, and most capability flags drive
  nothing yet; the sync reads `CanComplete` and `TargetIsRepository`, and the target editor
  reads `HasQuestions`.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| A dedicated plan file format | A second grammar that drifts from the entry's |
| A plain upsert on re-import | An entry with no `id:` matched nothing and arrived again on every import |
| Keeping the raw imported text | A second copy of a fact nothing reads |
| Dropping the sigil from `import_plan_id` | Rewrites a persisted identifier, and merges two plans brought in apart |
| A `start:` token on a `plan` entry | A date the first re-import would argue with |
| A Tasks event the plan subscribes to | The plan changes only by a person's command |
| Keeping the working week, or its overrides, per device | The same plan would draw different bars on two devices |
| Narrowing the columns of days off | A drag of the same distance would move a bar by different days |
| A pace per working day or per hour | Every typed and synced pace would change meaning |
| Agent-active time as hours worked | It counts machine work: 13.1 hours on a day the person did not work that long |
| Capture into the Inbox, or a federated pane, for external items | A routed item goes stale; a pane holds no tasks |
| Only the items assigned to me | Reassignment would make tasks appear and vanish |
| A status map inside each connector | Repeated per connector, and it drifts |
| Reopening a local Done to match the source | It undoes the person's finish |
| spec-manager over MCP, or a pasted token | An MCP client for one source; a long-lived secret in a field |

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | One record for the entry text, import and the roadmap, merging ADRs 0002, 0007, 0013, 0019 and 0020. | Plan `backlog-solution-refactor`. |
| 2026-12-17 | The source also feeds the blocked mark, the dependencies and the devbook references (was ADR 0020). | The sync already did. |
| 2026-12-03 | The import, placement and axis rules a person meets moved to Work's and Insights' chapters. | A local record keeps the architecture only. |
| 2026-10-15 | Linked tasks accepted as built; reconnecting restores deleted tasks; "Assigned to me" and Promote to plan dropped (was ADR 0020). | A reconnected product came back with only its newest items. |
| 2026-10-13 | A repository and a status map per connected target (was ADR 0020). | A product with no flagged status put every task In progress. |
| 2026-10-07 | An item under several repositories is laid out one part per repository (was ADR 0013). | A plan drew its whole span in a band whose own part was two days. |
| 2026-10-05 | Linked tasks through `ITaskConnector` proposed (was ADR 0020); the 30-minute pause runs from the end of an answer, sessions join, a day ends at 04:00 (was ADR 0019). | The person's evenings did not show. |
| 2026-10-03 | Day overrides, actual hours from the person's turns, the Days off dialog and the Hours worked part (was ADR 0019). | The person wanted to block a day and see hours worked. |
| 2026-10-01 | Placement counts the working week in hours, and the week travels with the pace (was ADR 0019). | Bars counted weekends. |
| 2026-09-27 | An `effort`-placed item keeps up with its remaining work by itself (was ADR 0013). | A plan that finished nothing still drew as due on its old date. |
| 2026-09-25 | The pace is story points a week; on 2026-09-26, per repository (was ADR 0013). | Productivity differs per project. |
| 2026-09-23 | An imported plan is one Roadmap Item; a `plan` entry is the grammar; the importer places it (was ADR 0013). | Every later entry of the plan builds one decision. |
| 2026-09-08 | A re-import clears the plan's not-yet-started entries, then writes (was ADR 0007). | The plain upsert duplicated entries without `id:`. |
| 2026-08-31 | Import reuses the entry text grammar (was ADR 0007). | A second format would drift. |
| 2026-08 | The module owns the entry text language (was ADR 0002). | The rules lived in the desktop UI. |
