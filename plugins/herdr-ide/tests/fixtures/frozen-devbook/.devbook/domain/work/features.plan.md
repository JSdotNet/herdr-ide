# Plan

```meta
type: features
```

> The plan's features of Work, described in business/ubiquitous language rather
> than implementation terms. The task's are on [features.task.md](features.task.md),
> the goal's and impediment's on [features.goals.md](features.goals.md).

## Owning a stored plan

```meta
type: feature
related: [.devbook/domain/work/domain.plan.md#plan]
```

Keep a plan that exists in its own right, so intent survives a restart and can be
written down before the work is refined. The plan lives with the person's own
storage location: point the workspace at a different folder and the plan moves
with it. A plan kept apart from the rest of their data is one they lose.

### Planning work that has no task yet

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#roadmap-item, .devbook/domain/work/requirements.plan.md#planning-work-that-has-no-task-yet, .devbook/domain/work/domain.plan.invariants.md#invariant-gathered-tasks-outrank-a-completion-by-hand]
```

Add an item to the plan with a title and dates alone, because most planning
happens before refinement. Work nobody refines, such as a launch post or a call,
is [completed by hand](requirements.plan.md#planning-work-that-has-no-task-yet)
and reads as finished where it was planned. Once a task carries the item, the
task's progress is what the roadmap reads.

### Linking an item to the task that executes it

```meta
type: sub-feature
related: [.devbook/domain/work/domain.task.md#task]
```

Name the [Task](domain.task.md#task) that carries out a planned item, so the
plan shows real progress instead of a guess, while the work's status and priority
stay on the task. The link is optional in both directions and
[only an id](domain.plan.invariants.md#invariant-a-task-link-is-only-an-id).

### Milestones

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#milestone]
```

Mark the fixed points a plan is read against: a release, a freeze, a review, or a
commitment made to someone else.
[A milestone is a day](domain.plan.invariants.md#invariant-a-milestone-is-a-day),
and work can wait on it as on an item. Milestones share one band at the top,
because a release is a fact about the plan, not one project.

### A date the whole plan is read against

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#milestone]
```

Mark a date, such as a release or a freeze, as one everything is measured
against, so it is drawn through the whole plan and what lands before it reads at
a glance. The choice is a planning judgement kept on the milestone, because a
plan where every date claimed it would be a plan of lines.

## Syncing the plan between devices

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan, .devbook/domain/work/features.task.md#multi-device-sync]
related: [.devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md, .devbook/domain/work/domain.plan.md#plan, .devbook/domain/work/domain.md#device, .devbook/domain/work/context.md#story-points-a-week, .devbook/domain/work/requirements.plan.md#syncing-the-plan-between-devices]
```

Keep one plan on every device the person has paired, beside the tasks they
already sync ([Multi-device sync](features.task.md#multi-device-sync)): its
items, milestones, dependencies, lanes, dates and band colours. Without sync, the
plan is that device's own.

The plan travels whole, and
[the newer save wins](requirements.plan.md#requirement-the-newer-saved-plan-replaces-the-older-whole),
as with a task edited in two places: a merge item by item could form a dependency
loop that neither plan held. A newly paired device shows the plan the other holds
rather than wiping it, and how the plan is looked at stays with each device.

### Carrying the pace with the person

```meta
type: sub-feature
related: [.devbook/domain/work/context.md#story-points-a-week, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/work/context.md#working-week, .devbook/domain/work/requirements.plan.md#carrying-the-pace-with-the-person]
```

Carry the [pace](context.md#story-points-a-week) and the working week, with its
[day overrides](domain.md#day-override), to every paired device, so a bar sized
by its effort is drawn the same length everywhere. They travel apart from the
plan, so editing both on different devices loses neither. See
[the requirements](requirements.plan.md#carrying-the-pace-with-the-person).

## Tagging planned work

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.plan.md#roadmap-tag, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/sessions/context.md#session-requests]
```

Give every planned item a short [tag](domain.plan.md#roadmap-tag) other work can be
filed against, so a Task or a devbook chapter can say "this belongs to that plan
item" without the plan naming it first. The tag starts from the title and is then
the item's own: [renaming keeps it](domain.plan.invariants.md#invariant-renaming-keeps-the-tag)
and [two items may share one](domain.plan.invariants.md#invariant-two-items-may-share-a-tag),
so it is safe to write elsewhere and items group under a shared tag. A task wears
it with the [plan sigil](domain.md#plan-sigil), and an imported plan's tag is its
slug. A saved item's dialog copies the tag and, while session requests are on,
offers the plan's [queue icon](../sessions/features.md#start-a-session-from-an-entry).

## Gathering work under an item and totalling its effort

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#tagging-planned-work]
related: [.devbook/domain/work/domain.md#roadmap-item-gathering, .devbook/domain/work/features.task.md#effort-registration, .devbook/domain/brain/features.md#topic-and-tag-grouping, .devbook/domain/work/domain.invariants.md#roadmap-item-gathering, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
```

**Gathering an item's work and totalling its effort**

```mermaid
flowchart TD
    Item["Roadmap Item<br/>(tag, task_id, knowledge_refs)"]
    Item --> Named["By name:<br/>the named task + listed knowledge_refs"]
    Item --> Tagged["By tag:<br/>tasks filed under the tag + chapters and Brain notes whose roadmap list names it"]
    Tasks["Tasks<br/>(supplier)"] -.-> Tagged
    Tasks -.-> Named
    Devbook["Devbook<br/>(supplier)"] -.-> Tagged
    Devbook -.-> Named
    Brain["Brain<br/>(supplier, owner only)"] -.-> Tagged
    Brain -.-> Named
    Named --> Dedup["Merge: reached both ways is counted once,<br/>and recorded as reached both ways"]
    Tagged --> Dedup
    Dedup --> Total["Total registered effort:<br/>sum of registered story points only"]
    Dedup --> Unestimated["Count of gathered things that registered no estimate"]
    Total --> Report["Reported together, side by side"]
    Unestimated --> Report
```

An item [gathers its work](domain.md#roadmap-item-gathering) by what it **names**
and by what carries its **tag**, across tasks, devbook chapters and, for the
Brain's owner, Brain notes, so nobody keeps its size by hand. Something reached
both ways is shown once and marked, so a person about to remove a link sees
whether the tag would still hold the work. The item reports how many gathered
things carry no estimate beside its [total registered effort](domain.md#effort),
so a small total does not hide a pile of unsized work. Brain notes show as their own
group of chips; one this device has no access to is listed by its address and says why.

## Priority planning

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.plan.md#planning-priority]
```

Decide what matters most across projects at once, and record it in the plan
rather than in each project. The plan's priority is its own judgement:
[a task's priority does not overwrite it](domain.plan.invariants.md#invariant-the-task-priority-never-overwrites-the-plan)
and [setting it leaves the task as it was](domain.plan.invariants.md#invariant-planning-priority-never-touches-the-task),
so reprioritising a quarter does not mean editing a dozen issues.

## Dependency planning

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.plan.md#dependency, .devbook/domain/work/domain.md#plan-sequencing]
```

**Dependency validation flow**

```mermaid
flowchart TD
    Add["Add dependency: node waits on target"] --> Exists{"Target exists<br/>in this plan?"}
    Exists -- no --> RejectMissing["Rejected: unknown node"]
    Exists -- yes --> Self{"Target is the<br/>node itself?"}
    Self -- yes --> RejectSelf["Rejected: cannot wait on itself"]
    Self -- no --> Cycle{"Would it close<br/>a cycle?"}
    Cycle -- yes --> RejectCycle["Rejected: plan left untouched"]
    Cycle -- no --> Accept["Accepted and stored"]
    Accept --> Contradiction{"Does the successor open<br/>before the predecessor closes?"}
    Contradiction -- yes --> Report["Reported as a contradiction<br/>drawn as a doubling-back arrow"]
    Contradiction -- no --> Clean["Drawn as a plain arrow"]
```

Record what has to land before what, between any two things in the plan: item to
item, item to milestone, milestone to item. The order is stated once, and
everything read off the plan respects it.

- The three rejections store nothing: an
  [unknown node](domain.plan.invariants.md#invariant-a-dependency-names-a-node-in-the-plan),
  [a node waiting for itself](domain.plan.invariants.md#invariant-nothing-waits-for-itself)
  and [a cycle](domain.plan.invariants.md#invariant-a-cycle-is-refused).
- The contradiction check
  [only reports](domain.invariants.md#invariant-a-contradiction-is-reported-never-corrected):
  dates that do not fit are a normal, temporary state, shown by the arrow that
  doubles back through the gutter.
- Cycle detection walks the whole graph reachable from the target, so the root
  checks it before accepting the edge.

### Refusing a circular plan

```meta
type: sub-feature
```

[A dependency that would close a cycle is not stored](domain.plan.invariants.md#invariant-a-cycle-is-refused)
and the reason is reported, because no order could execute a circular plan.

### Surfacing contradictions instead of fixing them

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#plan-sequencing]
```

Show every [Contradiction](domain.md#contradiction) in the plan rather than
correcting it, because quietly moving dependent work would hide that a date does
not fit. Only a window the importer still sizes by effort follows what it waits
on, while nothing there has started
([Placing a plan in time](#placing-a-plan-in-time)): the importer's own rule, not
a person's date overruled.

## Repository-scoped planning

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.plan.md#repository-scope, .devbook/domain/repositories/features.md#repository-registration]
```

Relate planned work to the repositories it happens in, by the repository identity
the rest of the product uses. One plan can span a portfolio and be read one
project at a time.

### Reading the plan by repository

```meta
type: sub-feature
related: [.devbook/domain/work/features.plan.md#placing-a-plan-in-time, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/domain/work/domain.plan.invariants.md#invariant-an-unresolved-scope-alias-is-kept, .devbook/domain/work/requirements.plan.md#reading-and-rescheduling-on-a-timeline]
```

**Reading the plan by repository**

```mermaid
flowchart LR
    Plan["Roadmap Plan"] --> Items["Items and milestones"]
    Items --> Scope["Repository Scope aliases"]
    Scope --> Resolve["Repository Scope Resolution"]
    Registry["Repository Registry<br/>(supplier)"] -.-> Resolve
    Resolve --> Known["Band per configured repository"]
    Resolve --> Unresolved["No-repository band:<br/>no alias, or alias no longer configured"]
    Known --> Lanes["Planning lanes inside each band"]
    Unresolved --> Lanes
    Lanes --> Draw["Spans, milestones and dependency arrows placed by date"]
```

Group the plan into one [band](domain.md#band) per repository, with the person's
own lanes inside. Work in several repositories draws its [part](domain.md#part)
in each, and [each part says which it is](requirements.plan.md#requirement-each-part-says-which-part-it-is).
Work under no configured repository sits in a last band, where the next project
is planned before it has a repository.

### Surviving a repository that is no longer configured

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#repository-scope-resolution, .devbook/domain/repositories/requirements.md#archiving-a-repository]
```

The alias an item named is kept as written and reads as unresolved; nothing the
person typed is deleted because a registry changed. An
[archived repository](../repositories/domain.md#archived-repository) is
not this case, because the registry still holds it.

## Reading and rescheduling on a timeline

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#dependency-planning, .devbook/domain/work/features.plan.md#repository-scoped-planning]
related: [.devbook/design/interaction-guidelines.md, .devbook/design/interaction-guidelines.md#shell-header, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/domain/work/requirements.plan.md#reading-and-rescheduling-on-a-timeline, .devbook/domain/work/domain.plan.invariants.md#invariant-a-reschedule-leaves-the-dependencies-alone, .devbook/domain/work/domain.md#roadmapitemscheduled]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_roadmap_view_replaces_the_task_list_inside_the_workspace, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_devbook_and_the_inbox_each_take_the_screen_over_the_roadmap, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.Escape_heard_at_the_document_leaves_the_roadmap_open, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.A_roadmap_surface_from_before_the_view_switch_reopens_as_the_roadmap_view]
```

**Rescheduling flow**

```mermaid
sequenceDiagram
    participant Reader
    participant View as Timeline view
    participant Plan as Roadmap Plan
    participant Store as Plan storage
    participant Monitor as Insights

    Reader->>View: drag a span, or move it with the keyboard
    View->>View: snap to the week, preview at the target placement
    Reader->>View: drop
    View->>Plan: propose PlannedWindow (and lane, if it moved)
    Plan->>Plan: validate the window (end >= start, both inclusive)
    alt window is valid
        Plan->>Store: persist the whole plan atomically
        Plan-->>Monitor: RoadmapItemScheduled (with the previous window)
        Plan-->>View: accepted plan
        View->>Reader: redraw from the accepted plan
    else window is not valid
        Plan-->>View: rejected, with the reason
        View->>Reader: put it back, and say why
    end
```

See the whole plan against time, with its bands, lanes, spans, milestones and
arrows, and change when something happens by moving it. A move is a proposal the
plan accepts or turns down with a reason, and
[a drop that moves nothing proposes nothing](requirements.plan.md#requirement-a-drop-that-moves-nothing-proposes-nothing).
Dependent work stays put, so any [contradiction](domain.md#contradiction) is the
reader's cue.

The roadmap is a view in the header's view switch, after Tasks and Board. A long
plan is read along its arrows: pointing at a bar
[traces its whole chain](requirements.plan.md#requirement-pointing-at-something-traces-its-whole-chain),
and pinning the trace follows a chain that runs off screen.

### Rescheduling without a mouse

```meta
type: sub-feature
```

Every move and resize can be made from the keyboard, and each step is announced. A plan that could only be dragged could be read by some people and edited by none.

### Reading the near term closely

```meta
type: sub-feature
related: [.devbook/domain/work/features.plan.md#looking-back-at-finished-plans, .devbook/domain/work/features.plan.md#forecasting-work-in-flight, .devbook/domain/work/requirements.plan.md#reading-the-near-term-closely, .devbook/domain/work/domain.md#actual-hours, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

Read the weeks around today closely and the far future at a glance: the axis is
ruled in days near today, then weeks, months and quarters. Day and week
[heads](domain.md#column-head) show the person's
[working week](domain.md#working-week), hatching the dates not worked, with the
hours planned or, once begun, [worked](domain.md#actual-hours). See
[the requirements](requirements.plan.md#reading-the-near-term-closely).

### Blocking and unblocking a day

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#day-override, .devbook/domain/work/requirements.plan.md#blocking-and-unblocking-a-day, .devbook/domain/work/context.md#working-week, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

Take a single day off, or work an extra one, by pressing its
[column head](domain.md#column-head), because a weekly pattern alone does not
say that next Friday is a holiday. Pressing again returns the day to the pattern. Past
dates change too, since measured paces count the hours that were really there.

### Setting days off in a list

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#day-override, .devbook/domain/work/features.plan.md#blocking-and-unblocking-a-day, .devbook/domain/work/requirements.plan.md#setting-days-off-in-a-list, .devbook/domain/work/context.md#working-week, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

See every day off and extra worked day in one list, and set a two-week holiday in
one go, from the roadmap's **Days off** dialog. It also blocks a date inside a
week column, which has no day head to press. It writes the same
[day overrides](domain.md#day-override) a head press does. See
[the requirements](requirements.plan.md#setting-days-off-in-a-list).

### Looking back at finished plans

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#planned-window, .devbook/domain/work/domain.md#started, .devbook/domain/work/domain.md#completed, .devbook/domain/work/features.plan.md#reading-the-near-term-closely, .devbook/domain/work/features.plan.md#forecasting-work-in-flight, .devbook/domain/work/requirements.plan.md#looking-back-at-finished-plans]
```

Scroll back to see what was finished and how long it really took: a finished plan
is [drawn where its work ran](requirements.plan.md#requirement-a-finished-plan-is-drawn-where-its-work-ran).
The Completed switch takes finished plans off the chart when only what is left
matters. It is the roadmap's one narrowing, because the bands already sort by
repository and a plan is small enough to read whole.

### Archiving a finished plan's project note

```meta
type: sub-feature
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/domain.md#cross-linking, .devbook/domain/work/features.plan.md#looking-back-at-finished-plans, .devbook/design/interaction-guidelines.md#feedback-and-toasts, .devbook/domain/work/requirements.plan.md#archiving-a-finished-plans-project-note]
```

Move a finished plan's project note out of the Brain's projects area and into its
archive in one press, so the projects area holds only live work. A plan that
finishes while the app is open offers the move once, and the weekly review lists
every finished plan's note still waiting. See
[the requirements](requirements.plan.md#archiving-a-finished-plans-project-note).

### Forecasting work in flight

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#planned-window, .devbook/domain/work/domain.md#effort, .devbook/domain/work/domain.md#working-week, .devbook/domain/work/features.plan.md#looking-back-at-finished-plans, .devbook/domain/work/features.plan.md#reading-the-near-term-closely, .devbook/domain/work/features.plan.md#placing-a-plan-in-time, .devbook/domain/work/requirements.plan.md#forecasting-work-in-flight, .devbook/domain/work/domain.md#started, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

```mermaid
flowchart TD
    Done{"Are all the part's<br/>tasks done?"} -- yes --> Ran["Drawn where its work ran"]
    Done -- no --> Begun{"Has its work begun?"}
    Begun -- yes --> FromWork["Starts on the earliest start<br/>of its begun tasks"]
    Begun -- no --> AfterWaits["Starts after the parts it waits on"]
    FromWork --> Spend["Ends when its open points are spent<br/>at its repository's pace"]
    AfterWaits --> Spend
    Spend --> Pinned{"Is it the latest-ending part<br/>of a plan with a pinned end?"}
    Pinned -- yes --> OnPin["Ends on the pin"]
    Pinned -- no --> Forecast["Keeps its forecast end"]
```

See where a plan in flight, part done and part open, will really land rather than
where it was hoped to. It is forecast one [part](domain.md#part) at a time, from
when its work began and the points still open at its repository's pace. A
person's pinned end outranks the forecast on the latest part. See
[the requirements](requirements.plan.md#forecasting-work-in-flight).

### Telling one project from another at a glance

```meta
type: sub-feature
related: [.devbook/design/color-scheme.md#band-identity-tokens, .devbook/domain/repositories/features.md#repository-identity-colour]
```

Draw each repository's band in its own colour, so a portfolio reads one project at
a time without tracing rows back to a label. The colour says which repository and
nothing more, beside a label read aloud, and comes from the
[registry](../repositories/features.md#repository-identity-colour), so the plan
keeps none of its own.

### The Goals band

```meta
type: sub-feature
depends-on: [.devbook/domain/work/features.goals.md#the-goals-view]
related: [.devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md#11-the-roadmap-draws-a-goals-band, .devbook/domain/work/domain.goal.md#goal-forecast, .devbook/domain/work/domain.impediment.md#impediment, .devbook/domain/work/requirements.plan.md#requirement-the-roadmap-draws-a-goals-band-below-its-dates, .devbook/domain/work/requirements.plan.md#requirement-a-goals-landing-date-is-a-marker-on-its-row-and-no-goal-draws-no-band, .devbook/domain/work/requirements.plan.md#requirement-a-goal-marks-the-plans-it-holds-and-picks-them-out, .devbook/domain/work/requirements.plan.md#requirement-a-plan-an-open-impediment-holds-back-carries-its-warning]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Roadmap.RoadmapBandGoalsTests.The_band_sits_below_the_dates_band_with_one_row_per_goal_in_goal_order, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Roadmap.RoadmapBandGoalsTests.No_goal_draws_no_band_and_marks_no_bar]
```

See where each goal stands against the plan: a read-only Goals
[band](domain.md#band), one row per goal, drawn from the same
[forecast](domain.goal.md#goal-forecast) the Goals view reads. Each goal's span
runs to its due day and picks out the plans it holds, and a plan an
[impediment](domain.impediment.md#impediment) holds back carries its warning.

## Editing the plan in place

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.plan.md#plan, .devbook/domain/work/features.plan.md#dependency-planning]
```

Add planned work, change it, and take it off the plan, from the place the plan is
read. Dates move, priorities change, and what something waits for turns up late.

An edit submits the whole item (title, window, priority, repositories, lane,
notes), because a partial edit has no way to tell "leave this alone" from "clear this".
The item's identity survives every edit, so anything waiting on it still is.

Naming a repository is optional: an item saved with none lands in the band for
work under no repository.

### Editing what something waits for

```meta
type: sub-feature
related: [.devbook/domain/work/features.plan.md#refusing-a-circular-plan]
```

Add and remove dependencies while looking at the item that has them. A dependency
is answered on the spot, not when the rest of the edit is saved, because it can be
turned down for a reason no field explains: it would make the plan circular.

### Refusing an edit rather than half-applying it

```meta
type: sub-feature
```

An edit that does not hold up, such as one with no title or with dates that do not
make a window, changes nothing. It says why without closing the editor, so a
turned-down edit does not look like a save.

## Publishing planned intent for observation

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#owning-a-stored-plan]
related: [.devbook/domain/work/domain.md#roadmapitemscheduled, .devbook/domain/insights/features.md#personal-productivity-dashboard]
```

Announce when planned work is scheduled or moved, so
[Insights](../insights/features.md#personal-productivity-dashboard) can
compare intent against delivery. Roadmap publishes and does not subscribe: nothing
observed downstream reaches back in and edits the plan.

## Laying out imported plans

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#tagging-planned-work, .devbook/domain/work/features.plan.md#gathering-work-under-an-item-and-totalling-its-effort, .devbook/domain/work/features.plan.md#dependency-planning]
related: [.devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/work/features.task.md#import, .devbook/domain/work/features.task.md#re-importing-an-updated-plan, .devbook/domain/work/features.plan.md#sequencing-work-into-tracks, .devbook/domain/work/features.plan.md#reading-and-rescheduling-on-a-timeline, .devbook/domain/work/domain.md#roadmap-item-gathering]
```

Put an [imported](features.task.md#import) plan on the roadmap without typing it
in again. It becomes **one planned item** tagged with the plan's slug, which
[gathers](domain.md#roadmap-item-gathering) the tasks the import created by their
tag, so nothing is linked or copied. Its steps are read inside that item, and its
progress is the tasks', read every time.

A plan arrives either as a **roadmap document** describing its items, or with
**its tasks first**, laid out later from
[the shelf](#laying-out-a-plan-whose-tasks-arrived-first). Either way, the person
pressing Import is the one changing the plan, and the item is theirs to move.

### Placing a plan in time

```meta
type: sub-feature
setting: [.devbook/domain/work/context.md#story-points-a-week]
related: [.devbook/domain/work/domain.plan.md#roadmap-item, .devbook/domain/work/domain.md#roadmap-item-gathering, .devbook/domain/work/domain.plan.md#dependency, .devbook/domain/work/features.plan.md#reading-the-plan-by-repository, .devbook/domain/work/features.plan.md#forecasting-work-in-flight, .devbook/domain/work/domain.plan.md#planned-window, .devbook/domain/work/domain.md#plan-sequencing, .devbook/domain/work/features.plan.md#surfacing-contradictions-instead-of-fixing-them, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md#6-the-importer-places-the-window-the-pace-is-the-persons, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md#7-placed_by_import-says-which-rule-placed-a-window, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/work/domain.md#working-week, .devbook/domain/work/domain.md#part, .devbook/domain/work/domain.plan.invariants.md#invariant-a-hand-move-hands-the-window-to-the-person, .devbook/domain/work/domain.plan.invariants.md#invariant-the-importer-never-moves-a-window-a-person-placed, .devbook/domain/work/requirements.plan.md#placing-a-plan-in-time]
```

```mermaid
flowchart TD
    Start["Start: the day after the last thing it waits on finishes,<br/>or today when it waits on nothing"] --> Due{"Does the plan<br/>say it is due?"}
    Due -- yes --> End["Ends on that day"]
    Due -- no --> Sized{"Is anything gathered<br/>and sized?"}
    Sized -- yes --> Length["Length from its effort"]
    Sized -- no --> Week["Takes one working week"]
```

```mermaid
gantt
    dateFormat YYYY-MM-DD
    excludes weekends
    section app at 8 a week
    8 points               :a1, 2026-10-12, 5d
    section site at 4 a week
    8 points, after app    :s1, after a1, 10d
    section The plan
    Ends on the latest part end :w1, 2026-10-12, 15d
```

Give an imported plan a window nobody had to guess: it ends on its due date, or
lasts its registered effort at the person's [pace](context.md#story-points-a-week)
over their working week. A plan in several repositories is laid out one
[part](domain.md#part) per repository, and keeps up with its work until someone
moves it by hand. See [the requirements](requirements.plan.md#placing-a-plan-in-time).

### Reading a plan's steps inside its item

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#roadmap-item-gathering, .devbook/domain/work/features.task.md#task-dependencies, .devbook/domain/work/features.task.md#effort-registration, .devbook/domain/work/features.plan.md#sizing-a-track-by-the-effort-it-gathers, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md#8-an-item-draws-its-tasks-progress-and-stores-none, .devbook/domain/work/requirements.plan.md#reading-a-plans-steps-inside-its-item]
```

Open a planned item and see the steps it gathers laid end to end inside its bar,
each as wide as its share of the effort, and its fill showing the effort done.
The widths are proportions of the window, not dates, which settles
[the tracks idea](#sizing-a-track-by-the-effort-it-gathers)'s first question. See
[the requirements](requirements.plan.md#reading-a-plans-steps-inside-its-item).

### Laying out a plan whose tasks arrived first

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#filing-a-task-against-a-roadmap-tag, .devbook/domain/work/features.plan.md#planning-work-that-has-no-task-yet, .devbook/domain/calendar/features.md#calendar-view, .devbook/domain/work/requirements.plan.md#laying-out-a-plan-whose-tasks-arrived-first]
```

Find the plans imported as tasks but not yet placed, on a **shelf** beside the
timeline, and lay one out with **Plan it**: the item gathers the tasks already
there and is placed from their effort. The
[Calendar](../calendar/features.md#calendar-view) offers the same shelf, where a
plan is dropped on a day. See
[the requirements](requirements.plan.md#laying-out-a-plan-whose-tasks-arrived-first).

## Sequencing work into tracks

```meta
type: feature
depends-on: [.devbook/domain/work/features.plan.md#tagging-planned-work, .devbook/domain/work/features.plan.md#gathering-work-under-an-item-and-totalling-its-effort]
related: [.devbook/domain/work/features.plan.md#dependency-planning, .devbook/domain/work/features.plan.md#reading-and-rescheduling-on-a-timeline, .devbook/domain/work/domain.plan.md#planning-lane, .devbook/domain/work/features.task.md#effort-registration, .devbook/domain/brain/features.md#topic-and-tag-grouping, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/work/domain.plan.md#repository-scope]
```

**An idea to be argued with, not an agreed model.** Plan a repository's work as
**tracks**: areas of one repository, each holding a chain of work done in order.
The plan then answers what can be picked up now, and what would collide if two
workers picked up at once, so work runs in parallel without conflicting changes.
A track builds on the [Dependency](domain.plan.md#dependency) chain, gathers work
as an item does, and sits inside a repository band. Settled: dates stay, and
effort sizes the steps [inside a window](#reading-a-plans-steps-inside-its-item).
Open: what an area is, and whether a hand-drawn track is a
[lane](domain.plan.md#planning-lane) or an item.

### Sizing a track by the effort it gathers

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#roadmap-item-gathering, .devbook/domain/work/features.task.md#effort-registration]
```

Read how big a track is from the **total registered effort** it gathers, as
[an item does](#gathering-work-under-an-item-and-totalling-its-effort), rather
than from a span of days: "twice the one beside it" is a judgement a person can
make, "ends on the 14th" mostly is not. Unsized work is counted beside the total.

### Picking work that cannot collide

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#plan-sequencing]
```

Ask the plan what is safe to start now: the head of every track whose predecessor
has landed, holding back tracks that share an area. Whether that is a guarantee
or only advice is unresolved, and depends on
[what an area is](domain.plan.md#planning-lane).
