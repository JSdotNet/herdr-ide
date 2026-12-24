# Calendar

```meta
index: root
type: context
c4: [backlog.desktop.calendar]
related: [.devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md, .devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/arc42/05-building-block-view.md]
code: [src/Modules/Calendar]
```

The Calendar lays what other contexts own out on a month or a week. It owns no data:
each source draws on it as a [Calendar Layer](domain.md#calendar-layer).

It is a composition, not a context (local ADR 0085 §2); its chapters stay in `domain/` because its requirements live here.

It has no journey: the backlog works without the Calendar, which only lays out what other contexts own, so its requirements are proved below the end-to-end level.

Inside the boundary:

- the Calendar surface, its grid, its range and its days;
- the layer ports each source answers;
- the [layer choices](domain.md#layer-choice) and the range, remembered on this device.

Outside it:

| Concern | Owner |
|---|---|
| Tasks, their due dates and their planned hours | [Work](../work/features.task.md#tasks-on-the-calendar) |
| The Tasks filter bar, the open task and the selection, none of which reaches the Calendar | [Work](../work/features.task.md#search-filter-and-organize) |
| Plans, their windows, the shelf and the working week | [Work](../work/features.plan.md#laying-out-a-plan-whose-tasks-arrived-first) |
| Knowledge events and their key dates | [Events](../events/features.md#events-on-the-calendar) |
| The repository scope and the repository colours | The window's view state, which the desktop shell answers |
| The header, the windows a surface opens in, and showing another surface | The desktop shell (local ADR 0098) |

```mermaid
flowchart LR
    Work -->|Tasks layer| Calendar
    Work -->|Plans layer| Calendar
    Events -->|Events layer| Calendar
    Calendar -->|"due date, hours, start a shelf plan"| Work
```

A layer writes only back through its source, which decides whether the change is
taken. The Events layer writes nothing.

These chapters are the model decided in local
[ADR 0099](../../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md),
as local [ADR 0099](../../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md)
changes it. 0055 is proposed and 0056 accepted, and the module `Backlog.Modules.Calendar`
is built as both decide. `Backlog.Modules.Calendar.Contracts` holds the layers the surface
reads and the three writes it sends, and `Backlog.Modules.Calendar.UI` the surface and its grid.

- **Grid:** the Calendar's own, `CalendarGrid` in `Backlog.Modules.Calendar.UI`. Built.
- **Tasks layer:** the Calendar's own tasks port ([ADR 0099 §2](../../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md#2-every-layer-is-a-port-the-calendar-owns)), which an adapter answers
  over Work's published task contract. Built.
- **Plans layer and the hours worked each day:** the Calendar's own ports, which adapters
  answer over Work's plan. Built.
- **Events layer:** the Calendar's own port, which an adapter answers over Events. Built.
- **Range, Show tasks, Show plans and Show events:** the Calendar's own view choices.
  Built.
- **Opening a task:** the Calendar asks the window to show the Tasks view with the task
  open, naming it by the published surface id and key. Built.
- **Header tab:** the Calendar's own, outside the view switch. Built.

## Calendar range

```meta
type: setting
key: calendarRange
scope: user
default: Month
related: [.devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/domain.md#range]
```

Whether the Calendar shows a **Month** or a **Week**. The person picks it beside the
month's name, and it is remembered on this device in `shell-navigation.json`. The date
shown is never remembered.

## Show tasks

```meta
type: setting
key: calendarTasksShown
scope: user
default: on
related: [.devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/domain.md#layer-choice, .devbook/domain/work/features.task.md#tasks-on-the-calendar, .devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md]
```

Whether the Tasks layer is drawn, the tasks and their planned hours together. On, each
task with a due date in the range is drawn. Off, no task and no hours are drawn.
Remembered on this device in `shell-navigation.json`, a key local ADR 0099 §4 adds. A
file without it reads as on.

## Show plans

```meta
type: setting
key: calendarPlansShown
scope: user
default: off
related: [.devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/domain.md#layer-choice]
```

Whether the Plans layer is drawn. Remembered on this device in `shell-navigation.json`
under the name ADR 0098 §4 gave it.

## Show events

```meta
type: setting
key: calendarEventsShown
scope: user
default: off
related: [.devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/domain.md#layer-choice, .devbook/domain/events/context.md#events-area]
```

Whether the Events layer is drawn. It is offered only while the
[Events area](../events/context.md#events-area) is on, and is remembered on this device
apart from Show plans.

## Over MCP

The Calendar has no tool group on the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2). It is a composition and owns no data; its layers are Work's and Events', and their groups answer for them.

## Interfaces

- **The Calendar surface:** `CalendarSurface` and `CalendarGrid` in `Backlog.Modules.Calendar.UI`,
  which read the three layers, `ICalendarTasksLayer`, `ICalendarPlansLayer` and
  `ICalendarEventsLayer`, and `ICalendarCapacity` and `ICalendarWindowScope`, in
  `Backlog.Modules.Calendar.Contracts`.
- **The writes:** `StartShelfPlan`, `MoveTaskDue` and `SetDayHours`, each a `Command` in Contracts
  and its handler in the module, registered in the handler pipeline. Each sends the owner's
  published command, `ImportPlanItems`, `SetTaskDue` or `SetPlannedHours`, and is
  `[OutsideUnitOfWork]`: the owner's command commits its own write.
- **The read ports:** `ICalendarTaskReads`, `ICalendarPlanReads` and `ICalendarEventReads` at the
  module's root, which `GetCalendarTasks`, `GetCalendarPlans` and `GetCalendarEvents` read through;
  `ICalendarTaskChanges` and `ICalendarPlanChanges` say when to read again. The joins in
  `FileSystem/` answer them over Work's and Events' published use cases, or answer Off in a host
  without the source.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Calendar.Contracts` | The layers, the capacity and window scope ports, the three writes and the layers' records |
| `Backlog.Modules.Calendar` | The use cases, the read and change ports, the layers and the joins |
| `Backlog.Modules.Calendar.UI` | The surface and its grid |

The Calendar takes the shape Work's Tasks pilot set
([local ADR 0085 §6–§8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)).
It holds no aggregate and so no `Domain/` folder, a written exception to the domain scan
(`Repository.FoldedModulesWithoutADomain`), and its handlers send only the owners' published
commands.

```text
Backlog.Modules.Calendar/
├── StartShelfPlanHandler.cs …  the three writes' handlers
├── GetCalendarTasks.cs …       the three layer reads
├── ICalendarTaskReads.cs …     the read and change ports
├── Services/                   the three layers
├── FileSystem/                 the joins over Work and Events, and the Off answers
└── Extensions/                 AddCalendarModule() and AddCalendarAdapters()
```

## Dependencies

### Outbound dependencies

| Depends on (context/module) | DDD pattern | Integration mechanism | Contract | Why |
|---|---|---|---|---|
| [Work](../work/features.task.md#tasks-on-the-calendar) | Customer/Supplier | `ICalendarTaskReads` and `ICalendarTaskChanges`, answered by `TasksCalendarTasks` under `FileSystem/` over Work's task contract, with `MoveTaskDue` and `SetDayHours` sending Work's commands, or Off in a host without Tasks ([ADR 0099 §2](../../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md#2-every-layer-is-a-port-the-calendar-owns)) | The `ListTasks`, `GetTask`, `SetTaskDue` and `SetPlannedHours` use cases, `ITaskStore` and `ITaskChangeNotice` in `Backlog.Modules.Work.Contracts`; local ADR 0099 §2 | The tasks with a due date in the range, their hours, and the due-date and hours writes back |
| [Work](../work/domain.plan.md#roadmap-item) | Customer/Supplier | `ICalendarPlanReads`, `ICalendarPlanChanges` and `ICalendarCapacity`, answered by `RoadmapCalendarPlans` and `RoadmapCalendarCapacity` under `FileSystem/` over Work's plan contract, with `StartShelfPlan` sending `ImportPlanItems` | `GetPlan`, `ImportPlanItems`, `IPlanChangeNotice` and the plan's ports in `Backlog.Modules.Work.Contracts` | The plan bars, the shelf drop, and a day's capacity |
| [Events](../events/domain.md#knowledge-event) | Customer/Supplier | `ICalendarEventReads`, answered by `EventsCalendarEvents` under `FileSystem/`, or `NoCalendarEvents` (Off) in a host without Events | `ListDecidedEvents` in `Backlog.Modules.Events.Contracts` | The event bars and key dates |
| The desktop shell | Composition root | `ICalendarWindowScope`, which the shell answers from the window's view state ([ADR 0099](../../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md)), and `ISurfaceNavigator` (local ADR 0098 §5) | The repository scope and colours; the `tasks` surface id and its `entry` key | Narrowing the Tasks layer, colouring chips and bars, and opening a task in the Tasks view |

### Inbound dependents (known)

| Consumer (context/module) | DDD pattern | Integration mechanism | Contract | What it relies on |
|---|---|---|---|---|
| The desktop shell | Composition root | A view-group `ShellSurface`, id `calendar` (local ADR 0098) | The surface registration | The Calendar's own header tab after the view switch `Tasks \| Board \| Roadmap` (local ADR 0099 §6), and `lastView: calendar` reopening on it |
