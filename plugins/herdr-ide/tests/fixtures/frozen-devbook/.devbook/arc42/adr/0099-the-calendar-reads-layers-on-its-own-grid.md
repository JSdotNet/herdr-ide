# ADR 0099: The calendar reads layers on its own grid

```meta
date: 2026-12-23
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/05-building-block-view.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/guidelines/0004-solution-structure.md", ".devbook/domain/calendar/context.md", ".devbook/domain/calendar/features.md#calendar-view", ".devbook/domain/calendar/features.md#planned-hours", ".devbook/domain/work/features.task.md#tasks-on-the-calendar", ".devbook/domain/events/features.md#events-on-the-calendar", ".devbook/domain/work/features.plan.md#laying-out-a-plan-whose-tasks-arrived-first", ".devbook/design/interaction-guidelines.md#shell-header"]
c4: [backlog.desktop.calendar]
c4-touches: [backlog.desktop.shell, backlog.desktop.work, backlog.desktop.events]
```

The Calendar is a view of its own that draws its own grid and owns no data. Tasks, Plans and Events
each reach it as a **layer**, through a port the Calendar owns and an adapter over the source's
published contract. It stores only its view choices, and it has a header tab of its own outside the
view switch.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built: all three layers, the grid,
Show tasks and the Calendar's own tab. A **local** decision; every bare ADR number below means the
local one.

## Context

```meta
```

This record merges ADR 0055 (the Calendar is a surface of its own that reads layers) and 0056 (the
Calendar owns its grid, and Tasks is one layer).

**The Calendar reads more than tasks.** It began as the filtered tasks laid out by due date, then
drew the roadmap's plans and the decided knowledge events, each through one more Tasks-owned port.
Each port put another context's language in Tasks' published surface, which Tasks only passed
through to the screen. Goals and an external calendar feed are the likely next sources, and they
have nothing to do with tasks.

**A grid owned by Tasks tied the Calendar to Tasks.** While Tasks offered its layer as a part that
drew the grid, a host with no Tasks module had a Calendar surface and no calendar, and the Tasks
filter bar and open task made it read as a third layout of the Tasks pane. The owner expected the
Calendar to stand free of Tasks.

**A module can register a view.** A `ShellSurface` registered from a module's `.UI` project appears
in the header and can pop out, with no shell edit (ADR 0098).

## Decision

```meta
```

```mermaid
flowchart LR
    Work["Work: tasks, plans, working week"] -->|"Tasks and Plans layers, adapters"| Calendar["Calendar<br/>grid, layer ports, view choices"]
    Events["Events"] -->|"Events layer, adapter"| Calendar
    Window["Shell: window scope and colours"] -->|"ICalendarWindowScope"| Calendar
    Calendar -->|"view surface, its own tab"| Shell["Desktop shell"]
```

Each arrow runs from the source to what depends on it, as on the
[context map](../05-building-block-view.md). The Calendar references no source module, and no
source references the Calendar.

### 1. The Calendar is a composition that owns no data

```meta
```

The Calendar is a composition, not a context (ADR 0085 §2). It owns its surface, its grid, its
layer ports and its view choices, and no task, plan or event, nor a copy of one: each layer is read
fresh from its source. It stores on this device only the range, **Month | Week**, and the **Show
tasks**, **Show plans** and **Show events** choices. The date shown is never stored.

### 2. Every layer is a port the Calendar owns

```meta
```

The read ports live at the root of `Backlog.Modules.Calendar`, with a change port beside the tasks
and plans ones, and the joins that answer them in the module's `FileSystem/`, over each source's
published contract (local ADR 0085 §8). A layer's write is a command the Calendar publishes, whose
handler sends the source's own published command:

| Layer | Port | With its source | Without it |
| --- | --- | --- | --- |
| Tasks | `ICalendarTaskReads`, `ICalendarTaskChanges`; writes `MoveTaskDue`, `SetDayHours` | `TasksCalendarTasks`, over Work's `ListTasks`, `ITaskStore` and `ITaskChangeNotice`; the writes send `SetTaskDue` and `SetPlannedHours` | `NoCalendarTasks` |
| The hours worked each day | `ICalendarCapacity` | `RoadmapCalendarCapacity`, over Work's working week and days off | — |
| Plans | `ICalendarPlanReads`, `ICalendarPlanChanges`; write `StartShelfPlan` | `RoadmapCalendarPlans`, over Work's roadmap ports; the write sends `ImportPlanItems` | — |
| Events | `ICalendarEventReads` | `EventsCalendarEvents`, over Events' `ListDecidedEvents` | `NoCalendarEvents` |

