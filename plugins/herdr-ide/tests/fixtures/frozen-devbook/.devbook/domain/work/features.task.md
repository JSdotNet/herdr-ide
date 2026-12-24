# Task

```meta
type: features
```

> The task's features of Work, described in business/ubiquitous language rather
> than implementation terms. The plan's are on [features.plan.md](features.plan.md),
> the goal's and impediment's on [features.goals.md](features.goals.md).

## Task creation

```meta
type: feature
related: [.devbook/domain/inbox/features.md#routing]
```

Create tasks manually or from triaged inbox items. New tasks start as drafts.
A new task captures:

- its title and body;
- its type (prompt, task, idea, test);
- its tags;
- its project/repo link.

## Refinement and prioritization

```meta
type: feature
related: [.devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
depends-on: [.devbook/domain/work/features.task.md#task-creation]
```

Edit and enrich tasks over time: set priority and status, add context links,
and flag oversized items with suggested splits. On the desktop a person edits the
task's Markdown content directly. They can also adjust these from the reading layout:

- type;
- priority;
- repository;
- status;
- metadata tags.

The task's repository picker lists **Brain** first, set off from the
repositories. Picking it clears the task's repository: Brain is the name the app
gives to filing a task against no repository.

Expanded tasks open into an inline Markdown editor for the full task body.
Compact tasks can stay on one line when they only need metadata-level
refinement.

![Desktop task with inline Markdown editing](assets/task-inline-markdown-editing.png)

