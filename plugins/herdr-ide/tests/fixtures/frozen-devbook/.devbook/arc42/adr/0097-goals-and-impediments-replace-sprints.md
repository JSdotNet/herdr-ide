# ADR 0097: Goals and impediments replace sprints

```meta
date: 2026-12-20
related: [".devbook/domain/work/context.md", ".devbook/domain/work/domain.goal.md#goal", ".devbook/domain/work/domain.goal.md#goal-progress", ".devbook/domain/work/domain.goal.md#goal-forecast", ".devbook/domain/work/domain.goal.md#goal-attachment", ".devbook/domain/work/domain.goal.invariants.md#goal", ".devbook/domain/work/domain.impediment.md#impediment", ".devbook/domain/work/domain.impediment.md#holds-back", ".devbook/domain/work/domain.impediment.md#stand-up-reading", ".devbook/domain/work/domain.impediment.invariants.md#impediment", ".devbook/domain/work/domain.md#iteration", ".devbook/domain/work/domain.md#delivered", ".devbook/domain/work/domain.md#planned", ".devbook/domain/work/domain.md#settled", ".devbook/domain/work/domain.md#ready-to-resolve", ".devbook/domain/work/domain.md#roadmap-item-gathering", ".devbook/domain/work/domain.plan.md#roadmap-item", ".devbook/domain/work/domain.plan.md#roadmap-tag", ".devbook/domain/work/features.goals.md#the-goals-view", ".devbook/domain/work/features.goals.md#the-stand-up", ".devbook/domain/work/features.goals.md#tracking-an-impediment", ".devbook/domain/work/features.goals.md#attaching-work-to-a-goal", ".devbook/domain/work/features.goals.md#pull-request-status", ".devbook/domain/work/features.goals.md#goals-on-the-phone", ".devbook/domain/work/features.goals.md#syncing-goals-and-impediments", ".devbook/domain/work/requirements.goals.md#tracking-an-impediment", ".devbook/domain/work/requirements.goals.md#attaching-work-to-a-goal", ".devbook/domain/work/features.task.md#plans-view", ".devbook/domain/work/requirements.task.md#plans-view", ".devbook/domain/work/features.task.md#my-day", ".devbook/domain/work/requirements.task.md#my-day", ".devbook/domain/sessions/features.md#start-a-session-from-an-entry", ".devbook/domain/sessions/requirements.md#start-a-session-from-an-entry", ".devbook/domain/sessions/domain.session-log.md#session-identity", ".devbook/arc42/08-crosscutting-concepts.md#strategic-rules", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md", ".devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md"]
c4: [backlog.desktop.work]
c4-touches: [backlog.desktop.shell, backlog.desktop.insights, backlog.desktop.sessions, backlog.desktop.mcp, backlog.desktop.sync, backlog.mobile, backlog.cloud, backlog.taskStore]
```

Work owns two aggregates beside Task and Plan: a **Goal**, which gathers plans, tasks, pull
requests and sessions toward a due date, and an **Impediment**, which tracks what holds back a
task, a pull request or a plan, and which only a person raises and resolves. There are no
sprints: an iteration is a viewing window, and the stand-up is a reading. Task and Plan name no
goal or impediment. The Goals view leads Work's views, the Roadmap draws the goals in a band,
and a plan in the Tasks pane is read and queued as a whole.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built, except session
attachments (§3, §7, §8), which were proposed in the record they come from and are not built. A
**local** decision; every bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0028 (Progress as its own boundary), 0035 (goals and impediments replace
sprints), 0037 (a session attaches to a goal), 0072 (the Tasks pane groups by plan) and 0075
(goals merge into Work). The domain rules — goal progress and forecast, the iteration lengths,
the stand-up blocks, the impediment states, the plan rail and the plan entry states — live in
Work's and Sessions' chapters this record links; it keeps the architecture.

**Sprints asked for more ceremony than the work has.** Opening and closing a sprint and deciding
every leftover's fate answered two questions: are we getting to what we promised, and what is in
the way? A stand-up asks them on any cadence, as a reading of work already recorded.

**Membership is not a property of a task.** Which goal holds a task, and what holds it back, are
facts about the goal and the impediment. Stored on the task, they would change its entry text and
sync with every task.

**What blocks work has its own life.** A `blocked:` mark says a task cannot move, not who was told
or when to look again. Raising an impediment from the mark filled the list with 29 nobody had
raised, within eight days.

**The work starts with a goal.** A person sets a goal, makes plans that reach it and works the
tasks; the traffic between goals and plans already ran both ways. One rule spans them: a goal
counts exactly the entries a plan's Roadmap Item gathers.

**A plan runs unattended.** `execute-plan` runs its entries in nested sessions on the plan branch
(ADR 0094 §2); an entry queued on its own would start a second session outside the plan's order.

## Decision

