# Invariants

```meta
type: invariants
```

What the Task on [`domain.task.md`](domain.task.md) enforces: each rule, where it is enforced, and the unit test that proves it.

## Task

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task]
```

> The rules the Task holds its status, its [sub-items](domain.task.md#sub-item) and its history to.

### How a task moves

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task]
```

#### Invariant: A new task starts in draft

```meta
type: invariant
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemLifecycleTests.ManuallyCreatedEntry_DefaultsToDraft_WithNoSourceInbox
```

A task created by hand starts at `draft` with no `source_inbox_id`.

Enforced at: structure — constructor

#### Invariant: Status changes follow the lifecycle

```meta
type: invariant
rule: work.task.status-lifecycle
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.Done_cannot_go_back_to_draft, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemLifecycleTests.InvalidTransitions_AreRefused, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemLifecycleTests.ValidTransitions_AreAllowed, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.EntryStatusFlowTests.The_graph_is_the_one_the_domain_folder_draws]
```

A status change through `ChangeStatus()` moves only along the [Task lifecycle](domain.task.md#task).

Enforced at: `TaskRules.StatusLifecycle` (`work.task.status-lifecycle`), in `ChangeStatus()`, which refuses the move with an `Error` coded by the rule id

#### Invariant: The first move into progress stamps the start

```meta
type: invariant
rule: work.task.first-in-progress-stamps-start
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.The_first_move_into_progress_stamps_the_day_and_a_later_one_keeps_it, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStartedOnTests.Moving_to_in_progress_stamps_the_day_it_is_given, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStartedOnTests.Setting_the_status_to_in_progress_stamps_the_day_it_is_given, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStartedOnTests.Leaving_in_progress_and_coming_back_on_a_later_day_keeps_the_first_day]
```

A status change that puts a task in `in_progress` stamps `started_on` with the caller's local date when the task has none, and never moves a date it already holds.
A task paused back to `ready` or reopened from `done` keeps the day it was first started.

Enforced at: `TaskRules.FirstInProgressStampsStart` (`work.task.first-in-progress-stamps-start`), in `ChangeStatus()` and `SetStatus()`

#### Invariant: Every edit restamps the task

```meta
type: invariant
rule: work.task.every-edit-restamps
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.An_edit_moves_the_stamp_even_past_a_clock_that_runs_ahead, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStampTests.An_edit_moves_the_stamp, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStampTests.A_non_edit_leaves_the_stamp_alone, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStampTests.Every_public_mutator_is_on_one_of_the_two_lists, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemEffortTests.An_edit_after_a_stamp_from_a_faster_clock_still_moves_the_stamp_forward]
```

Every edit to a task moves its `updated_at` later than it was, even past a stamp from a machine whose clock runs ahead. Recording a usage event and storage replaying a stored task do not move it.
The later-edit-wins comparison between devices reads this stamp, so an edit that did not restamp would never reach the other device.

Enforced at: `TaskRules.EveryEditRestamps` (`work.task.every-edit-restamps`), in `Touch()`, which every mutation calls; `RecordUsage()`, `LoadSubItem()`, `LoadUsageEvent()` and `LoadStamps()` deliberately do not

#### Invariant: A restored task is stamped after its tombstone

```meta
type: invariant
rule: work.task.restore-stamps-after-tombstone
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_restored_task_is_live_and_stamped_after_its_tombstone, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemLifecycleTests.A_restored_task_is_live_again_and_stamped_after_its_tombstone, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemLifecycleTests.A_restored_task_deleted_again_is_a_tombstone_again, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemStampTests.A_non_edit_leaves_the_stamp_alone]
```

Restoring a deleted task clears its `deleted_at` and moves its `updated_at` later than the tombstone's, and restoring a task that is not deleted changes nothing.
The later-edit-wins merge then takes the live copy over the tombstone on every device.

Enforced at: `TaskRules.RestoreStampsAfterTombstone` (`work.task.restore-stamps-after-tombstone`), in `Restore()`

### Readiness and dependencies

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#task-dependency]
```

#### Invariant: Readiness is derived and never stored

```meta
type: invariant
rule: work.task.readiness-is-derived
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskChainRuleProofs.A_task_waits_while_what_it_names_is_open_and_is_ready_once_it_is_done, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.A_task_is_ready_when_everything_it_named_is_finished, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.Finishing_one_step_frees_every_row_that_named_it]
```

A task's Readiness is worked out from its `depends_on` and the tasks those ids name on every read, and is never stored on the task.
A stored readiness would go stale the moment a predecessor was completed.

Enforced at: `TaskChain.ReadinessIsDerived` (`work.task.readiness-is-derived`), in `TaskChain.Resolve()`, a stateless function in `Backlog.UI.Components.Tasks` rather than in the Work module; `TaskItem` holds no readiness

#### Invariant: A ticked task reads done

```meta
type: invariant
rule: work.task.ticked-task-reads-done
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskChainRuleProofs.A_ticked_task_reads_done_while_what_it_names_is_open, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.Done_wins_over_an_outstanding_dependency]
```

A [Completed](domain.md#completed) task, one the person has ticked off, reads `done` and waits on nothing, even when a task it names is still outstanding.
Done is a recorded fact where blocked is only a conclusion.

Enforced at: `TaskChain.TickedTaskReadsDone` (`work.task.ticked-task-reads-done`), in `TaskChain.Resolve()` in `Backlog.UI.Components.Tasks`, over rows whose `Done` the Tasks pane sets from the tick (`completed_on`) and not from `Task Status`

#### Invariant: A dependency naming no task still blocks

```meta
type: invariant
rule: work.task.unknown-dependency-blocks
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskChainRuleProofs.An_id_that_names_no_task_leaves_the_task_blocked, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.An_id_that_names_nothing_here_leaves_the_task_blocked]
```

A task whose `depends_on` names an id that resolves to no task reads `blocked`, the same as one waiting on an unfinished task.
Treating a missing step as satisfied would let a chain claim to be ready when the step is only out of view.

Enforced at: `TaskChain.UnknownDependencyBlocks` (`work.task.unknown-dependency-blocks`), in `TaskChain.Resolve()` in `Backlog.UI.Components.Tasks`; `SetDependsOn()` stores ids without checking what they name

#### Invariant: Every task in a dependency loop reads blocked

```meta
type: invariant
rule: work.task.dependency-loop-blocks
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskChainRuleProofs.Every_task_in_a_loop_reads_blocked_and_is_flagged, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.Every_task_in_a_cycle_is_blocked_and_flagged_and_nothing_is_next, unit:dotnet:Backlog.UI.Components.UnitTests.TaskPromptTests.A_task_that_names_itself_is_a_cycle_of_one]
```

Every task in a dependency loop, including a task that names itself, reads `blocked` and is flagged as in a loop.
Nothing refuses the loop when it is written, so this is where it surfaces.

Enforced at: `TaskChain.DependencyLoopBlocks` (`work.task.dependency-loop-blocks`), in `TaskChain.Resolve()` in `Backlog.UI.Components.Tasks`

### My Day and its agenda time

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#my-day]
```

