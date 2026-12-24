# Events

```meta
index: root
type: context
c4: [backlog.desktop.events]
related: [.devbook/arc42/adr/0101-events-its-own-context-and-its-map.md, .devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/arc42/adr/guidelines/0004-solution-structure.md, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md, .devbook/arc42/05-building-block-view.md, .devbook/arc42/05-building-block-view.md#desktop-app]
code: [src/Modules/Events]
```

Events keeps the knowledge events a person attends to learn something: what they
are, whether to go, and what was learned there.

It has no journey: the backlog works without knowledge events, an optional area, so its requirements are proved below the end-to-end level.

Inside the boundary:

- each [Knowledge Event](domain.md#knowledge-event): its dates, place, link, key
  dates, ticket, cost, what the person wants to learn, and its verdict;
- the [lifecycle](domain.md#knowledge-event-state) from Spotted to Harvested, and
  why an event was Skipped;
- the [Event Series](domain.md#event-series) an event is one edition of;
- the links from an event to its Brain notes, Talk notes and tasks, by id;
- filing and completing the [harvest task](domain.md#harvest-task-policy).

Outside it:

| Concern | Owner |
|---|---|
| Meetings, holidays and every other appointment | Not modelled in Backlog |
| The event pages watched for new editions | [Capture](../capture/context.md), as monitored targets |
| Triage, and the **To Event** route | [Inbox](../inbox/context.md) |
| The tasks themselves, and the Brain scope they file under | [Work](../work/domain.task.md#task), and [Brain scope](../brain/features.md#brain-scope) |
| The takeaways | [Brain](../brain/context.md), as [Knowledge Notes](../brain/domain.md#knowledge-note) |
| The notes taken at a talk | [Inbox](../inbox/domain.md#note), as [Talk notes](../capture/features.md#talk-note), until the harvest files them into the [Brain](../brain/context.md) |
| The Calendar view | [Calendar](../calendar/features.md#calendar-view) |
| Carrying the documents between devices | [Sync](../sync/context.md) |

```mermaid
flowchart LR
    Capture["Capture: event page"] -->|Inbox item| Inbox
    Inbox -->|To Event| Event["Knowledge Event"]
    Pane["Events pane"] -->|adds, decides, links| Event
    Phone -->|Attachment Request| Event
    Event -->|Going, end day passed| Policy["Harvest Task Policy"]
    Policy -->|files, completes| Task["Task under the Brain"]
    Policy -->|"on Harvested, files the Talk notes"| BrainNote["Note in the Brain's inbox"]
    Event -->|read by| Calendar["Calendar layer"]
```

The Knowledge Event and Event Series aggregates and the Events pane are built in
`Backlog.Modules.Events`, with prep tasks, behind the `events` flag. Each desktop keeps the
aggregates as documents in a store of its own. The Inbox's To Event route makes Spotted events
through the published `SpotKnowledgeEvent` command, and the Calendar's events layer reads the
decided ones through the published `ListDecidedEvents` query. The Harvest Task Policy files and completes the harvest task, checked when a
desktop starts and when its local day turns. Sync carries the events between devices, and
the phone shows them and sends attachment requests. These chapters are the
model those changes build, decided in local
[ADR 0101](../../arc42/adr/0101-events-its-own-context-and-its-map.md).

Tasks and the Brain know no event. The event holds the task ids and note links,
and a task or note never names the event back. Events publishes no integration event: its two
aggregates raise domain events, `KnowledgeEventChanged` and `EventSeriesChanged`, which the
module's own handlers turn into one change notice after the commit.

The module is `Backlog.Modules.Events`. It publishes its contracts to other
contexts through `Backlog.Modules.Events.Contracts`, with its screens in
`Backlog.Modules.Events.UI` (inherited guideline
[ADR 0004](../../arc42/adr/guidelines/0004-solution-structure.md)). It
reaches another context only through that context's `.Contracts`, by an
adapter in a folder of its own module named for the technology
([local ADR 0085 §8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#8-storage-and-adapters-sit-in-their-module)).

Events owns its documents the way Notifications does
([ADR 0039 §3](../../arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md#3-notifications-get-their-own-replica-containers)).
A knowledge event is a document of kind `knowledge-event` on a replica container of
its own, `knowledgeEvents`. An event series rides the same container as kind `event-series`,
and the `events` switch a desktop last moved as kind `events-area` ([Events area](#events-area)).
Sync stores and carries the documents and reads none of their fields. Each desktop keeps the person's events in its own store and pushes
its changes. A removed event travels marked removed, and the first version offers no way to
bring it back.

- **Writers.** Every desktop of the person may change an event. The latest write
  wins, as for tasks ([Change Precedence](../sync/domain.md#change-precedence)).
- **The phone.** It reads the events and writes none. To attach a Talk note it
  sends an [Attachment Request](domain.md#attachment-request) on the task feed,
  which a desktop applies. The phone's impediment edit travels the same way
  ([ADR 0097 §7](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md#7-the-phone-reads-and-edits-impediments-only)).

**Why:** the phone does not see the Brain (local
[ADR 0092 §1](../../arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md)),
and the person needs the event most at the venue.

The Events component of the desktop app owns knowledge events and their series, the
prep and harvest tasks they file, and the Talk notes attached from the phone. It is a
context of its own per local ADR 0101, and what an event means is the
[Events context](context.md)'s. The tasks it files live in Work, and
the notes it links live in the Brain.

## Events area

```meta
type: feature-flag
key: events
default: off
related: [.devbook/domain/events/features.md#events-pane, .devbook/domain/events/features.md#add-an-event-over-mcp, .devbook/domain/events/features.md#to-event-route, .devbook/domain/events/features.md#prep-tasks, .devbook/domain/events/features.md#harvest-task, .devbook/domain/events/features.md#events-on-the-calendar, .devbook/domain/events/features.md#events-on-the-phone, .devbook/domain/inbox/features.md#route-to-event, .devbook/domain/capture/features.md#event-page-monitor, .devbook/arc42/adr/0101-events-its-own-context-and-its-map.md]
```

Turning it on opens the Events area on six surfaces:

- the [Events pane](features.md#events-pane) on the desktop;
- the [Events tool](features.md#add-an-event-over-mcp) on the app's MCP server;
- the Inbox's [To Event route](../inbox/features.md#route-to-event) in triage;
- the [event page capture source](../capture/features.md#event-page-monitor) in Capture;
- the [events layer](features.md#events-on-the-calendar) on the Calendar;
- the [Events screen](features.md#events-on-the-phone) on the phone.

Switched off, none of the six shows and the
[harvest task](features.md#harvest-task) is not filed. Events already stored are
kept.

It ships off and marked `DEV`, the settings screen's mark for a feature still under
construction
([Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).
The key joins the feature catalog in `AppFeatures.cs`, and a person's choice is kept
in `features.json` beside the app's other per-device choices. The flag is retired when
the Events area leaves `DEV`.

The phone keeps no flag of its own. It honours the latest switch any desktop made:
a desktop that turns the flag off or on sends that switch as one document on the
events feed, and a later switch replaces an earlier one. The phone shows the Events
screen while it holds an event and the latest switch it holds is not off. Holding no
switch counts as on. A desktop pushes events only while its own flag is on, and it
never takes another desktop's switch as its own
([ADR 0101 §6](../../arc42/adr/0101-events-its-own-context-and-its-map.md#6-the-events-switch-withdraws-the-whole-area)).

## Desktop clock

```meta
type: technical
related: [.devbook/domain/events/domain.md#harvest-task-policy, .devbook/domain/events/features.md#harvest-task]
```

The local calendar day on a desktop running Backlog. When the day turns, or the app
starts on a new day, it triggers the
[Harvest Task Policy](domain.md#harvest-task-policy). The model records nothing of
it: the policy reads the date and files the task.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2).

- `AddKnowledgeEventForAgent`, one use-case file with its nested `Tool`: `add_knowledge_event`,
  under `work:write`, behind the [`events`](#events-area) flag. Only the
  title is required; a call may also name the series, the start and end in ISO 8601, online
  or a venue, the link, what to learn, the ticket state and the cost. A series name joins the
  series of that name whatever its case, and an unknown name starts one. A time with no offset
  takes this desktop's offset for that day, as the pane does. A date not in ISO 8601 or an
  unknown ticket word is refused before the pane is asked, and a rule the pane refuses comes
  back with its code. The tool answers the new event's id, title, state, series and dates,
  and a second identical call adds a second event.

## Interfaces

- **The Events surface:** `EventsSurface` in `Backlog.Modules.Events.UI`, with the list,
  the editor and the map.
- **The use cases:** the pane's 28, each a `Command` or `Query` with its `Response` in
  `Backlog.Modules.Events.Contracts` and its handler in the module, registered in the handler
  pipeline; `SpotKnowledgeEvent`, which the Inbox's To Event route sends; and `ListDecidedEvents`,
  which the Calendar's events layer reads. `ApplyAttachmentRequest` and `FileDueHarvestTasks` stay
  in the module: Sync's exchange and the harvest worker send them.
- **The ports:** `IEventTaskTarget`, `IEventBrainNotes`, `IEventTalkNotes` and `IEventMapTiles` in
  Contracts, answered by adapters in Work, the Brain and the module's `AzureMaps/`;
  `IKnowledgeEventReplication`, Sync's way in; and `IKnowledgeEventChangeNotice`, the change
  notice the pane redraws on.
- **The read ports:** `IKnowledgeEventReads` and `IEventSeriesReads` at the module's root, which
  the queries read through; the store answers each as the aggregate it stores would.
- **The specs:** `IEventDatesSpec` and `IStartEventSeriesSpec`, for the use cases that take two or
  more data inputs.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Events.Contracts` | The published use cases, the ports and specs, which reference only the shared kernel |
| `Backlog.Modules.Events` | The event, series and attachment request models, the handlers and read ports, and its adapters |
| `Backlog.Modules.Events.UI` | The surface, its list, editor and map, and `EventsDesktopState`, the per-window state over the handlers |

Events takes the shape Work's Tasks pilot set
([local ADR 0085 §6–§8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)).
A use case is one file: its `Command` or `Query` and `Response` in Contracts, its `XHandler` at
the module's root. A use case only the module sends, and `add_knowledge_event` with its `Tool`,
is one file in the module. The written exceptions are in
[§13](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#13-the-tests-that-hold-the-rules).

```text
Backlog.Modules.Events/
├── SpotKnowledgeEventHandler.cs …  one handler per published use case
├── AddKnowledgeEventForAgent.cs    add_knowledge_event with its Tool
├── ApplyAttachmentRequest.cs       the module-only use cases
├── FileDueHarvestTasks.cs
├── IKnowledgeEventReads.cs         the read ports, and the stores' ports
├── Domain/                         the aggregates, their domain events and rules
├── Services/                       the harvest policy and worker, the change notice
├── Storage/                        the SQLite stores
├── Sync/                           the answer to Sync's replication port
├── FileSystem/                     EventsTaskTarget, over Work's published use cases
├── AzureMaps/                      the geocoder and the map tiles
├── Mcp/                            EventsMcpTools
└── Extensions/                     AddEventsModule() and AddEventsAdapters()
```

The module holds three aggregates, a knowledge event, an event series and an
attachment request:

![Code — Events](c4:backlog-desktop-events-code)

## Dependencies

Events is downstream of Inbox, Tasks and Sync, and upstream of the Calendar for its
Events layer. Its one Tasks edge runs out of Events, so it forms no cycle of modules.

### Outbound dependencies

| Depends on (context/module) | DDD pattern | Integration mechanism | Contract | Why |
|---|---|---|---|---|
| [Inbox](../inbox/context.md) | OHS + Published Language (Events = conformist) | The To Event route hands the triaged item to Events' intake, through an adapter | [ItemTriaged](../inbox/domain.md#itemtriaged), route `events` | An Inbox item becomes a Spotted knowledge event. |
| [Capture](../capture/context.md) | OHS + Published Language, through the Inbox | None direct: the facts ride on the Inbox item | [ItemCaptured](../capture/domain.md#itemcaptured), its `event` field | The dates, place and their source reach the event. |
| [Work](../work/domain.task.md#task) | Customer/Supplier (Events = customer) | `IEventTaskTarget` in Events' contracts, answered by `EventsTaskTarget` in the module's `FileSystem/` over Work's Tasks handlers and `ITaskChangeNotice` | `Backlog.Modules.Work.Contracts` | Files a prep task, or a harvest task under an id derived from its event and only if no task holds it, under the Brain scope, reads a linked task's title and status by id, and completes one by id. |
| [Brain](../brain/context.md) | One-way reference | A Brain note's path from the Brain's root, held on the event. The pane reads whether the note is there, its title and the notes to pick through `IEventBrainNotes`, answered by `EventsBrainNotes` in `Backlog.Modules.Brain`. On Harvested, `IEventTalkNotes`, answered by `EventsTalkNotes` there, writes each Talk note through the Brain's `WriteNote` use case | The path `ItemTriaged.note_path` uses; local ADR 0085 §3 | The takeaways and the harvested Talk notes are Brain notes. Brain knows no event. |
| [Inbox](../inbox/domain.md#note), triage only | One-way reference | An Inbox note id, held on the event until it is harvested. On Harvested, `EventsTalkNotes` reads the note through the Inbox's `GetInbox` handler and archives it through its `ArchiveItem` handler | [Note](../inbox/domain.md#note); local ADR 0085 §3 | A Talk note is attached to its event, and leaves the Inbox for the Brain on harvest. |
| [Sync](../sync/context.md) | Conformist (Events = conformist) | The knowledge-event sync worker over `/api/sync/knowledge-events` ([Desktop App](../../arc42/05-building-block-view.md#desktop-app), [Talk Note Attach](../../arc42/06-runtime-view.md#talk-note-attach)); attachment requests on the task feed | `KnowledgeEventChange` in `Backlog.Modules.Sync.Contracts`; local ADR 0101 | Events and attachment requests reach every paired device. |

### Inbound dependents (known)

| Consumer (context/module) | DDD pattern | Integration mechanism | Contract | What it relies on |
|---|---|---|---|---|
| [Calendar](../calendar/context.md) | Customer/Supplier (Events = supplier) | The Calendar's `ICalendarEventReads` in `Backlog.Modules.Calendar`, answered by `EventsCalendarEvents` under its `FileSystem/` | `ListDecidedEvents` in `Backlog.Modules.Events.Contracts` | The decided events and their key dates, for the Calendar's Events layer. |
| The phone (`Backlog.Mobile.UI`) | Conformist, through Sync | Pulls the `knowledgeEvents` feed, and posts attachment requests on the task feed | `KnowledgeEventChange`, and the task feed; local ADR 0101 | A read-only view of the person's events at the venue. |

What the block depends on:

| Dependency | Mechanism |
| --- | --- |
| Shared kernel, UI Components | Project references |
| `Backlog.Infrastructure.Sqlite`, `Backlog.Infrastructure.Mcp`, Work's and Sync's contracts | Project references, from the module's `Storage/`, `Mcp/`, `FileSystem/` and `Sync/` folders |

What depends on the block:

| Dependent | Mechanism |
| --- | --- |
| Shell, `Backlog.Desktop.UI` | Offers the surface |
| `Backlog.Desktop.Composition` | Registers the module |
| Events' own `FileSystem/` and `AzureMaps/`, `Backlog.Modules.Brain` | Implement the task, map and note ports |
| `Backlog.Modules.Capture`, Events' own `Sync/`, `Backlog.Channel.Mcp` | Hand over, replicate and add events |