```meta
```

```mermaid
flowchart LR
    Task["Task<br/>id, status, linked pull requests"]
    Plan["Plan<br/>Roadmap Items by tag, pace"]
    Goal["Goal<br/>attachments, due date"]
    Imp["Impediment<br/>held-back items, history"]
    Repo["Repositories<br/>pull request status"]
    Sess["Sessions<br/>session state, branch"]
    Phone["Phone<br/>reads; edits impediments"]
    Task -->|by id| Goal
    Plan -->|by tag| Goal
    Task -->|by id| Imp
    Plan -->|by tag| Imp
    Repo -->|contract| Goal
    Sess -.->|attached session| Goal
    Goal -->|goal, stand-up-context| Phone
    Imp -->|impediment| Phone
    Phone -.->|impediment-edit| Imp
```

### 1. Work owns goals and impediments; sprints are retired

```meta
```

Work holds four aggregates: Task, Plan, Goal and Impediment. The goal and impediment code lives
in Work's projects under `Backlog.Modules.Work.Goals`, `Backlog.Modules.Work.Contracts.Goals`
and `Backlog.Modules.Work.UI.Goals`; `GoalTasks` and `StandUpPace` read tasks and the pace in the
module. `RepositoriesGoalPullRequests` reads Repositories' contract from Work's adapters
(ADR 0085 §9). Work's own screens read goals in process; the hooks in
`Backlog.UI.Components.Goals`, such as `GoalControlSlot`, stay for the screens outside Work: the pull requests pane, the plan shelf and the work links.

Sprint series, sprints, their membership, close outcomes, the sprint settings and the
`sprint-series` document kind are gone, and nothing replaces a series. Recorded series were
dropped, not converted. A `sprint-series` document still on the feed is ignored by the merge, and
the `progress_series` table stays unread.

### 2. A goal names its work by identity; Task and Plan name no goal

```meta
```

A goal holds a plan by its tag, a task by its id, a pull request by repository and number, and a
session by agent and session id, and reads each one's state on every reading, keeping no copy.
A task filed under an attached plan later counts without anyone adding it.

**No task or plan field, tag, status or entry-text token names a goal or an impediment.**
Attaching work, holding it back and every impediment change leave the task and plan as they were.
Work never stores an impediment id on a task. It reads the blocked mark only to show an item
blocked, and never raises an impediment from it.

### 3. A goal gathers work toward a due date

```meta
```