#### Invariant: A task outside My Day holds no agenda time

```meta
type: invariant
rule: work.task.agenda-time-needs-my-day
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_task_outside_my_day_drops_the_agenda_time_it_is_given, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_task_holds_no_agenda_time_outside_my_day]
```

A task with no `in_my_day_on` holds no [Agenda Time](domain.task.md#agenda-time); one given to it is dropped rather than refused.
An agenda time has no date of its own, so without a My Day date it places the task nowhere.

Enforced at: `TaskRules.AgendaTimeNeedsMyDay` (`work.task.agenda-time-needs-my-day`), in `SetAgendaTime()`

#### Invariant: A new My Day date drops the agenda time

```meta
type: invariant
rule: work.task.new-my-day-drops-agenda-time
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.Moving_the_task_to_another_day_drops_its_slot, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.Moving_the_task_to_another_day_drops_its_slot, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.Taking_the_task_out_of_my_day_drops_its_slot, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.Setting_the_same_day_again_keeps_the_slot]
```

Changing or clearing a task's `in_my_day_on` drops its agenda time, and setting the same date again keeps it.
The slot belonged to the old day, so a task moved to tomorrow or taken out of My Day loses it.

Enforced at: `TaskRules.NewMyDayDropsAgendaTime` (`work.task.new-my-day-drops-agenda-time`), in `SetInMyDayOn()`

#### Invariant: A text save that moves My Day drops the slot carried along

```meta
type: invariant
rule: work.task.my-day-move-drops-carried-slot
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.A_text_save_that_moves_my_day_drops_the_slot_carried_along, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_save_that_changes_the_day_drops_the_slot_carried_along_unedited, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_save_that_changes_the_day_and_types_a_new_slot_keeps_the_new_slot]
```

A text save that changes `myday:` drops the `at:` and `for:` left on the line unchanged, and keeps a slot typed or changed in the same save.
The unchanged tokens are the old day's slot carried along; a changed one is the person's.

Enforced at: `TaskEntryFields.MyDayMoveDropsCarriedSlot` (`work.task.my-day-move-drops-carried-slot`), in `TaskEntryFields.ApplyToExisting()`, which every text save of an existing task goes through

#### Invariant: An agenda duration is a positive whole number of minutes

```meta
type: invariant
rule: work.task.agenda-duration-is-positive
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.An_agenda_duration_of_no_minutes_is_refused, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_duration_must_be_positive]
```

An agenda time's duration is a whole number of minutes greater than zero; zero or less is refused.

Enforced at: `AgendaTime.DurationIsPositive` (`work.task.agenda-duration-is-positive`), in the `AgendaTime` constructor

#### Invariant: A start alone is thirty minutes

```meta
type: invariant
rule: work.task.start-alone-is-thirty-minutes
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.A_start_alone_runs_for_thirty_minutes, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_start_without_a_duration_means_thirty_minutes, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_start_alone_reads_as_thirty_minutes]
```

An agenda time given a start and no duration runs for 30 minutes.

Enforced at: `AgendaTime.StartAloneIsThirtyMinutes` (`work.task.start-alone-is-thirty-minutes`), in the `AgendaTime` constructor, which `EntryTextParser.Parse()` calls with no duration for an `at:` written without `for:`

#### Invariant: A duration without a start is no agenda time

```meta
type: invariant
rule: work.task.duration-needs-a-start
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.A_duration_without_a_start_is_refused_as_unreadable, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_duration_without_a_start_is_refused_as_malformed, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.AgendaTimeTests.A_save_of_a_lone_duration_sets_no_slot]
```

A duration given without a start is no agenda time: the parser refuses a lone `for:`, and the task is left with no slot.
The start is what places the task in its day.

Enforced at: `EntryTextParser.DurationNeedsAStart` (`work.task.duration-needs-a-start`), in `EntryTextParser.Parse()`; `AgendaTime` has no form without a start

### Steps and history

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.task.md#sub-item, .devbook/domain/work/domain.task.md#usage-event]
```

The task's [AI work log](domain.task.md#ai-work-log) is not built, so its rule is no invariant yet: its events are to change only through the task.

#### Invariant: Sub-items change through the task

```meta
type: invariant
rule: work.task.sub-items-change-through-task
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_sub_item_added_and_ticked_through_the_task_is_held_done
```

A sub-item changes only through its task.

Enforced at: `TaskRules.SubItemsChangeThroughTask` (`work.task.sub-items-change-through-task`), in every sub-item mutation; `SubItem`'s constructor and setters are internal

#### Invariant: Progress follows the sub-items

```meta
type: invariant
rule: work.task.progress-follows-sub-items
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_task_with_no_sub_items_has_no_progress, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemSubItemTests.ParentProgress_ReflectsSubItemCompletion, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemSubItemTests.Progress_IsZero_WhenNoSubItems]
```

A task's progress is the share of its sub-items that are done, and zero when it has none.

Enforced at: `TaskRules.ProgressFollowsSubItems` (`work.task.progress-follows-sub-items`), in `Progress`

#### Invariant: Projection references change through the task

```meta
type: invariant
rule: work.task.projection-refs-change-through-task
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_projection_reference_is_added_through_the_task
```

A task's projection references change only through the task.

Enforced at: `TaskRules.ProjectionRefsChangeThroughTask` (`work.task.projection-refs-change-through-task`), in `AddProjectionRef()`; `ProjectionRefs` is read-only, and changes only through `AddProjectionRef()` and `RemoveProjectionRef()`

#### Invariant: Usage events change through the task

```meta
type: invariant
rule: work.task.usage-events-change-through-task
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_usage_event_is_recorded_through_the_task
```

A task's usage events are recorded only through the task.

Enforced at: `TaskRules.UsageEventsChangeThroughTask` (`work.task.usage-events-change-through-task`), in `RecordUsage()`; `UsageEvents` is read-only

### Planned hours

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#planned-hours]
```