- **Each read carries `Available`.** A host composed without Tasks or Events answers Off and
  refuses every write. Capacity and Plans are Work's and always composed beside the Calendar.
- **No layer is a part.** No source registers anything for the Calendar; the shared part contract
  ADR 0055 built for the Tasks layer is retired.
- **A write goes back through the source,** which decides whether it is taken: a due date set by a
  drag (Work's `SetTaskDue` command), planned hours set, changed or removed on a day, and a shelf
  plan's window started on a day. An event takes no write.
- **The repository scope and colours are the window's.** The Calendar reads them through
  `ICalendarWindowScope`, which the shell answers per window. The scope narrows the Tasks layer,
  Brain included; the colours mark task chips, hours blocks and plan bars.
- **No cycle.** The Calendar references only contracts, and nothing outside its folder references
  it (ADR 0085 §5).

### 3. The Calendar owns the grid

```meta
```

`CalendarGrid` and the records it draws — tasks, plans, events, lanes, hours and `CalendarRange` —
live in `Backlog.Modules.Calendar.UI`, and `CalendarSurface` renders it from the three layers.
`Backlog.UI.Components` holds no calendar. `PlannedHoursEditor` and its `CalendarHours` helpers stay
shared in `Backlog.UI.Components/Tasks/`, because the task detail panel uses them.

The module is `Backlog.Modules.Calendar` with its `.Contracts` and `.UI` projects
(ADR 0085 §5). The module holds the layer readers and no aggregate.

### 4. The layers and what each draws

```meta
```

The **Tasks layer** draws each task due in the window within the repository scope, a finished task
struck through and never overdue, no archived task, the drag that sets a due date, and the
[planned hours](../../domain/calendar/features.md#planned-hours) against the hours worked that day.
It carries none of the Tasks pane's own state:

| Not on the Calendar | Why |
| --- | --- |
| The Tasks filter bar | It is the Tasks pane's. The scope chips and Show tasks narrow the layer |
| The open task and the shared selection | Pressing a task opens it in Tasks (§5) |
| The tray of undated tasks | It reads the backlog, not the calendar |
| The My Day count | It is Tasks' measure of the day |

**Show tasks** switches tasks and hours together, is on by default, and is offered only while
`ICalendarTaskReads` answers `Available`. With no Tasks module the grid still draws plans and events.
**Show plans** and **Show events** switch their layers and are off by default; Show events is
offered only while the [Events area](../../domain/events/context.md#events-area) is on.

A new source joins as one more layer: a port, an adapter, an Off answer and a choice, with no edit
in another module or the shell.

### 5. Opening a task goes to Tasks

```meta
```

Pressing a task asks the window's `ISurfaceNavigator` (ADR 0098) to show the `tasks` surface with
the `entry` query key set to the task, so the Tasks view replaces the Calendar with that task open.
The Calendar names the surface by its published id and key, and references no Work project.

### 6. The Calendar has its own tab, and its stored names stay

```meta
```

The Calendar is a view-group `ShellSurface`, id `calendar`, registered from `Calendar.UI`. Its
option stands alone outside the view switch, after the Devbook toggle; the order of the rest is the
[shell header](../../design/interaction-guidelines.md#shell-header)'s. It stays pressed while the
Calendar is the main view and never closes. The GitHub check and Ask AI belong to the task list and
are not offered while it shows.

Every stored name in `shell-navigation.json` predates the move and stays, so nothing migrates:

| Key | Holds |
| --- | --- |
| `lastView: calendar` | The Calendar as the view last shown |
| `calendarRange` | The range, `Month` or `Week` |
| `calendarTasksShown` | Show tasks; an absent key reads as on |
| `calendarPlansShown` | Show plans |
| `calendarEventsShown` | Show events |

### 7. The Calendar's chapters live in `domain/calendar/`

```meta
```

The [Calendar view](../../domain/calendar/features.md#calendar-view) and
[Planned hours](../../domain/calendar/features.md#planned-hours) chapters are the Calendar's. Work
keeps [Tasks on the Calendar](../../domain/work/features.task.md#tasks-on-the-calendar), which
describes the Tasks layer, and a task's Planned Hours stay Work's value object.

## Why

```meta
```

- **A source's language stays with its owner.** Work's published surface names no event, and a
  source needs no change to be drawn.
- **Every layer is built one way.** Port, adapter, Off answer and choice, so a host with any subset
  of modules still draws a calendar.
- **A layer read fresh is never stale.** There is no second truth for a due date or a window to keep
  in sync.
- **The Tasks pane's state stays in the Tasks pane.** The Calendar reads as its own place, as the
  owner expected.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| A Tasks-owned port per source | Every further source puts another context's language in Tasks, for a screen Tasks need not own. |
| A Calendar that keeps copies of what it shows | A second truth for every due date and window, with its own sync. |
| The Tasks layer as a part Tasks offers | Tasks draws the grid, so a host without Tasks has no calendar and the filter bar sits inside it. |
| An empty grid without the part | Tasks still draws the grid whenever it is present, with its filter bar. |
| One filter bar over every layer, or a small Calendar filter by task type | Plans and events carry no task type or status; Show tasks and the scope chips are enough. |
| Keeping the tray through the port | Undated tasks are the backlog's question, not a calendar's. |
| Opening a task in a peek or a pop-out | A peek is a second task panel to keep in step; a pop-out opens a window per press. |
| Keeping the Calendar in the view switch | The switch's options are readings of the same tasks, and the Calendar is not one. |
| Renaming or migrating the stored keys | A migration that risks resetting a person's choices, for no change they see. |
| The Calendar inside Events, Work or Insights | Each would own a screen that reads the others, the same problem moved. |

## Consequences

```meta
```

- **A filter set on Tasks no longer narrows the Calendar.** The scope chips and Show tasks are what
  is left.
- **An undated task cannot be dragged onto a day.** A due date is set in Tasks.
- **Opening a task leaves the Calendar.** The person comes back by its tab, or opens the Calendar in
  its own window (ADR 0098).
- **Each layer needs a write path** through its source's contract, such as Work's `SetTaskDue` command.
- **The phone has no Calendar,** and the Board stays a layout of the Tasks pane.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-23 | §3 names the Calendar's projects as built: `.Contracts` and `.UI`, its adapters inside the module. | Plan `backlog-solution-refactor`, entry `reimport-renumbered-guidelines`: the module's `.Abstractions` was renamed and its `.Adapters` folded in. |
| 2026-12-20 | One record for the Calendar, merging ADRs 0055 and 0056. The Calendar is a composition, not a Supporting context; its adapters sit in `Backlog.Modules.Calendar.Adapters`, not under `src/Infrastructure/`; its tab follows the Devbook toggle. | Plan `backlog-solution-refactor`. |
| 2026-11-19 | The grid, `ICalendarTasks`, `ICalendarWindowScope`, `ITaskItems.SetDueAsync`, Show tasks and the Calendar's own tab built; the Task calendar story retired (was ADR 0056). | The code landed. |
| 2026-11-18 | The Calendar owns its grid and Tasks answers a port like the other layers; the filter bar, open task, tray and My Day count leave it; `calendarTasksShown` added (was ADR 0056). | With no Tasks module the Calendar drew nothing, and the owner expected it to stand free of Tasks. |
| 2026-11-17 | The Events layer built: `ICalendarEvents` moved to the Calendar, with `NoCalendarEvents` and Show events (was ADR 0055). | The last layer left Tasks. |
| 2026-11-12 | The Calendar module and the Tasks and Plans layers built; the Tasks layer a part Tasks offered (was ADR 0055). | The filter bar and open task had to come with the Tasks layer. |
| 2026-11-11 | The Calendar is a surface of its own that reads layers (was ADR 0055). | Each new source was one more Tasks-owned port. |