A [Goal](../../domain/work/domain.goal.md#goal) has a title, an optional outcome and an optional
due date; without one it is due on the last day of the current iteration, worked out on every
reading and never stored.

| Attachment | Counts |
| --- | --- |
| A plan | each entry its Roadmap Item gathers |
| A task | 1; its linked pull requests ride along |
| A pull request | 1 |
| A session | 1; its linked tasks and its branch pull request ride along |

Counting goes through Roadmap Item Gathering in process, so a goal and the Roadmap count a plan
alike. An item belongs to at most one goal. A session is done by its work — its branch pull
request merged, or every linked task done — and never by finishing; its state comes from
Sessions, its tasks from Work and its pull request from Repositories
([Goal Progress](../../domain/work/domain.goal.md#goal-progress)). Only the full session id is
stored, because an id is unique within its agent
([Session Identity](../../domain/sessions/domain.session-log.md#session-identity)).

A goal is **At risk** when its forecast, from the done rate of the last 4 iterations, lands after
its due date, or when an open impediment holds back one of its items
([Goal Forecast](../../domain/work/domain.goal.md#goal-forecast)).

### 4. The iteration and the stand-up are readings

```meta
```

An [Iteration](../../domain/work/domain.md#iteration) is a window computed when read; Work stores
none, and its length and two-week anchor are settings (ADR 0088 §10).
[The stand-up](../../domain/work/features.goals.md#the-stand-up) is derived on every reading and
stores nothing. The counting and stand-up rules live in `Backlog.Modules.Work.Contracts.Goals`
(`GoalItems`, `StandUpReading`), which the desktop and the phone both call.

### 5. An impediment has its own lifecycle, and only a person moves it

```meta
```

An [Impediment](../../domain/work/domain.impediment.md#impediment) is an aggregate with its state
history. It [holds back](../../domain/work/domain.impediment.md#holds-back) tasks, pull requests
and plans, named as a goal names them, so one picker serves both. A person raises and links from
the desktop Stand-up panel or the Backlog server's `raise_impediment` and link tools; the phone
raises and links nothing (§7).

**The blocked mark raises nothing.** The policy that raised an impediment for a blocked task is
retired, with the adapter that ran it. An impediment whose items are all
[settled](../../domain/work/domain.md#settled) reads as
[ready to resolve](../../domain/work/domain.md#ready-to-resolve), worked out on every reading and
never stored; resolving stays the person's move. The moves the aggregate allows are
`ImpedimentMoves.Allows`, published for the phone.

### 6. Every pull request row shows its checks and approvals

```meta
```

[Pull request status](../../domain/work/features.goals.md#pull-request-status) shows checks as
`passed/total` and approvals as `approvals/required`. The required count is the larger of the base
branch's protection rule and every ruleset pull request rule, read through GraphQL on the base
ref; a token that cannot read them leaves it unknown. Repositories publishes the status and Work
reads it through that contract (ADR 0102 §11); Work never calls GitHub for it.

### 7. The phone reads, and edits impediments only

```meta
```

On the phone a person reads goals, the stand-up and impediments
([Goals on the phone](../../domain/work/features.goals.md#goals-on-the-phone)), and may change
only an impediment's state, check-again date and note.

- **What only a desktop can find out**, a desktop writes as one `stand-up-context` document: each
  counted pull request's state, checks and approvals, those of every pull request an open
  impediment holds back, the pace, the working week, the iteration choice, and for each attached
  session its title, state and branch pull request. The phone never asks GitHub or Sessions. A `stand-up-context` from an older desktop, without
  the impediments' pull requests, reads them as not settled.
- **A phone edit is a command**: one `impediment-edit` document per change, carrying the value the
  phone saw. A desktop applies it only while the field still holds that value, so a desktop change
  made since stands, and retires it with a tombstone the phone settles by. A desktop applies a
  page's impediment edits after the page's other documents. The phone keeps the
  edits the feed returns, so an edit outlives a restart.
- Attaching, raising, linking and copying the stand-up are desktop actions, so the outbox gains no
  command kind.

### 8. Goals and impediments ride the task feed

```meta
```

A goal and an impediment each travel as one document, kinds `goal` and `impediment`, last write
wins per document (ADR 0088 §11). A session attachment rides inside its goal's document as kind
`session`. The `impediment` document is version 2: the task ids where version 1 keeps them, plus
every held-back item in link order with its kind and identity. It is also the JSON each impediment
row holds, so no column changed.

A version 1 desktop reads a version 2 document and keeps the tasks, but its save drops pull
requests and plans. **A version 2 reader keeps its own pull requests and plans over a version 1
write**, and every desktop moves to version 2 before a person links one. An older build leaves an
attachment of an unknown kind out of the goal.

### 9. The Goals view leads Work, always on

```meta
```

The In progress view became **Goals** and lost its Now board. Goals is a main view in ADR 0098 §3's
sense and leads the view switch, `Goals | Tasks | Board | Roadmap`; `Sessions | Pull requests`
stay a fused group of their own. Goals, impediments and the stand-up are always on: the
`progress` and later `goals` flags are retired, and the impediment tools ride the Tasks key.
`ShellView` gains `Goals`, and a stored `InProgress` reads as Goals.

### 10. The words

```meta
```

| Was | Becomes | Why |
| --- | --- | --- |
| Goals' *Done* | **Delivered**: status Done or every linked pull request merged | A task's *Done* stays the status alone |
| Roadmap Item aliases *planned work*, *planned item* | dropped | *Planned* is the stand-up's next-window work |

The screens keep their labels.

### 11. The Roadmap draws a Goals band

```meta
```

Below the milestones' Dates band, one locked row per goal in goal order draws its **span** — from
the earliest start of the plans it holds, or its first attachment's day, to its due day — its
title, `done/total` and **At risk** in words on a warning chip, its landing date as a marker, and
a goal mark on each plan it holds; selecting the span picks those bars out. A plan an open
impediment holds back draws a warning titled with it. The band reads Stand-up Reading in process,
is read-only, and is not drawn without goals. The phone draws no Roadmap.

### 12. Stored values were renamed for Work

```meta
```

Under ADR 0085 §4: the tables `goals_goals` and `goals_impediments` became `work_goal` and
`work_impediment`, rows copied once and the old tables kept unread (ADR 0086 §4), as was an
earlier `progress_*` file; the journal owners moved with them and old revisions still restore; the
error codes became `work.*`. Kept, as names of a thing: the sync kinds `goal`, `impediment`,
`stand-up-context`, `impediment-edit` and `iteration-settings`, the journal kinds, the phone's
`goals` table, the `goals` surface id and every MCP tool name with its `work:*` scope.
The goal and impediment tools pass through to Work. On the C4 map Goals folded into
`backlog.desktop.work`, and the strategic rule on Goals became one on Work's goals
([chapter 8](../08-crosscutting-concepts.md#strategic-rules)).

### 13. The Tasks pane always shows the plan rail

```meta
```

The List layout always shows the plan rail, so no grouping is stored; a `tasksGrouping` an earlier
build wrote to the shell navigation file is ignored and dropped on the next write. The layout
choice is stored per window (ADR 0098). The rail and its rows are Work's
([Plans view](../../domain/work/features.task.md#plans-view)).

### 14. A plan is queued only as a whole, and its entry state is derived

```meta
```

A plan entry's state (`PlanEntryState`) is derived on every reading from the entry, its plan's
session request and run, and its pull request; nothing is stored on the entry. A plan entry is
never queued on its own: the only way to start one is the plan's run
([Start a session from an entry](../../domain/sessions/features.md#start-a-session-from-an-entry)).
The session queue docks beside a wide list.

### 15. A plan reaches My Day by a date on its Roadmap Item

```meta
```

A plan is put on My Day by `in_my_day_on` on its
[Roadmap Item](../../domain/work/domain.plan.md#roadmap-item). The date rides the roadmap plan
document (ADR 0088 §4), so no new kind is needed, and is read by the task rule under Clear My Day
overnight (ADR 0088 §9). The phone reads the plan document for a plan's line on Today
([My Day](../../domain/work/features.task.md#my-day)).

## Verification

```meta
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.A_stored_in_progress_view_reopens_on_goals, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.Goals_leads_the_view_switch, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.Goals_is_offered_without_sessions_or_pull_requests, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_goals_view_draws_the_board_over_the_shells_tasks, unit:dotnet:Backlog.Desktop.UI.UnitTests.GoalsHostTests.An_item_another_goal_holds_asks_first_and_moves_on_confirm, unit:dotnet:Backlog.Modules.Work.UnitTests.Goals.GoalForecastingTests]
```

Tests show: a plan counts its entries and a task counts once with its pull requests; an item another
goal holds asks first; At risk from the forecast or an open impediment; the mark raises nothing; no
task field names a goal; the phone changes only an impediment's state, date and note; Goals is on
with no flag; an impediment holds back each kind at most once; ready to resolve changes no state;
version 1 and version 2 readers keep what they must.

## Consequences

```meta
```

- **No ceremony to keep up**, and a promise is checked against the measured pace.
- **What blocks work is followed through**, and the list says what can go. A ready impediment still
  counts as open until the person resolves it.
- **Work reads as the person works**, goal to task, in one module; Work became the largest module,
  and each aggregate keeps its own rules.
- **Every reading reads its owners**: each attached task, plan entry, pull request and session.
- **An older desktop can drop an impediment's pull requests and plans** until every desktop runs
  version 2, and a session attachment until every desktop knows the kind.
- **A finished session without a merged pull request or done task stays open**; the person detaches
  it or links its task.
- **A plan's entries can no longer run out of order** from the Tasks pane; an entry that must run
  alone leaves its plan first.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| Keep sprints | The ceremony is the cost, and it never tracked a blocker |
| Goals as tags on tasks, or a goal field on the task | A tag holds no due date or plan; it puts a goal into the entry text |
| Goals as a context of its own, read by Work through a published read | Work's screens would read goals through hooks, and the plan-counting rule would sit across a boundary |
| Goal lanes on Work's plan, or goals as milestones | A second home for the attachment; a milestone has one day and no standing |
| Resolve an impediment automatically, or hide a settled one | Changes who resolves, or hides one still open in the data |
| Keep raising from the `blocked:` mark | The mark is not that someone was told |
| Hold back pull requests and plans through tasks, or hold back a session | A pull request no task links could not be held; a session's work can be held directly |
| Attach only a session's linked task, or count it done when it finishes | A session often has no task yet; a session can end without shipping |
| Queue a plan entry on its own | A second session on the plan's work, outside its order |

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | One record for goals, impediments and plans in the Tasks pane, merging ADRs 0028, 0035, 0037, 0072 and 0075. | Plan `backlog-solution-refactor`. |
| 2026-12-03 | Goals merged into Work, with a Roadmap band and renamed stored values (was ADR 0075); Goals leads the view switch (was ADR 0035); the plan rail is always shown (was ADR 0072). | Work starts with a goal. |
| 2026-11-25 | The Tasks pane groups by plan, a plan is queued whole, a plan reaches My Day (was ADR 0072). | The plan-first design for `+plan-first-tasks`. |
| 2026-11-12 | Goals and impediments accepted as built; the sprint code is gone (was ADR 0035). | Plan `+goals-standup`. |
| 2026-10-29 | An impediment holds back tasks, pull requests and plans and reads as ready to resolve; the blocked-task policy retired (was ADR 0035). | The policy raised 29 impediments nobody resolved. |
| 2026-10-26 | A session attaches to a goal as its own item (was ADR 0037); a goal's due date is optional (was ADR 0035). | The owner names work by session. |
| 2026-10-17 | Goals and impediments replace sprints (was ADR 0035). | Sprints asked for more ceremony than the work has. |
| 2026-10-13 | Progress owns sprints, and Tasks knows none (was ADR 0028). | Sprints got a boundary of their own. |