#### Invariant: A planned-hours figure is more than none and at most a day

```meta
type: invariant
rule: work.task.planned-hours-within-a-day
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.A_figure_of_none_or_more_than_a_day_is_refused, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskFormRuleProofs.The_planned_hours_form_refuses_a_figure_of_more_than_a_day, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.SetPlannedHoursTests.A_figure_out_of_range_is_refused_and_nothing_is_written, unit:dotnet:Backlog.Modules.Work.UI.UnitTests.TasksPanePlannedHoursTests.A_figure_the_rule_refuses_is_said_beside_the_field_and_never_saved, unit:dotnet:Backlog.Modules.Work.UI.UnitTests.TasksPanePlannedHoursTests.A_figure_typed_out_of_range_is_said_at_the_field_in_the_rules_words]
```

A [Planned Hours](domain.md#planned-hours) figure is more than zero and at most 24 hours; a figure outside that range is refused and the task's figures stay as they were.
The Tasks editor's planned-hours form says the rule's refusal beside the field before the save. A figure typed out of range reaches the form, as the shared editor leaves the range to its host. A save refused with the rule's id carries the rule's own message and puts it on the same field.

Enforced at: `PlannedHoursRules.WithinADay` (`work.task.planned-hours-within-a-day`), in `PlannedHoursBlock.TryCreate()`, which `Create()` calls; `TaskItem` holds only blocks that were created; surfaced on `PlannedHoursForm.Hours` as `[Rule<PlannedHoursWithinADayOnForm>]`

#### Invariant: A planned-hours figure is kept in quarters of an hour

```meta
type: invariant
rule: work.task.planned-hours-in-quarters
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskValueRuleProofs.A_figure_is_kept_in_quarters_of_an_hour, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.SetPlannedHoursTests.A_figure_is_kept_in_quarters_of_an_hour]
```

A planned-hours figure is rounded to the nearest quarter of an hour, so a typed 2.4 is kept as 2.5.
The person then sees again a figure the editor can show.

Enforced at: `PlannedHoursBlock.InQuarters` (`work.task.planned-hours-in-quarters`), in `PlannedHoursBlock.TryCreate()`

#### Invariant: A task holds one planned-hours figure a day

```meta
type: invariant
rule: work.task.one-planned-hours-figure-a-day
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_day_holds_one_figure_the_last_one_given_in_date_order, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.SetPlannedHoursTests.A_day_holds_one_block_and_the_last_figure_wins]
```

A task holds at most one planned-hours figure for a day, the last one given winning, and keeps its figures in date order.

Enforced at: `TaskRules.OnePlannedHoursFigureADay` (`work.task.one-planned-hours-figure-a-day`), in `SetPlannedHours()`

### Unlinking an artifact

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#projection]
```

#### Invariant: Unlinking removes every reference to the named artifact

```meta
type: invariant
rule: work.task.unlink-removes-the-named-artifact
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.Unlinking_removes_the_named_artifact_whatever_its_case_and_nothing_else, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.UnlinkTaskFromIssueTests.Unlinking_removes_only_the_named_link, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.UnlinkTaskFromIssueTests.Unlinking_ignores_case_and_keeps_the_entry_repositories, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.UnlinkTaskFromIssueTests.Unlinking_a_session_takes_it_off_under_every_repository]
```

Unlinking removes every [Projection Ref](domain.task.md#projection-ref) with the named repository, external id and target type, compared without regard to case, and no other. A session is matched under any repository.
GitHub is case-preserving but not case-sensitive, so two spellings name one artifact.

Enforced at: `TaskRules.UnlinkRemovesTheNamedArtifact` (`work.task.unlink-removes-the-named-artifact`), in `RemoveProjectionRef()`

#### Invariant: Unlinking leaves the task's repositories as they are

```meta
type: invariant
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.UnlinkTaskFromIssueTests.Unlinking_ignores_case_and_keeps_the_entry_repositories
```

Unlinking a Projection Ref leaves the task's `repo_ids` unchanged.
The task still targets the repository after one artifact in it is unlinked.

Enforced at: structure — `RemoveProjectionRef()`, which changes only `ProjectionRefs`

#### Invariant: Unlinking what the task does not hold changes nothing

```meta
type: invariant
rule: work.task.unlink-of-nothing-changes-nothing
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.Unlinking_what_the_task_does_not_hold_leaves_its_stamp, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.UnlinkTaskFromIssueTests.Unlinking_what_the_entry_does_not_hold_leaves_its_stamp]
```

Unlinking a Projection Ref the task does not hold is not a failure, and leaves the task and its `updated_at` as they were.

Enforced at: `TaskRules.UnlinkOfNothingChangesNothing` (`work.task.unlink-of-nothing-changes-nothing`), in `RemoveProjectionRef()`, which restamps only when it removed something and otherwise answers the rule's error, which `UnlinkTaskFromIssueCommand` takes as nothing to save

### Filing and sizing

```meta
type: invariants
related: [.devbook/domain/work/domain.task.md#task, .devbook/domain/work/domain.md#area, .devbook/domain/work/domain.md#effort]
```

#### Invariant: A blank area is unfiled

```meta
type: invariant
rule: work.task.blank-area-is-unfiled
tests: unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_blank_area_is_unfiled_and_any_other_is_trimmed
```

A blank or whitespace-only area is stored as no area, which reads as unfiled, and any other area is stored trimmed.

Enforced at: `TaskRules.BlankAreaIsUnfiled` (`work.task.blank-area-is-unfiled`), in `SetArea()`, which every path that writes an area goes through

#### Invariant: Effort is never negative

```meta
type: invariant
rule: work.task.effort-is-never-negative
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_negative_effort_is_refused_and_the_estimate_stays, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemEffortTests.SetEffort_Negative_IsRefusedAndLeavesTheValueUnchanged, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.TaskItemEffortTests.SetEffort_HoldsAnyNonNegativeValue]
```

A task's Effort is absent or a whole number of zero or more; a negative estimate is refused and leaves the effort as it was.

Enforced at: `TaskRules.EffortIsNeverNegative` (`work.task.effort-is-never-negative`), in `SetEffort()`, which refuses a negative with an `Error` coded by the rule id

#### Invariant: A plan id keeps its sigil

```meta
type: invariant
rule: work.task.plan-id-keeps-its-sigil
tests: [unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.Rules.TaskRuleProofs.A_plan_id_is_kept_as_written_sigil_included, unit:dotnet:Backlog.Modules.Work.Tasks.UnitTests.ImportPlanTests.The_shared_plan_tag_is_the_sigilled_one_whatever_else_is_shared]
```

A task's `import_plan_id` holds the plan's tag as written, sigil included, and matching tasks by plan compares it exactly, so `#slug` and `+slug` are two plans.
One spelling means one comparison on the task; the sigil is lifted only where the plan reads the tag, and nowhere else.

Enforced at: `TaskRules.PlanIdKeepsItsSigil` (`work.task.plan-id-keeps-its-sigil`), in `SetImportPlanId()`, which trims and never lifts the sigil; `ImportPlanCommandHandler` and `DependencyResolution` compare plan ids ordinally
