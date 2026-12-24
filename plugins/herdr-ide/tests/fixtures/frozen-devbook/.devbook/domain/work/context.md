# Work

```meta
index: root
type: context
c4: [backlog.desktop.work]
related: [.devbook/arc42/05-building-block-view.md#desktop-app, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md#1-work-owns-goals-and-impediments-sprints-are-retired, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/arc42/08-crosscutting-concepts.md#feature-enablement, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
code: [src/Modules/Work]
```

Work holds the person's work across projects and repositories as the person works it:
a goal, the plans that reach it, the tasks that carry them out, and what holds them
back. It is a core context. Tasks and Roadmap Planning merged into it under
[local ADR 0085 §1](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts),
and Goals under
[local ADR 0097 §1](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md#1-work-owns-goals-and-impediments-sprints-are-retired);
its code is `Backlog.Modules.Work`, the task under `Backlog.Modules.Work.Tasks` and the
plan under `Backlog.Modules.Work.Plans`; its screens are `Backlog.Modules.Work.UI`, the
Tasks pane and the Roadmap view.

Four aggregates, each the boundary of its own rules:

| Aggregate | Holds |
|---|---|
| [Task](domain.task.md#task) | One piece of work: a prompt, task, idea or test, with its status, execution priority, steps, schedule and effort. A triaged [Inbox Item](../inbox/domain.md#inbox-item) becomes a task, and a task projects to GitHub and the Copilot CLI. |
| [Plan](domain.plan.md#plan) | The forward plan: what is intended, when, in which order, and what waits on what, as [Roadmap Items](domain.plan.md#roadmap-item). An item may name the task that executes it, and holds work not yet refined into a task. |
| [Goal](domain.goal.md#goal) | What the person works towards, its due date, and the plans, tasks, pull requests and sessions attached to it. |
| [Impediment](domain.impediment.md#impediment) | What holds work back, its state and history, and the tasks, pull requests and plans it holds back. |

**Task and Plan name no goal or impediment:** no field, tag, status or entry-text token
on either does, and attaching work to a goal changes nothing on it. A goal holds its
work by identity, a plan by its tag and a task by its id, and reads its state on every
reading; it keeps no copy. A task's blocked mark raises no impediment.

```mermaid
flowchart LR
    Reading["Stand-up Reading, over an Iteration"] --> Goal
    Reading --> Impediment
    Goal -->|attaches| Plan
    Goal -->|attaches| Task
    Goal -->|attaches| PR[Pull request]
    Goal -->|attaches| Session
    Impediment -->|holds back| Plan
    Impediment -->|holds back| Task
    Impediment -->|holds back| PR
```

Inside the boundary as well:

- capacity: the [pace](#story-points-a-week) a plan's length is drawn from when the
  plan states no due date, the [working week](#working-week) it is counted over, and
  the [day overrides](domain.md#day-override) on it;
- [My Day](domain.md#my-day), one rule over the tasks and the plans a person picked
  for today (local ADR 0097);
- the [Iteration](domain.md#iteration) a person reads their goals in, and the
  [stand-up](domain.md#stand-up) that reads goals, finished work, planned work and
  impediments over it. Goals, impediments and the stand-up are always on (local
  [ADR 0097 §9](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md#9-the-goals-view-leads-work-always-on));
  the [weekly review](features.goals.md#the-weekly-review) is behind the
  [Weekly review](#weekly-review) flag.

*Priority* is split on purpose: a task owns its execution priority, a plan its
planning priority and sequence, and
[neither writes or derives the other's value](domain.plan.invariants.md#invariant-planning-priority-never-touches-the-task).

The plan, the pace and the working week follow their owner across the devices they
have paired
([ADR 0088](../../arc42/adr/0088-what-rides-the-task-feed.md),
[ADR 0096](../../arc42/adr/0096-entry-text-import-and-the-roadmap.md)).

Outside it:

| Concern | Owner |
|---|---|
| What arrives and how it is triaged | [Inbox](../inbox/domain.md#inbox-item) |
| The knowledge a task links to | [Brain](../brain/domain.md#knowledge-note) |
| A session a goal holds | [Sessions](../sessions/domain.session-log.md#agent-session) |
| A pull request's state | [Repositories](../repositories/domain.md#pull-request-status) |
| The effort a devbook chapter registers, which a plan totals but never owns | [Devbook](../devbook/domain.md#shared-value-objects) |

The settings screen lists each feature flag below from the feature catalog in `AppFeatures.cs`. A person's choice is kept in `features.json` beside the app's other per-device choices.

The Work component of the desktop app owns tasks, plans, goals and impediments:
entries, their sub-items and text, the Tasks pane, the Roadmap view over planned work,
and the Goals view with its stand-up and weekly review (local ADR 0097). What a task or
a goal means and the rules it keeps are the [Work context](context.md)'s.
How a task reaches another device is Sync's, and a pull request's state is read from
Repositories through a port.

## GitHub integration

```meta
type: feature-flag
key: github-integration
default: on
related: [".devbook/domain/work/features.task.md#issue-projection-and-state-read-back"]
```

- **On:** Offers GitHub access in settings, pushing an entry to an issue, and refreshing issue or pull request state.
- **Off:** The Tasks pane hides the actions that reach GitHub.
- **Default:** On, and marked `DEV`, the settings screen's mark for a feature still under construction (`AppFeatureStatus.Dev`; see [Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).
- **Retired:** When the integration leaves `DEV`.
- **Key:** Not the adapter of the same name in `Backlog.Infrastructure.GitHub`.

## Copilot CLI

```meta
type: feature-flag
key: copilot-cli
default: on
related: [".devbook/domain/work/features.task.md#hand-off-to-copilot-cli"]
```

- **On:** Offers to start GitHub Copilot CLI from an entry, and from a devbook chapter in Devbook.
- **Default:** On, and marked `DEV`.
- **Retired:** When the hand-off leaves `DEV`.
- **Key:** In the shared kernel's `AppFeatureKeys` rather than in either context.
- **Why:** Two contexts read this one key.

## Clear My Day overnight

```meta
type: setting
key: my-day-preferences.json
scope: user
default: on
related: [.devbook/domain/work/features.task.md#my-day, .devbook/domain/work/domain.md#my-day, .devbook/domain/work/requirements.task.md#my-day, .devbook/arc42/adr/0088-what-rides-the-task-feed.md]
```

Whether today's [My Day](domain.md#my-day) starts empty each morning. On, the
default, a task is in My Day only on the date it was picked for, so yesterday's
list clears itself. Off, an unfinished task picked on an earlier day stays in My
Day until the person ticks it off or takes it out. A task ticked off on an
earlier day leaves either way, and a task picked for a later day never shows
early. A plan put on My Day is read the same way, because My Day is one rule over
both (local ADR 0097).

The person sets it on the desktop, on the Tasks page of Settings. The phone has
no switch of its own and follows the desktop's choice. The choice syncs, so
every paired device lists the same My Day
([ADR 0088 §9](../../arc42/adr/0088-what-rides-the-task-feed.md),
accepted). Flipping it never rewrites a task, because each device applies it
when it reads My Day. A device that never received a choice reads it as on.

## Story points a week

```meta
type: setting
key: planning-velocity.json
scope: user
default: 7
related: [.devbook/domain/work/features.plan.md#placing-a-plan-in-time, .devbook/domain/work/features.plan.md#syncing-the-plan-between-devices, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md#6-the-importer-places-the-window-the-pace-is-the-persons, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/work/context.md#working-week]
```

This setting is how many story points the reader gets through in a working week.
It is a positive decimal, held to four places. A week is the hours of the reader's
[working week](domain.md#working-week), 42.5 on the default week. A plan needs
its effort × those hours ÷ this pace, counted over the hours the reader works
(ADR 0096, proposed).

It is the divisor behind one thing only: an imported plan that states no due
date gets a **length from its effort**. Each of its repository
[parts](domain.md#part) is as long as the story points registered by the work
filed there, divided by that repository's figure, and
[never shorter than a day](domain.plan.invariants.md#invariant-a-window-sized-by-effort-is-never-shorter-than-its-start-day).
A plan that does state a due date
[ends on it](requirements.plan.md#requirement-a-due-date-ends-the-plan-whatever-its-effort),
and this figure is not consulted.

It is a **reading preference, not an estimate** (ADR 0096 §6). The effort
stays the tasks' own, added and never invented; the placement adds only how fast
the reader says they work through it. A plan whose window is still sized by its
effort [keeps up with its work](features.plan.md#placing-a-plan-in-time) at the pace in
use, so changing the pace re-lays those bars. A measured pace moves them too, at
the next load.

**The paces.** A band is placed at
[the first that applies](requirements.plan.md#requirement-the-pace-in-use-is-the-first-one-that-applies):

| Pace | How it is counted | Stored |
|---|---|---|
| Set by hand | The figure the reader sets on one repository band; on the default band it is the typed pace | Yes |
| Measured over two weeks | Effort completed in the measuring period ÷ its working hours, per working week | No, counted afresh on every read |
| Measured over four weeks | The same, over four weeks | No |
| Measured over eight weeks | The same, over eight weeks | No |
| Typed | The figure the reader types for every band, **Mine** | Yes |

A measured pace counts the effort of every backlog entry completed in the
measuring period.

A **measuring period** is whole calendar weeks, today included. Its hours include
the [day overrides](domain.md#day-override) in it, while a working week stays the
weekly pattern's total
([requirement](requirements.plan.md#requirement-a-measured-pace-counts-the-hours-in-its-stretch)).
With no overrides it measures the points divided by its weeks (2, 4 or 8), and a
blocked day raises the figure. A period that finished nothing estimated measured
no pace and cannot be picked. Besides the typed pace and the ones set by hand, only
the choice is stored. With no choice made, the two-week pace counts as chosen.

**Kept per repository band**, because productivity differs from one project to
the next, with one **global** pace beside them (ADR 0096 §6 as amended on
2026-09-26 and on 2026-10-07). Each part of a plan is placed at the pace in use
for its own repository:

| The part is filed under | Pace in use |
|---|---|
| A repository with its own pace | That repository's pace set by hand or chosen measured pace, counted over the entries filed under it |
| A repository nobody has set a pace for | The global typed pace and chosen period, measured over that repository's own entries; a global pace set by hand counts here as no choice made |
| No repository, or a repository nobody configured | The global pace, measured over every finished entry once |
| Any of these, when the chosen measuring period has since gone empty | The next measuring period that measured something, else the typed pace, and the roadmap says so |

A plan filed under several repositories draws a bar in each of their
[bands](domain.md#band), and its window ends on the latest of those bars
([Placing a plan in time](features.plan.md#placing-a-plan-in-time)). An entry filed
under two repositories counts in full toward both. A repository keeps no pace of
its own until the reader sets one, so no bar moves on upgrading. The first change
gives it its own entry. The half not being changed, the typed pace or the choice,
is copied from what the repository read at that moment. Repositories are named by
their Settings alias, compared without regard to case.

Per value:

- **A pace that cannot be read**
  [reads as seven points a working week](requirements.plan.md#requirement-a-pace-that-cannot-be-read-is-seven-points-a-week).
  On the default week that is about 1.4 points a worked day. A pace of zero gives
  no length, and a default nobody chose should place a plan rather than refuse.
- **A file from when the pace was a day** holds `storyPointsPerDay` and reads
  as seven times it; the next change writes `storyPointsPerWeek` in its place.
- **A typed pace the roadmap cannot store as typed**
  [is refused](requirements.plan.md#requirement-a-typed-pace-the-roadmap-cannot-store-as-typed-is-refused).
  The file and the field hold four decimal places, so a finer pace would be
  written as zero and silently read back as the default. A parser that allowed
  group separators would read `2,5` as `25`. Every imported plan would be a
  tenth of its length with nothing on screen looking wrong.

Where the pace is changed and shown:

- Each pace is changed on the roadmap, beside the chart it sizes. The typed pace,
  **Mine**, is the one points field ("pt/wk"), in the chart's heading.
- Each band carries its pace under its name in the chart's sidebar, above its
  named lanes, in the same two rows whether it measured anything or not. Releasing
  its slider sets the band's own pace. A **Measured** button returns the band to
  its measured pace, and an info mark lists what was finished a week over the
  last two, four and eight weeks and the pace placing the band.
- A repository's own pace sits in its band. The global pace, the **default**,
  sits in the band for work under no repository, measured over all finished work.
  That band is always drawn with the chart, so the default can always be edited.
  Every repository band with no pace of its own shows it until edited.
- A measuring period that finished nothing says so in the info mark, and the next
  period that measured something places the band.
- A band that measured nothing in any period has no **Measured** button. A line
  under its slider says that Mine is used, and the slider runs from half the
  typed pace to double it.
- The pace is read per placement, not pinned at startup.

How the pace is stored and travels:

- The device stores it in `planning-velocity.json`: the typed pace, the chosen
  `source`, and an optional `repositories` object holding each repository's own
  pair. A file without a `source` reads as no choice made. A file without
  `repositories` reads as it always did.
- The choice is one person's, so it follows that person. With sync on, the typed
  pace, the chosen source and every repository's own pace travel between their
  paired devices. A second machine then does not start again at seven
  ([ADR 0088](../../arc42/adr/0088-what-rides-the-task-feed.md);
  see [Syncing the plan between devices](features.plan.md#syncing-the-plan-between-devices)).
- The working week travels with the pace, as a `workingWeek` key in the same file
  and the same synced document
  ([ADR 0096](../../arc42/adr/0096-entry-text-import-and-the-roadmap.md)). The key
  holds the weekly pattern and an `overrides` list of `{date, worked}` pairs, one
  per [day override](domain.md#day-override). A file without the key reads the
  device's own [working week](context.md#working-week), or the
  default week, and writes the key on its next change. How the overrides travel
  is in [the requirements](requirements.plan.md#carrying-the-pace-with-the-person).

## Working week

```meta
type: setting
key: working-hours.json
scope: user
default: Monday to Friday 09:00-17:30; Saturday and Sunday not worked
related: [.devbook/domain/insights/features.md#personal-productivity-dashboard, .devbook/domain/insights/features.md#hours-worked, .devbook/domain/insights/domain.md#office-hours, .devbook/domain/work/features.plan.md#placing-a-plan-in-time, .devbook/domain/work/domain.md#working-week, .devbook/domain/work/domain.md#day-override, .devbook/domain/work/features.plan.md#blocking-and-unblocking-a-day, .devbook/domain/work/features.plan.md#setting-days-off-in-a-list, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
tests: [unit:dotnet:Backlog.Infrastructure.FileSystem.UnitTests.WorkingHoursSettingsStoreTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.SettingsWorkingHoursTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_grid_outlines_the_hours_of_the_working_week]
```

```mermaid
flowchart LR
    Week[Working week] -->|outlined, nothing recomputed| Grids[Hour grids]
    Week -->|counted, days not worked skipped| Roadmap
    Week --> Hours[Hours worked]
    Roadmap -->|sets| Override[Day override]
    Override --> Hours
```

Which hours the reader meant to be working, as seven independent days. Each day is worked or not, with its own start and end. The setting holds seven days rather than one range plus a set of working days.

- **Why:** a single range cannot say that a reader starts at seven on Fridays.

It is capacity, so it belongs to Work with the pace and the day overrides; it moved
here from Insights under
[local ADR 0085 §1](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts).
[Insights](../insights/context.md) reads it for the dashboard and never writes it.

On the dashboard the working week is presentation only. The hour grids outline the hours the week claims, and nothing else changes: no figure is recomputed and no work is excluded. Agent-active time at eleven at night counts as much as time at eleven in the morning. A grid that quietly dropped out-of-hours work would answer a different question from the one its tile is named for. The outline lets the reader see the difference.

The roadmap does count it ([ADR 0096](../../arc42/adr/0096-entry-text-import-and-the-roadmap.md), proposed). A plan sized by its effort is counted over the hours this week claims and skips the days not worked. A pace's week is this week's total hours. Day and week columns show their working hours, and days not worked are shaded. See [Placing a plan in time](features.plan.md#placing-a-plan-in-time).

This setting holds the weekly pattern only. A single date that differs from it, a holiday or a worked Saturday, is a [day override](domain.md#day-override). The person sets it on the roadmap, by pressing a day head ([Blocking and unblocking a day](features.plan.md#blocking-and-unblocking-a-day)) or in the Days off dialog ([Setting days off in a list](features.plan.md#setting-days-off-in-a-list)). A day override travels inside the same `workingWeek` key.

The dashboard's hour grids ignore the overrides. Its [Hours worked](../insights/features.md#hours-worked) part reads them, because it splits the person's actual hours by their [office hours](../insights/domain.md#office-hours), and a blocked date has none.

An hour is outlined when **any part** of it falls inside that day's hours, so a day ending at 17:30 outlines the 17:00 hour. There is no half-marked cell to draw, and leaving the hour out would claim that work at ten past five happened out of hours.

Per value:

- **A day marked not worked** outlines nothing and keeps its hours. Turning it back on restores them, not the defaults.
- **A day whose end is at or before its start** outlines nothing. The settings screen refuses such a range with a message naming the hours it will not take, so only editing the file by hand reaches this state. A grid that outlined every hour because two times were the wrong way round would be worse than one that outlined none.
- **No file, or one nobody can read,** is the default week. A day the file does not mention also comes from the default, rather than being read as a day off. Nothing stored means nobody said, and answering "not a working day" for the reader is the assumption this surface exists to avoid.

The person changes it on the settings screen, one day at a time. It is stored in its own file beside the app's other per-device choices. A section of the workspace pointer would be rewritten every time somebody moved Friday's finishing time. Times are written as `HH:mm`, as the reader spells them.

The Working week page's headline says the week in force in one sentence, read from the stored week, so a refused time never reaches it:

- The usual week reads `You work Mon–Fri, 09:00–17:30.`
- A run of three worked days or more reads as a range and the rest as a list, so `Mon, Tue, Thu, Fri` shows where the gap is.
- The hours are named only when every worked day shares them. Otherwise the sentence ends `each day at its own hours`.
- A week with no worked day says `You have no working days set.`

`scope: user` fits: the choice is one person's and follows them. With sync on, the week travels as a `workingWeek` key inside the roadmap's synced `planning-pace` document, newest change winning (ADR 0096). A change here writes `working-hours.json` and that key together. A week pulled from another device replaces this file, so `working-hours.json` stays the device's copy and the dashboard keeps reading it. A pace document without the key leaves the file alone, and the device's next change writes the key.

## Weekly review

```meta
type: feature-flag
key: weekly-review
default: off
related: [".devbook/domain/work/features.goals.md#the-weekly-review", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md"]
```

Turning it on shows the Weekly review option in the Home shell's header, right after the Inbox's. It gives the [weekly review](features.goals.md#the-weekly-review) the whole screen in place of the main view, as the Inbox does. Pressed again, or Escape, returns to that view.

It ships off and marked `DEV` while the review is new. The key is Work's own; how a switch is listed and kept is [Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement).

## Iteration length

```meta
type: setting
key: work.iteration-length
scope: user
default: week
related: [.devbook/domain/work/features.goals.md#choosing-the-iteration, .devbook/domain/work/domain.md#iteration]
```

How long the window is that a person reads their goals and stand-up in: `day`, `week`, `two-weeks` or `month`. [Iteration](domain.md#iteration) says which days each covers. The choice travels with the person to every device. It also sets the length whose last four iterations a [forecast](domain.goal.md#goal-forecast) reads the done rate from.

## Two-week start

```meta
type: setting
key: work.iteration-anchor
scope: user
related: [.devbook/domain/work/features.goals.md#choosing-the-iteration, .devbook/domain/work/domain.md#iteration]
```

The date two-week iterations are counted from; each window starts on it or a whole number of fourteen days from it. It has no value until the person first chooses `two-weeks`, which asks for it and offers the Monday of the current week. Changing it moves every two-week window and changes no goal or impediment.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2). Its groups are always listed: Work has no switch.

- `ListEntries` and `GetPlanItems`: `list_entries` and `get_plan_items`.
- `GetPlannedWork` and `GetRoadmap`: `get_planned_work`, and `get_roadmap`, its old name, kept as an alias, each the `Tool` of its own Plans use case.
- The tracker: `find_item`, `read_item`, `transition`, `set_blocked`, `comment`, `link_change`, `link_session`, `create_item`, `set_devbook_references` and `list_devbook_references`, each the `Tool` of its own Tasks use case, such as `TransitionItem` for `transition`.
- The goals and impediments: each tool the `Tool` of its own Goals use case, named for the agent operation, such as `UpdateGoal` for `update_goal`, or `CreateGoalForAgent` for `create_goal` where the screens' use case already holds the name. They name tasks by id and plans by tag, as a goal does, and read neither aggregate (local [ADR 0097 §12](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md#12-stored-values-were-renamed-for-work)). The goal tools are `list_goals`, `create_goal`, `update_goal`, `delete_goal`, `attach_to_goal`, `detach_from_goal` and `read_iterations`; the impediment tools are `raise_impediment`, `link_to_impediment`, `unlink_from_impediment` and `set_impediment_state`. A pull request is named by repository and number, and no tool attaches a session (local [ADR 0097](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md)). A refusal carries its rule's code, such as `work.goal.item-belongs-to-one-goal` or `work.iteration_length_unknown`.

`LinkSession` composes two contexts: the entry is Work's, and `link_session` tells the [Sessions](../sessions/context.md#over-mcp) request queue that a session picked the entry up. Devbook's decision and sync-direction tools compose Work with [Devbook](../devbook/context.md#over-mcp). A composing group only combines calls; each rule it reaches stays in one context.

[No tool deletes a backlog entry](requirements.task.md#requirement-no-agent-tool-deletes-a-backlog-entry), on purpose. A deleted entry disappears from every device, and no tool call brings it back: a person restores its change set in the Changes surface. A [linked task](requirements.task.md#requirement-restore-deleted-tasks-restores-every-deleted-task-of-the-target) can also return with its target.

Every group that takes a `repository` argument resolves it through Work's `IRepositoryDirectory`. That is a lookup, not a second context.

## Interfaces

- **The Tasks pane, the Roadmap view and the Goals view:** the `Tasks`, `Roadmap` and
  `Goals` folders of `Backlog.Modules.Work.UI`, which the shell offers. The weekly review
  is the `Goals/WeeklyReview` folder; it reaches none of the modules it reads, so the
  window's shell gathers what it checks and carries out each action.
- **The use cases:** the commands and queries in `Backlog.Modules.Work.Contracts`' `Tasks`,
  `Plans` and `Goals` namespaces, such as `ListTasks`, `ChangeTaskStatus`, `GetPlan`,
  `ImportPlanItems`, `ListGoals` and `RaiseImpediment`, each with its own `Response`. Other
  contexts and the screens inject their handlers; the read records they share are `TaskView`,
  `RoadmapPlanDto`, `GoalDto` and `ImpedimentDto`.
- **The notices:** `IPlanChangeNotice`, `IGoalChangeNotice` and `IImpedimentChangeNotice`, which a
  screen re-reads on after a change commits or a copy arrives from another device.
- **The ports:** `ITaskLookup`, `ITaskFollowUps`, `IPlanningVelocity`, `IRoadmapItemRollup` and
  the other interfaces in `Backlog.Modules.Work.Contracts` that are not a use case.
  `IGoalPullRequestReader` is the goals port an adapter answers from Repositories' contract.
- **The blocked mark:** a `blocked:` token with the day it was set, on the task's
  metadata line; an agent sets or clears it with `set_blocked`.
- **Checkpoints:** a folder `checkpoints/<UTC time>/` beside `backlog.db`, holding a
  consistent copy of the database and copies of the devbook state and remarks stores,
  taken before a writing MCP tool runs.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Work.Contracts` | The use cases other code sends, the notices, the ports and the specs, which reference only the shared kernel |
| `Backlog.Modules.Work` | The task, plan, goal and impediment models, their use cases and services, and their adapters |
| `Backlog.Modules.Work.UI` | The Tasks pane, the Roadmap view, the Goals view and the weekly review |

Every module publishes a `.Contracts` project
([local ADR 0085 §7](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#7-contracts-hold-what-callers-send)).

Work's adapters sit in the module, in folders
([local ADR 0085 §8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#8-storage-and-adapters-sit-in-their-module)):
what serves one area sits in that area, what serves the module sits at its root, and nothing
under a `Domain/` folder uses SQLite, MCP, HTTP or the file system.

In each area a use case is one file, a `public static class` named after it that holds its
`Command` or `Query`, its `Response`, its `Handler` and, where an agent calls it, the MCP
`Tool` that only maps arguments to the command
([local ADR 0085 §6](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)).
A use case other code sends is split at the assembly line: its `Command` or `Query` and its
`Response` in `Work.Contracts`, its `XHandler` in the module's file of the same name. No
façade stands in front of a handler, and no use case answers another's DTO: the read records
several contexts share — `TaskView`, `RoadmapPlanDto`, `GoalDto`, `ImpedimentDto` — sit in
`Work.Contracts`, and a command's `Response` carries one. A query projects into its response:
its handler takes its area's read port — `ITaskReads`, `IPlanReads`, `IGoalReads` or
`IImpedimentReads` — which sits beside the area's repository port, and the SQLite reads in the
area's `Storage/` select what that query answers, so no query loads an aggregate. The plan
and the goal raise `PlanChanged` and `GoalChanged`, and a task raises `TaskChanged` or
`TaskStatusChanged`; their handlers raise the notice the screens re-read on and hand the change to
the sync loop, after the command commits. This is the shape every later
module takes.

```text
Backlog.Modules.Work/
├── Tasks/  Plans/  Goals/   one area per aggregate
│   ├── ChangeTaskStatus.cs  one file per use case, its tool inside it, or the handler of a
│   │   AddItem.cs  …        use case published in .Contracts
│   ├── Domain/              the aggregates, their rules and events; no technology
│   ├── Services/            what the use cases share, such as PlanWrites and GoalChanges
│   ├── Extensions/          the area's registration
│   ├── I…Repository.cs      the write port, and I…Reads.cs beside it the read port
│   ├── Storage/             the area's SQLite repository, its reads and documents
│   └── Mcp/                 the wire records the area's tools share, and their helpers
│                            (Goals/ also has FileSystem/)
├── Storage/                 WorkSqliteRegistration: the four tables
├── Mcp/                     WorkMcpTools: the set the channel composes
├── Sync/                    the answer to ITaskReplication, every Work feed document
├── FileSystem/              workspace stores and joins over other contexts
├── GitHub/  SpecManager/    the task connectors
└── Extensions/              AddWorkAdapters() and the module's registration
Backlog.Modules.Work.Contracts/
└── Tasks/  Plans/  Goals/   the published use cases, the shared read records, the specs,
                             the notices, the ports and the published rules
```


The goals and impediments are kept in the `work_goal` and `work_impediment` tables of
`backlog.db`. A file from before Goals merged into Work has its `goals_*` rows, or older
`progress_*` rows, copied over once on first open, and the change journal still restores
a revision written under the old names (local
[ADR 0097](../../arc42/adr/0097-goals-and-impediments-replace-sprints.md#12-stored-values-were-renamed-for-work)).
What travels is unchanged: one `goal` and one `impediment` document each. A goal without a
due date travels with no date; a build from before due dates were optional shows it due
1 Jan 0001, and a newer build reads 0001-01-01 as no date. The phone's stand-up context
leaves out pull request titles.

The module holds four aggregates, a task, a plan, a goal and an impediment:

![Code — Work](c4:backlog-desktop-work-code)
