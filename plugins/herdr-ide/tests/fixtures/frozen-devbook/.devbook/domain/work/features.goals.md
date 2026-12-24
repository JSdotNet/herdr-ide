# Goals

```meta
type: features
related: [.devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

> The goal and impediment features of Work, described in business/ubiquitous
> language rather than implementation terms. The task's are on
> [features.task.md](features.task.md), the plan's on [features.plan.md](features.plan.md).

Every feature here is always on but [the weekly review](#the-weekly-review), behind the [Weekly review](context.md#weekly-review) flag.

## The Goals view

```meta
type: feature
related: [.devbook/domain/work/domain.goal.md#goal, .devbook/domain/work/domain.goal.md#goal-forecast, .devbook/domain/work/domain.impediment.md#stand-up-reading, .devbook/domain/work/requirements.goals.md#the-goals-view, .devbook/domain/sessions/features.md#in-progress-by-task, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md]
tests: [unit:dotnet:Backlog.UI.Components.UnitTests.GoalsBoardComponentsTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.GoalsHostTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.GoalAttachTests]
```

```mermaid
flowchart LR
    Header["Header: iteration switch, last → next window, New goal"]
    Goals["Goals: one row per goal"]
    NoGoal["No goal: work in progress no goal holds"]
    StandUp["Stand-up: Finished, Planned, Impediments"]
    Header --> Goals --> NoGoal
    Header --> StandUp
```

Answer "where are my goals, and what is in the way" in one desktop view, the first option of the header's view switch. It replaced the [In progress](../sessions/features.md#in-progress-by-task) view.

Each goal reads as one row with its [progress](domain.goal.md#goal-progress), due date and [forecast](domain.goal.md#goal-forecast), so a goal at risk shows before its due date passes. Opened, a goal lists the plans, tasks and pull requests it holds.

Below the goals, **No goal** gathers [the work in progress no goal holds](requirements.goals.md#requirement-work-in-progress-that-no-goal-holds-is-listed-under-no-goal), ready to [attach](#attaching-work-to-a-goal). Beside them sits the [stand-up](#the-stand-up), read over the same [iteration](#choosing-the-iteration). The view keeps up with every change, made in it or elsewhere.

## Setting a goal

```meta
type: feature
related: [.devbook/domain/work/domain.goal.md#goal, .devbook/domain/work/requirements.goals.md#setting-a-goal, .devbook/domain/work/features.goals.md#goals-for-agents]
```

Say what the work is for. **New goal** asks for a title, an optional one-line outcome
and an optional due date, its field labelled **Due date (optional)**. A goal without a
due date is due at the end of the iteration, as [Goal](domain.goal.md#goal) says.

A goal's row offers the same fields to edit, and **Delete goal…**, which asks first. Emptying the due date field and leaving it clears the date; typing a date sets it again. Goals are set on the desktop and by an [agent](#goals-for-agents); the phone leaves them to those.

## Attaching work to a goal

```meta
type: feature
related: [.devbook/domain/work/domain.goal.md#goal-attachment, .devbook/domain/work/domain.goal.md#goal-progress, .devbook/domain/work/domain.goal.md#goal-assignment, .devbook/domain/work/requirements.goals.md#attaching-work-to-a-goal, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

Say which work reaches a goal. Four kinds of [item](domain.goal.md#goal-attachment) attach:

- a **plan**, by its [plan tag](domain.plan.md#roadmap-tag), with every entry filed under it, later ones included;
- a **task**, with the pull requests it links;
- a **pull request** no task covers;
- a **session**, with its linked tasks and branch pull request, for work that has neither yet.

An open goal's search finds each by its name, number or id, leaving out [finished work](requirements.goals.md#requirement-a-finished-plan-and-a-done-task-are-not-offered). A No goal row attaches by **Attach…** or by [dragging it onto a goal](requirements.goals.md#requirement-a-no-goal-row-dropped-on-a-goal-is-attached-to-it). An item [another goal holds](requirements.goals.md#requirement-an-item-belongs-to-at-most-one-goal) moves only on the person's yes. [Goal Progress](domain.goal.md#goal-progress) says how the work counts.

### Goals for agents

```meta
type: sub-feature
related: [.devbook/domain/work/domain.goal.md#goal, .devbook/domain/work/domain.goal.md#goal-attachment, .devbook/domain/work/features.goals.md#setting-a-goal, .devbook/domain/work/requirements.goals.md#attaching-work-to-a-goal, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.Goals.Mcp.GoalToolsTests]
```

Let an agent keep the goals its work is for. An agent [reads the goals](requirements.goals.md#requirement-an-agent-keeps-the-goals-through-mcp) with their progress and forecast as the [Goals view](#the-goals-view) draws them, sets, changes and deletes one, and attaches or detaches a plan, task or pull request. A session attaches on the desktop alone.

## Choosing the iteration

```meta
type: feature
setting: [.devbook/domain/work/context.md#iteration-length, .devbook/domain/work/context.md#two-week-start]
related: [.devbook/domain/work/domain.md#iteration, .devbook/domain/work/requirements.goals.md#choosing-the-iteration]
```

Choose the window the goals and the stand-up are read in: **Day**, **Week**, **2 weeks** or **Month**. The switch sits in the Goals view's header and on the phone's stand-up, and the choice is the person's own [Iteration length](context.md#iteration-length) setting. The first time a person chooses 2 weeks, they give the day two-week iterations count from. The header names the last and the next window. [Iteration](domain.md#iteration) says which days each length covers.

## The stand-up

```meta
type: feature
related: [.devbook/domain/work/domain.md#stand-up, .devbook/domain/work/domain.md#planned, .devbook/domain/work/domain.md#pace, .devbook/domain/work/requirements.goals.md#the-stand-up]
```

Read what to say at a [stand-up](domain.md#stand-up) without gathering it by hand: the goals, what was finished in the last window, what is [planned](domain.md#planned) for the next, and the open impediments, over the [iteration](#choosing-the-iteration). On the desktop the goals are the Goals view's own, and the stand-up beside them holds the other three blocks.

The **points tag** on Planned compares the planned effort with the person's usual [pace](domain.md#pace), so an over-full iteration shows before it starts.

Each impediment's line says who it is with, how long it has waited and which goal it holds back, with its note under it, which the person edits in place. [What each block holds](requirements.goals.md#the-stand-up) is in the requirements.

### Copying the stand-up

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.goals.md#the-stand-up]
```

**Copy** puts the four blocks on the clipboard as plain text:

- Finished and Planned grouped by goal, No goal last;
- the points tag beside Planned;
- "n resolved" after Impediments.

Every line is a fixed template filled from the reading; none is written by a model. Copying is a desktop action. Formatted (HTML) copy is a later addition.

### Reading the stand-up as an agent

```meta
type: sub-feature
related: [.devbook/domain/work/domain.impediment.md#stand-up-reading, .devbook/domain/work/context.md#iteration-length, .devbook/domain/work/requirements.goals.md#the-stand-up, .devbook/domain/work/features.goals.md#impediments-for-agents]
```

Let an agent report the figures the person sees. An agent reads the same [stand-up reading](domain.impediment.md#stand-up-reading) the Goals view draws: the windows, each goal's standing and progress, Finished and Planned by goal, the [points tag](#the-stand-up) and each open impediment. It reads by the person's own [Iteration length](context.md#iteration-length) or one it names, and moves nothing.

## Tracking an impediment

```meta
type: feature
related: [.devbook/domain/work/domain.impediment.md#impediment, .devbook/domain/work/domain.impediment.md#impediment-state, .devbook/domain/work/requirements.goals.md#tracking-an-impediment, .devbook/design/color-scheme.md]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.Goals.ImpedimentMovesTests]
```

```mermaid
flowchart LR
    New --> Reported --> Escalated --> BH["Being handled"] --> Resolved
    Reported --> BH
    New -.-> Resolved
    Reported -.-> Resolved
    Escalated -.-> Resolved
```

Keep track of what holds work back until it is out of the way. A person raises an impediment, links the tasks, pull requests and plans it holds back, and moves it through these states, each in its own colour. In the stand-up its state is a picker offering only the [moves it may make](requirements.goals.md#requirement-an-impediment-moves-forward-along-its-states). The phone's impediment page shows its history as a stepper, its check-again date, its note and what it holds back.

While open, an impediment that holds back a goal's item makes that goal [At risk](domain.goal.md#goal-forecast), even once it reads ready to resolve.

### Raising an impediment

```meta
type: sub-feature
related: [.devbook/domain/work/domain.impediment.md#impediment, .devbook/domain/work/requirements.goals.md#tracking-an-impediment]
```

Track a blocker the moment it shows up. The desktop stand-up's **Raise impediment** asks for a title, an optional note and the first items it holds back, picked as [linking](#linking-what-an-impediment-holds-back) picks them. The impediment is listed at once, New. A person or an agent raises one; nothing raises one on the person's behalf.

### Linking what an impediment holds back

```meta
type: sub-feature
related: [.devbook/domain/work/domain.impediment.md#holds-back, .devbook/domain/work/features.goals.md#attaching-work-to-a-goal, .devbook/domain/work/requirements.goals.md#tracking-an-impediment]
```

Say what the impediment is in the way of. **Link…** on an open impediment searches tasks, pull requests and plans as the [attach search](#attaching-work-to-a-goal) does; a plan holds back its later entries too. Each linked item shows under the impediment with **Unlink** beside it. An item may be held back by several impediments and belong to a goal.

### Seeing an impediment ready to resolve

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#ready-to-resolve, .devbook/domain/work/domain.md#settled, .devbook/domain/work/requirements.goals.md#tracking-an-impediment]
```

Notice when a blocker is out of the way without checking each item by hand. Once every item an open impediment holds back is [settled](domain.md#settled), its row reads **Ready to resolve**, on the desktop and the phone. The mark is a cue, not a move: the person resolves the impediment, and the mark goes if an item comes back.

### Impediments for agents

```meta
type: sub-feature
related: [.devbook/domain/work/domain.impediment.md#holds-back, .devbook/domain/work/domain.md#ready-to-resolve, .devbook/domain/work/requirements.goals.md#tracking-an-impediment, .devbook/domain/work/features.goals.md#reading-the-stand-up-as-an-agent, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

Let an agent track a blocker it runs into. An agent raises an impediment, links and unlinks what it holds back, moves its state, and reads the open ones as [reading the stand-up](#reading-the-stand-up-as-an-agent) does, each held-back item marked [settled](domain.md#settled) or not. Resolving stays the person's move: an agent resolves one only on the person's yes.

### Raising an impediment from a blocked task

```meta
type: sub-feature
related: [.devbook/domain/work/domain.impediment.md#blocked-task-policy, .devbook/domain/work/features.task.md#marking-a-task-blocked, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

Retired. Marking a task blocked used to raise a New impediment nobody resolved, so the stand-up listed blockers whose tasks were long done. A task's [blocked mark](features.task.md#marking-a-task-blocked) now raises nothing; a person [raises an impediment](#raising-an-impediment). Those it raised stay, and each reads ready to resolve once its task is settled.

## Pull request status

```meta
type: feature
related: [.devbook/domain/work/requirements.goals.md#pull-request-status, .devbook/domain/repositories/features.md#pull-request-status, .devbook/domain/repositories/features.md#pull-request-readiness, .devbook/design/color-scheme.md, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.Goals.FileSystem.RepositoriesGoalPullRequestsTests]
```

See how each pull request on a goal stands without leaving the Goals view. Every pull request row carries its number and the checks and approvals marks of [Pull request status](../repositories/features.md#pull-request-status), "merged" in their place once merged, and "your review" when it waits on the person, on the desktop and the phone alike. On a goal's desktop row its title stands above that line.

A goal names a pull request by its repository and number and defines neither mark: Repositories answers with its status and title.

## The weekly review

```meta
type: feature
related: [.devbook/domain/work/requirements.goals.md#the-weekly-review, .devbook/domain/work/context.md#weekly-review, .devbook/domain/work/features.task.md#next-actions, .devbook/domain/work/features.plan.md#archiving-a-finished-plans-project-note, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.WeeklyReviewChecklistBuilderTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.WeeklyReviewSurfaceTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_weekly_review_takes_the_screen_over_the_view_and_a_second_press_returns_to_it]
```

```mermaid
flowchart LR
    Option["Weekly review option, after the Inbox"] --> Clear["Get clear"]
    Clear -->|Next| Current["Get current"]
    Current -->|Next| Creative["Get creative"]
    Clear & Current & Creative --> Line["Line: subject, check, action"]
    Line -->|shows| Away["Inbox, note, task, Goals, plan"]
    Line -->|writes, reads again| Same["Mark next action, Move to archive"]
```

Walk the GTD weekly review in the app over the three homes: the Inbox, the Brain and the backlog, with the checks the weekly review skill reports. **Weekly review** follows **Inbox** in the Home header and, like it, takes the whole screen until pressed again.

It walks **Get clear**, **Get current** and **Get creative**, one stage at a time. Each line names what it is about, what the check found and the actions that answer it in place: one that shows something leaves the review for it, one that writes stays and the line goes. A stage with nothing left reads done. [Which lines each stage holds](requirements.goals.md#the-weekly-review) is in the requirements.

## Goals on the phone

```meta
type: feature
related: [.devbook/domain/work/requirements.goals.md#goals-on-the-phone, .devbook/arc42/06-runtime-view.md#mobile-my-day-and-task-push]
```

**A phone's change**

```mermaid
stateDiagram-v2
    Waiting: Waiting, in the device outbox
    Left: Left the phone
    Dropped: Dropped
    [*] --> Waiting: person changes an impediment
    Waiting --> Left
    Left --> Applied: a desktop applies it
    Left --> Dropped: a desktop changed the field since
    Left --> Dropped: a newer copy arrives without it
```

Read the stand-up on the way to it. The phone's **Stand-up** tab shows the four blocks with the iteration switch. A goal opens on its own page with its forecast, progress and items; an impediment opens on its own, with its history, note and what it holds back.

The phone [changes only an impediment's state, check-again date and note](requirements.goals.md#requirement-the-phone-changes-only-an-impediments-state-check-again-date-and-note), as its task edits go; a change shows Waiting until it leaves the phone, and settles once a desktop applies it. Goals, links and copying stay on the desktop. Pull requests and sessions read as a desktop last read them, so the phone needs no GitHub.

## Syncing goals and impediments

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#multi-device-sync]
related: [.devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/domain/work/requirements.goals.md#syncing-goals-and-impediments, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md#12-stored-values-were-renamed-for-work]
```

Keep every goal and impediment the same on every paired device. Each [travels as one document](requirements.goals.md#requirement-goals-and-impediments-travel-as-one-document-each), beside the tasks the devices already sync ([Multi-device sync](features.task.md#multi-device-sync)), an impediment with every item it holds back.

A document is replaced whole, so [the newer change wins](requirements.goals.md#requirement-the-newer-change-wins-per-document) and [a deletion](requirements.goals.md#requirement-a-deletion-travels-like-a-change) travels like any other change. An impediment is resolved rather than deleted. A goal without a due date travels with no date.