### Filing a task against a roadmap tag

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#roadmap-tag, .devbook/domain/work/features.task.md#search-filter-and-organize]
```

Pick a task's tags from a picker that offers every
[Roadmap Tag](domain.plan.md#roadmap-tag), used or not, beside the tags already in
use, each wearing its plan sigil. A person files a task against planned work in the
plan's own vocabulary rather than retyping it, so the roadmap gathers the task back,
even after the item is renamed. Tags stay free-form.

### Sub-items and steps

```meta
type: sub-feature
related: [.devbook/domain/work/scenarios.task.md#fill-a-plan-and-tick-its-work-off, .devbook/domain/work/requirements.task.md#sub-items-and-steps]
```

Break a task into ordered [steps](domain.task.md#sub-item), each pending or done,
and see the parent's progress, as 3/5 done. On the desktop
[steps are written in the task's body](requirements.task.md#requirement-a-step-is-written-in-the-tasks-body);
on the phone a person ticks them from the task's page while it is in today's My Day.
Steps can project to GitHub issue task lists.

### Attached material

```meta
type: sub-feature
related: [.devbook/domain/work/domain.task.md#attachment, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
```

Point a task at the folder or archive that holds its material, such as a review
pack, and take the pointer off when it is no longer needed. The task keeps where the
material is, not a copy. An [Attachment](domain.task.md#attachment) belongs to the
machine that set it, so elsewhere it may name a place that is not there.

### Acceptance from scenario parts

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#acceptance-from-scenario-parts, .devbook/domain/devbook/features.md#rendered-devbook-documents, .devbook/domain/sessions/features.md#scenario-evidence-from-a-verify-stage, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
tests: [unit:dotnet:Backlog.UI.Components.UnitTests.ScenarioPartChecklistTests, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.TaskDevbookReferenceTests.A_brain_note_is_kept_as_its_address, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.ImportPlanDevbookReferenceTests.A_devbook_token_naming_a_brain_note_lands_on_the_task, unit:dotnet:Backlog.Modules.Brain.UnitTests.Storage.BrainDevbookReferenceResolverTests, unit:dotnet:Backlog.Modules.Devbook.UnitTests.DevbookReferenceResolverTests.A_brain_address_is_never_looked_up_in_the_repository_devbook, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.Mcp.DevbookReferenceToolsTests.A_brain_note_is_listed_with_the_brain_scope_and_its_note_path, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.EntryDevbookReferencesTests.A_brain_note_is_a_brain_chip_that_says_when_it_is_not_in_this_brain_and_can_be_removed, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.EntryDevbookReferencesTests.Scenario_parts_are_an_acceptance_checklist_with_how_many_pass, integration:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.EntryDevbookReferencesTests.A_run_stopped_on_step_2, unit:dotnet:Backlog.Modules.Devbook.UnitTests.DevbookReferenceResolverTests.A_failed_part_carries_the_step_its_run_stopped_on, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.Mcp.DevbookReferenceToolsTests.Listing_answers_every_part_state_and_the_failed_step, e2e:dotnet:Backlog.EndToEndTests.ScenarioEvidenceTests.A_task_referencing_the_parts_shows_the_acceptance_checklist]
```

Point a task at the journey parts that prove it, and read them on the open task as
an [acceptance checklist](requirements.task.md#acceptance-from-scenario-parts): each
part's last run and how many pass. Every part passing reads as proved, a signal
only. A reference may also name a [Brain note](../brain/features.md#mcp-brain-scope)
for a session to read.

## Bulk editing

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#refinement-and-prioritization]
related: [.devbook/domain/work/requirements.task.md#bulk-editing, .devbook/domain/work/features.task.md#search-filter-and-organize, .devbook/domain/work/features.task.md#my-day, .devbook/domain/work/features.task.md#recurring-tasks, .devbook/domain/work/features.task.md#multi-repo-targeting]
```

Select several tasks in the current view, with a running count, and change them in
one act: set the repository, status, type or priority, add or withdraw tags, set or
clear My Day, a reminder or a due date, or delete the whole selection. A person
tidies a batch without opening each task. Only the field being set changes, and the
outcome counts the tasks changed and names any that could not be saved, as
[its requirements](requirements.task.md#bulk-editing) set. Marking a batch done
spawns each recurring task's next occurrence, as one tick would. A task that leaves
the view leaves the selection.

## Effort registration

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#refinement-and-prioritization]
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/features.plan.md#gathering-work-under-an-item-and-totalling-its-effort]
```

Record a task's [Effort](domain.md#effort). The size of the work is then a fact
about the task rather than a guess made each time someone reads the plan it sits
under. A task with none is not estimated, which is a normal state. A re-estimate happens when the *understanding of
the size* changes, not when time passes.

An AI assistant may derive the estimate from the task's content, and a person
sets or corrects it by hand whenever they choose. The deriving is not built yet. This feature
makes the value **registrable and visible**, so a roadmap item that gathers this task
[adds up](features.plan.md#gathering-work-under-an-item-and-totalling-its-effort) the points
registered here. An unestimated task is counted as unestimated there, not as zero.

## Open-work report

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#effort-registration]
related: [.devbook/domain/work/requirements.task.md#open-work-report, .devbook/domain/work/features.plan.md#gathering-work-under-an-item-and-totalling-its-effort, .devbook/domain/work/features.task.md#task-dependencies]
```

See how much work is open, not only how it splits. One line at the end of the filter
bar gives the open tasks, the points they carry and how many carry none, by the
[effort total's rule](features.plan.md#gathering-work-under-an-item-and-totalling-its-effort).
It [counts what the repository scope leaves in view](requirements.task.md#requirement-the-open-work-total-ignores-the-lists-filters).
The line opens a report of that same work: the headline numbers and what was ticked
off in the last seven days, each plan's open work, the split by status, priority,
type and repository, and the tasks overdue or due this week. Waiting work is
totalled, since each row names [what it waits on](#task-dependencies).

## Scheduling and recurrence

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#refinement-and-prioritization]
related: [.devbook/domain/work/domain.task.md#task, .devbook/design/content-editing.md#scheduling-and-dependency-tokens]
```

Say when a task is due, when to be reminded of it, and whether it comes back.
These are three separate facts: a deadline, an alarm, and a shape. A backlog that
could only say "Friday" could not tell the task due that day from the one that
should interrupt you that morning.

All three are optional and none changes the task lifecycle. A task past its due date
is overdue by comparison rather than by a recorded status, so nothing has to sweep
the backlog. Each is a named token on the task's metadata line, beside the ones for
type, priority, status, area and tags.

### Due dates

```meta
type: sub-feature
```

Commit a task to a calendar day, its [Due Date](domain.md#due-date). The channel showing it decides how the
date reads, such as "Today", "Friday, 21 August" or a localized format.

### Reminders

```meta
type: sub-feature
```

Ask to be reminded of a task at a chosen local date and time, its
[Reminder](domain.md#reminder). One whose time has passed reads as overdue until
it is cleared or the task is completed, so a reminder that came due while the app
was closed surfaces.

### Recurring tasks

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#occurrence-spawning, .devbook/domain/work/features.task.md#archive-and-lifecycle, .devbook/domain/work/requirements.task.md#recurring-tasks]
```

Repeat a task every day, week, month or year, optionally on chosen weekdays, so
"every weekday" is expressible. The repeat follows the due date, not when the work
finished. Ticking an occurrence off
[spawns the next](requirements.task.md#requirement-the-tick-spawns-the-next-occurrence)
as a new task and keeps the finished one as the record;
[Occurrence Spawning](domain.md#occurrence-spawning) says what carries over.

## My Day

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#refinement-and-prioritization]
setting: .devbook/domain/work/context.md#clear-my-day-overnight
related: [.devbook/domain/work/features.task.md#scheduling-and-recurrence, .devbook/domain/work/domain.task.md#agenda-time, .devbook/domain/work/domain.md#my-day, .devbook/arc42/06-runtime-view.md#mobile-my-day-and-task-push, .devbook/design/content-editing.md#scheduling-and-dependency-tokens, .devbook/domain/work/requirements.task.md#my-day, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/domain/work/domain.plan.md#roadmap-item]
```

**Today's order**

```mermaid
flowchart TD
    MyDay["Today's My Day"] --> Plans["1. Plans, one line each"]
    MyDay --> Ticked{"Task ticked off today?"}
    Ticked -- no --> Timed{"Has an agenda time?"}
    Timed -- yes --> ByStart["2. Timed tasks, by start, each with its block"]
    Timed -- no --> Untimed["3. Untimed tasks, in My Day order"]
    Ticked -- yes --> Done["Done today, below the list"]
```

**The phone's screens**

```mermaid
flowchart TD
    Today["Today"] -- "a row" --> Page["The task's own page"]
    Page -- "Focus on this" --> Focus["Focus"]
    Page -- "Move to tomorrow, Mark done" --> Today
    Focus -- "Complete task" --> Today
    Focus -- "Capture a thought" --> Sheet["Capture sheet"]
    Sheet -- "save, cancel, or tap outside" --> Focus
```

Pick the tasks and plans to work on today, apart from when they are due: a task due
next Friday can be in today's [My Day](domain.md#my-day), and one due today need not
be. Yesterday's list clears itself unless the person turns
[Clear My Day overnight](context.md#clear-my-day-overnight) off, and then unfinished
work [carries over](requirements.task.md#requirement-an-unfinished-task-carries-over-when-my-day-is-kept).
A task in today's My Day may carry an [Agenda Time](domain.task.md#agenda-time) that
places it in the day. On the phone, My Day is the Today tab: one open list with a
quick add, each task's own page, and Focus, which counts down a timed task's block
step by step. The phone adds, ticks and moves tasks; the rest stays on the desktop.

## Task dependencies

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#refinement-and-prioritization]
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/features.task.md#manual-ordering, .devbook/domain/work/requirements.task.md#task-dependencies]
```

Record that a task waits on other tasks, so prompts or tasks meant
to be worked in order say so. A task can wait on several others.

This differs from manual ordering. Ordering is the sequence a person
arranged the backlog in; a dependency is a constraint that holds in any list order.

A person picks what a task waits on from a list, links two rows of the task list, or
makes a follow-up from the open entry. [The requirements](requirements.task.md#task-dependencies)
say what each offers.

### Readiness and chain order

```meta
type: sub-feature
```

Read off what can be started now, as each task's
[Readiness](domain.task.md#readiness), and what a blocked task waits for. Which task
to pick up first and which could start now get separate answers: in a straight chain
they are one task, but finishing one step can unblock three.
[Dependency](domain.md#task-dependency) says how a missing task and a loop read.

### Marking a task blocked

```meta
type: sub-feature
related: [.devbook/domain/work/features.goals.md#raising-an-impediment, .devbook/domain/work/features.goals.md#linking-what-an-impediment-holds-back, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

Mark a task blocked by hand, with the day, when something outside the backlog holds
it up, and unblock it by removing the mark. Unlike
[Readiness](domain.task.md#readiness), it reads no dependency. The mark raises no
impediment: to track the block, [raise one](features.goals.md#raising-an-impediment)
and [link the task](features.goals.md#linking-what-an-impediment-holds-back) to it.

### Waiting for someone

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#waiting-for-someone, .devbook/domain/work/domain.md#waiting-for, .devbook/design/content-editing.md#scheduling-and-dependency-tokens, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.EntryWaitingForTests.The_waiting_for_survives_the_canonical_rewrite, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.EntryWaitingForTests.A_passed_follow_up_date_reads_overdue, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.Storage.SqliteTaskWaitingForTests.A_database_written_before_the_waiting_for_columns_still_opens_and_reads, unit:dotnet:Backlog.Modules.Sync.Adapters.UnitTests.TaskReplicaWaitingForTests.A_waiting_for_survives_the_json_document, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.Mcp.WaitingForToolsTests.List_entries_names_who_an_entry_waits_on_and_when_to_follow_up, integration:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.WaitingForScopeTests.Three_waiting_tasks, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.WaitingForScopeTests.The_editor_clears_the_follow_up_date_alone_or_the_whole_waiting_for]
```

Record who a task waits on outside the backlog and when to chase them, its
[Waiting For](domain.md#waiting-for), unlike a
[dependency chain](#readiness-and-chain-order), which names entries. The open task
sets and clears both, and a passed follow-up date reads overdue. The filter bar's
**Waiting** scope lists [those tasks by follow-up](requirements.task.md#waiting-for-someone),
and agents read them too.

### Filing a follow-up after an entry

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#filing-a-follow-up-after-an-entry, .devbook/domain/work/domain.md#task-dependency, .devbook/domain/notifications/features.md#asking-from-the-contexts, .devbook/domain/work/features.task.md#re-importing-an-updated-plan, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md]
```

Answer a delivery run's Personal Validation with **Approve + follow-up** and a few
words, on the phone or desktop, and a ready prompt is filed that waits on the entry
the run was working, in its plan and repository, with the words as its body.
[Its requirements](requirements.task.md#filing-a-follow-up-after-an-entry) say how
it is filed once and survives a [re-import](#re-importing-an-updated-plan).

## Multi-repo targeting

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#task-creation]
related: [.devbook/domain/work/features.task.md#projection]
```

Let one task target multiple repositories as a
single source of truth: one item, one priority, one status, in one view across all contexts.

## Projection

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#multi-repo-targeting]
related: [.devbook/domain/insights/features.md#personal-productivity-dashboard, .devbook/domain/work/requirements.task.md#projection]
```

Spawn and close downstream artifacts from a task, without duplicating the task.
What ships is the issue push below, made when the person asks. The
automatic create-and-close is the intended [Projection](domain.md#projection)
policy, and what it will promise is in
[its requirements](requirements.task.md#projection).

### Issue projection and state read-back

```meta
type: sub-feature
feature-flag: .devbook/domain/work/context.md#github-integration
related: [.devbook/domain/work/requirements.task.md#projection, .devbook/domain/work/dependencies.md, .devbook/domain/repositories/features.md#github-access-resolution, .devbook/domain/insights/features.md#personal-productivity-dashboard, .devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md#11-every-reader-goes-through-a-port-of-its-own]
```

**The background check of a linked pull request**

```mermaid
flowchart TD
    Due["Every pull request due a check"] --> Read["One read through the shared cache"]
    Read --> Answer{"The answer"}
    Answer -- "merged" --> Merged["Link turns green, the merge is remembered"]
    Merged --> Prompt["A prompt entry moves to Done"]
    Answer -- "closed without merging" --> Closed["Shown, not remembered"]
    Answer -- "open, or could not be read" --> Wait["Asked again after two minutes"]
    Wait --> Due
```

Push a task to its target repository as an issue carrying its title, body and tags,
then re-read the issue and the pull request that references it, so downstream
progress shows in the backlog. Linked pull requests are
also checked in the background, and a merge
[moves a prompt entry to Done](requirements.task.md#requirement-a-merge-moves-a-prompt-entry-to-done-once).

## Linked tasks

```meta
type: feature
related: [.devbook/domain/work/domain.md#linked-task, .devbook/domain/work/domain.md#connected-target, .devbook/domain/work/requirements.task.md#linked-tasks, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/domain/repositories/requirements.md#archiving-a-repository]
```

Connect a GitHub repository or a spec-manager product, and every open item in it
appears on the Tasks list as a [Linked Task](domain.md#linked-task), with no triage or
copying. Each sync keeps the title, status and assignee in step with the source on
[its requirements'](requirements.task.md#linked-tasks) terms, and leaves the person's
own priority, My Day, area, steps and notes alone. It also passes on blocks,
waits and devbook references. A source badge opens the item at
the source, and a [plan label](domain.md#source-label) files the task under that
plan. Settings → Connectors holds each [Connected Target](domain.md#connected-target)'s
settings: the repository its unfiled tasks land in, its status map, the first sync's
age cut-off, whether the title follows, and the sync interval.

### Syncing a target

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#connected-target, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

Each enabled target syncs on its own timer, every fifteen minutes unless it sets
another interval, and **Sync now** on its card runs one at once.
[A failed sync writes nothing](requirements.task.md#requirement-a-failed-sync-writes-nothing-and-says-why)
and says why on the card. A spec-manager product is read whole each time, as its
backlog has no "changed since" question.

### Deleting the tasks of a disconnected source

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#requirement-a-target-connected-again-keeps-its-tasks-from-delete-tasks, .devbook/domain/work/domain.md#connected-target, .devbook/domain/work/domain.md#tombstone, .devbook/domain/work/requirements.task.md#requirement-reconnecting-a-target-restores-the-tasks-deleted-with-it, .devbook/domain/work/requirements.task.md#requirement-a-deleted-linked-task-is-never-made-again, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

```mermaid
stateDiagram-v2
    state "Live" as Live
    state "Tombstone, deleted with its source" as WithSource
    state "Tombstone, deleted on its own" as Alone
    Live --> WithSource : Delete tasks, target disconnected
    Live --> Alone : the person deletes it
    WithSource --> Live : next sync fetches its item, target connected again
    WithSource --> Live : Restore deleted tasks
    Alone --> Live : Restore deleted tasks
```

Disconnecting a target keeps its tasks. Settings → Connectors lists each source that
left tasks behind under **Disconnected sources**, and **Delete tasks** turns them all
into [Tombstones](domain.md#tombstone) once the person confirms what stays at the
source and what reaches other devices.
[Reconnecting brings them back](requirements.task.md#requirement-reconnecting-a-target-restores-the-tasks-deleted-with-it),
unlike a task deleted on its own.

### Restoring deleted tasks

```meta
type: sub-feature
related: [.devbook/domain/work/domain.md#connected-target, .devbook/domain/work/domain.md#tombstone, .devbook/domain/work/requirements.task.md#requirement-restore-deleted-tasks-restores-every-deleted-task-of-the-target, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

A connected target with deleted linked tasks offers **Restore deleted tasks** on its
card. The confirmation names how many come back, the ones deleted one by one
included, and confirming
[restores them all](requirements.task.md#requirement-restore-deleted-tasks-restores-every-deleted-task-of-the-target)
on every device. The next sync brings each up to date.

### Promote to plan

```meta
type: sub-feature
related: [.devbook/domain/work/domain.plan.md#roadmap-item, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

Dropped and not built: it would have turned a linked task into a Roadmap Item. The owner decided against it, and the target setting for what happened to the original task was removed. A linked
task reaches the roadmap only through its [plan label](domain.md#source-label),
and [a sync creates no Roadmap Item](requirements.task.md#requirement-a-sync-never-creates-a-roadmap-item).

## Search, filter and organize

```meta
type: feature
related: [.devbook/domain/work/requirements.task.md#search-filter-and-organize, .devbook/domain/brain/features.md#bi-directional-linking, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md, .devbook/design/interaction-guidelines.md#shell-header, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/brain/features.md#brain-scope, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/domain/sessions/features.md#start-a-session-from-an-entry]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TasksPlanSessionRequestTests.An_unpressed_plan_waiting_for_a_session_carries_the_mark_and_says_so, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TasksPlanSessionRequestTests.The_pressed_plan_keeps_its_waiting_chip_and_wears_no_mark_while_another_waiting_plan_does, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TasksSessionRequestTests.With_nothing_queued_the_trigger_still_shows_muted_at_0_and_the_panel_says_nothing_is_waiting, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TasksSessionRequestTests.With_the_action_not_offered_there_is_no_queue_on_the_bar, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_board_view_lays_the_tasks_out_in_columns_under_the_filter_bar_and_is_remembered_with_its_columns, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_calendar_tab_shows_the_grid_in_its_own_region_and_is_remembered, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.The_view_is_remembered_and_a_fresh_shell_instance_reopens_on_it, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeRepositoryScopeTests.A_remembered_scope_comes_back_anchor_first_with_the_devbook_option_offered, integration:dotnet:Backlog.Desktop.UI.UnitTests.HomeRepositoryScopeTests.A_repository_removed, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeRepositoryScopeTests.A_remembered_plural_scope_restored_onto_the_roadmap_collapses_to_the_anchor, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeRepositoryScopeTests.A_scope_change_is_remembered_and_every_repository_writes_no_key, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TagFilterTests.A_pressed_plan_can_be_copied_as_its_tag, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TagFilterTests.No_plan_and_general_tags_offer_no_plan_to_copy, integration:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TagFilterTests.Pressing_a_plan_further_along, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TagFilterTests.A_plan_press_hands_the_focus_back_to_the_moved_chip]
```

Find and narrow the backlog: search title, body, tags and linked notes, and filter by
[Area](domain.md#area), repository, [type](domain.task.md#task-type), status,
priority, source, tag and recency. The repository scope can hold several
repositories and leads with a **Brain** chip, the
[Brain scope](../brain/features.md#brain-scope) of work filed against none. Read the
result as the **Tasks** list beside a [plan rail](#plans-view) or as the
[Board](#board-view), sharing one filter bar, open task and selection, while the
[Calendar](#tasks-on-the-calendar) shows tasks on a surface of its own. A pressed plan
leads the tag strip with a copy of its tag and its
[session queue](../sessions/features.md#start-a-session-from-an-entry).
[Its requirements](requirements.task.md#search-filter-and-organize) say what this
device remembers.

### Plans view

```meta
type: sub-feature
related: [.devbook/domain/work/scenarios.task.md#fill-a-plan-and-tick-its-work-off, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/domain/work/requirements.task.md#plans-view, .devbook/domain/work/domain.plan.md#roadmap-tag, .devbook/domain/work/features.task.md#task-dependencies, .devbook/domain/work/features.task.md#import, .devbook/domain/work/features.task.md#my-day, .devbook/domain/sessions/features.md#start-a-session-from-an-entry, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md]
```

Read the Tasks list by plan, beside a plan rail of **Now, across plans**, each plan
with its progress and run state, and **Without plan**. The selected plan reads as
Now, Next and Later, opens in waves by dependency, and is queued as a whole.
Select picks rows and wave cards to act on together.
[Its requirements](requirements.task.md#plans-view) say the rest.

### Manual ordering

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#manual-ordering]
```

Hand-sequence tasks within the backlog by dragging them into a preferred
order, independent of recency or priority. Where a task nobody ranked lands is
[a requirement](requirements.task.md#requirement-unranked-tasks-fall-back-to-recency).

### Next actions

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#next-actions, .devbook/domain/work/domain.task.md#readiness, .devbook/domain/work/domain.md#context, .devbook/domain/work/domain.md#area, .devbook/domain/work/domain.md#waiting-for, .devbook/domain/brain/domain.md#para-category, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md]
tests: [unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.NextActionsScopeTests.The_slice_keeps_the_next_actions_grouped_by_context_then_no_context, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.NextActionsScopeTests.The_area_chips_narrow_the_slice_and_name_the_unfiled_tasks, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.NextActionsScopeTests.The_slice_composes_with_the_repository_scope, unit:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.NextActionsScopeTests.The_area_picker_suggests_the_brain_areas_first_then_the_areas_in_use, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.EntryContextTagTests.A_context_on_the_metadata_line_survives_the_canonical_rewrite]
```

The filter bar's **Next actions** scope lists what can be picked up now: open,
[ready](domain.task.md#readiness) tasks that wait on nobody and are not
[marked blocked](#marking-a-task-blocked),
[grouped by Context](requirements.task.md#next-actions). Area chips narrow it to one
[Area](domain.md#area), and the open task's **Area** picker suggests the Brain's
areas first.

### Board view

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#board-view, .devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#effort, .devbook/domain/work/domain.plan.md#roadmap-tag, .devbook/domain/repositories/requirements.md#archiving-a-repository]
tests: [integration:dotnet:Backlog.Modules.Work.UnitTests.UI.Tasks.TasksPaneBoardTests.A_finished_plan]
```

Lay the filtered tasks out as columns of cards beside the same open task, by status,
plan, repository or [Priority](domain.task.md#priority). Each column totals its
[Effort](domain.md#effort) and how many tasks nobody estimated. By status, a card
dragged to another column makes the status change the
[task lifecycle](domain.task.md#task) allows, and each column takes a new task.

### Tasks on the Calendar

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#tasks-on-the-calendar, .devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/features.md#planned-hours, .devbook/domain/calendar/domain.md#calendar-layer, .devbook/domain/work/domain.md#due-date, .devbook/domain/work/domain.md#planned-hours, .devbook/domain/calendar/context.md#show-tasks, .devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md, .devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md]
```

See each task with a [Due Date](domain.md#due-date) in range as the
[Calendar](../calendar/features.md#calendar-view)'s Tasks layer, within the repository
scope, overdue ones standing out. Pressing a task opens it in Tasks, and
[dragging it to another day moves its due date](requirements.task.md#tasks-on-the-calendar).
A day's [planned hours](../calendar/features.md#planned-hours) are the task's own.

## Prompt features

```meta
type: feature
```

Copy a prompt's text to the clipboard in one click. Each copy or use is logged
in the task's usage history, and a person can reopen earlier prompts from that
log. The copy button sits on the task's row, on its board card and in the open
entry.

### Copy as a runnable paste

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#import, .devbook/domain/work/domain.task.md#task-type]
```

Copy a [Task](domain.task.md#task) as a prompt an AI session can run: one line that
hands it to the plan-item skill by its Backlog id, then the title and body as
written. The session asks Backlog for the rest by that id, checks the task is still
outstanding and reports its progress. Every
[type](domain.task.md#task-type) is copied this way.

### Start a session on a prompt

```meta
type: sub-feature
feature-flag: .devbook/domain/sessions/context.md#session-requests
related: [.devbook/domain/sessions/features.md#start-a-session-from-an-entry, .devbook/domain/work/features.task.md#multi-repo-targeting, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md]
```

Queue a coding session that runs a prompt in its repository's clone folder, without
copying it, from the queue icon beside the copy button. A plan entry's icon is off,
since a plan is queued as a whole. The entry shows it is waiting until the session
links itself; the [Sessions feature](../sessions/features.md#start-a-session-from-an-entry)
says the rest.

### Hand-off to Copilot CLI

```meta
type: sub-feature
feature-flag: .devbook/domain/work/context.md#copilot-cli
related: [.devbook/domain/insights/features.md#ai-activity-capture]
```

Hand a task to GitHub Copilot CLI as a task brief without retyping it. The
task's own Markdown is the brief: its title, metadata, body and sub-items. The
hand-off is recorded in the task's usage history, so the task itself shows that
AI was put to work on it.

## Import

```meta
type: feature
depends-on: [.devbook/domain/work/features.task.md#task-creation, .devbook/domain/work/features.task.md#task-dependencies, .devbook/domain/work/features.task.md#multi-repo-targeting]
related: [.devbook/domain/work/features.task.md#prompt-features, .devbook/domain/work/features.task.md#sub-items-and-steps, .devbook/domain/work/features.task.md#filing-a-task-against-a-roadmap-tag, .devbook/domain/work/domain.task.md#task-type, .devbook/domain/work/domain.task.md#task-status, .devbook/domain/repositories/features.md#repository-registration, .devbook/domain/inbox/domain.md#triage, .devbook/domain/work/requirements.task.md#import, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
```

```mermaid
flowchart TD
    Doc["A document, uploaded or pasted"] --> Count["Import says how many roadmap items and tasks it will produce"]
    Count --> Tasks["Task entries are written as Tasks"]
    Tasks --> Plans["plan entries go to the plan"]
    Plans --> Result["The result reports both halves apart"]
```

Bring in a plan, uploaded or pasted, that lists a sequence of work across one or more
repositories, and turn it into tasks in one step; most plans are AI prompts to run.
Each entry becomes a [Task](domain.task.md#task) of the
[type](domain.task.md#task-type) and [status](domain.task.md#task-status) it states,
its instructions the body, its setup and manual steps
[sub-items](#sub-items-and-steps), and the plan's order
[dependencies](#task-dependencies). The plan becomes a
[tag](#filing-a-task-against-a-roadmap-tag) on every task, and an entry of the plan
kind goes to [the plan](features.plan.md#laying-out-imported-plans). A plan is work
already agreed, so its tasks arrive ready unless it says otherwise;
[its requirements](requirements.task.md#import) say the rest.

### Repository resolution on import

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#import, .devbook/domain/repositories/features.md#repository-registration, .devbook/domain/repositories/domain.md#repository-registry]
```

Resolve each entry's repository by the name the plan's author wrote, against the
[Repository Registry](../repositories/domain.md#repository-registry). A name the
registry has not seen is [registered](../repositories/features.md#repository-registration)
on the spot, so a plan can introduce a repository by mentioning it. The Import
dialog's **Target repository** fills in for the entries that name none.

### Re-importing an updated plan

```meta
type: sub-feature
related: [.devbook/domain/work/requirements.task.md#import, .devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.task.md#task-status]
```

Bring in a later version of a plan already imported, and have it replace that plan
rather than add to it. Tasks nobody started are written afresh, tasks under way are
brought up to date, and settled ones stay as the record, as
[its requirements](requirements.task.md#requirement-re-import-replaces-the-plans-unstarted-tasks)
set. Each entry keeps its id across versions.

## Archive and lifecycle

```meta
type: feature
related: [.devbook/domain/work/scenarios.task.md#fill-a-plan-and-tick-its-work-off, .devbook/domain/work/domain.task.md#task, .devbook/domain/work/requirements.task.md#archive-and-lifecycle]
```

Move tasks between active and archived; archived tasks leave the default views and
stay reachable and restorable. Reopening a done task returns it to in progress,
whatever it held before, because reopening starts the work again;
[Task](domain.task.md#task) holds the lifecycle. Ticking a task off records that it
is [Completed](domain.md#completed), a separate fact from its status, and
[its requirements](requirements.task.md#archive-and-lifecycle) say what the checkbox
and the status picker do. The first move into progress records it
[Started](domain.md#started), shown as a read-only badge beside the effort, so the
roadmap can draw a finished plan where its work ran.

## Refresh from shared storage

```meta
type: feature
related: [.devbook/arc42/06-runtime-view.md#state-sync-and-webhook-forwarding, .devbook/domain/work/features.task.md#multi-device-sync, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
```

Deprecated, and removed from the product on 2026-09-16. Superseded by
[Multi-device sync](#multi-device-sync).

It refreshed the backlog when another process or device changed the shared backlog
file; neither its setting nor the check exists any more. It was an interim mechanism
that did not work: two machines sharing one backlog through a shared folder held
while each task was its own Markdown file, and failed once the store became one
database. A file-sync product then made conflicted copies and silently reverted
committed edits. Polling more often did not help, because the corruption was in the
sharing, not in the staleness.

## Multi-device sync

```meta
type: feature
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/sync/context.md, .devbook/arc42/07-deployment-view.md#cloud-deployment-azure, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md, .devbook/domain/work/requirements.task.md#multi-device-sync, .devbook/domain/sync/features.md#syncing-between-devices, .devbook/domain/sync/scenarios.md#keep-one-backlog-on-the-desktop-and-the-phone]
depends-on: [.devbook/domain/work/features.task.md#task-creation]
```

Keep the same backlog on more than one of the person's machines without either
giving up its own copy. Each device reads and writes its own store and reconciles
with the others through the sync service, whose cloud replica is not the authority.
Working offline is the ordinary case: every task can be created, edited, completed
and deleted with no connection, and
[a change to an entry being edited waits](requirements.task.md#requirement-a-synced-change-waits-for-the-editing-to-end).
When one task was edited in two places,
[the later edit wins whole](requirements.task.md#requirement-the-later-edit-wins-whole),
because the domain has no rule for merging two priorities or statuses.
[Pairing a device](../sync/features.md#pairing-a-device) gives each device its
identity.

## Backup to a repository

```meta
type: feature
related: [.devbook/domain/work/requirements.task.md#backup-to-a-repository, .devbook/domain/work/features.task.md#multi-device-sync, .devbook/domain/repositories/features.md, .devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md]
```

Keep a copy of the backlog off the machine by committing it to a GitHub repository
the person names: the whole backlog as one file at a fixed place, each earlier copy
in the repository's history. Backups run daily or weekly at a set time, and
**Back up now** on Settings → Storage & backup runs one at once. The page's headline
says whether the backlog is safe, as *Backed up 3 h ago — 7 daily copies kept.* A
backup is one-way: getting one back is a step the person takes by hand, which keeps
it from becoming [the shared folder](#refresh-from-shared-storage) or a second
[sync](#multi-device-sync). [Its requirements](requirements.task.md#backup-to-a-repository)
say when one is skipped or taken late.

### Checkpoint before an agent's write

```meta
type: feature
related: [.devbook/domain/work/requirements.task.md#checkpoint-before-an-agents-write, .devbook/domain/work/context.md, .devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md]
```

Before an agent's tool writes to the backlog, the app keeps a checkpoint on this
machine, so an agent's mistake can be put back by hand. A checkpoint is a
consistent copy of the database and of the devbook state and remarks stores,
taken at most every 30 minutes, with the newest 10 kept.
[A failed checkpoint lets the write go on](requirements.task.md#checkpoint-before-an-agents-write).
Settings → Storage & backup lists them read-only, with when each was taken, its
size, and **Show in folder**. Going back is a file copy the person makes with
the app closed, as for a backup.
