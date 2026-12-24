# Sessions

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## Session inventory

```meta
type: feature
related: [.devbook/domain/sessions/domain.session-log.md#session-log]
```

**How an environment's sessions are read**

```mermaid
sequenceDiagram
    participant Reader
    participant Log as Session Log
    participant Desktop as Claude desktop app's store
    participant Claude as Claude records
    participant Copilot as Copilot records
    participant Liveness as Liveness Assessment

    Reader->>Log: what has been running here?
    Log->>Desktop: which sessions are still open?
    Desktop-->>Log: archived flag and scheduled task per session
    par per agent, independently
        Log->>Claude: live records, then recent history plus every open one
        Claude-->>Log: sessions found + how many exist
    and
        Log->>Copilot: recent records
        Copilot-->>Log: sessions found + how many exist
    end
    Log->>Log: collapse duplicate records of one session
    Log->>Liveness: for each session with liveness evidence
    Liveness-->>Log: running or stalled
    Log-->>Reader: Session Catalog — sessions, unreadable sources, discovered count
```

Answer "what have my agents been doing here" as one list: every session the
environment has a record of, most recently active first, whichever agent ran it. The
question is about the work, not the vendor, so there is one list, not one per agent.

The list opens from **Sessions** in the header, beside **Pull requests**, and takes the
whole screen until closed. Each agent is read on its own, so
[one unreadable source costs only its own sessions](requirements.md#requirement-one-unreadable-source-costs-only-its-own-sessions).
A session filed twice is listed once, and the reading says how many sessions exist
beyond those it shows ([Session Log](domain.session-log.md#session-log)).

### Live and past sessions together

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#open-on-the-live-sessions]
tests: unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.An_empty_open_view_names_all_as_the_way_out
```

A session running now and one that finished last week share one list, told apart by
their state: whether it ended is usually what the reader came to find out. The list
opens narrowed; the count beside the title then names both numbers, and an empty view
names the way back.

### Open on the live sessions

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#session-view, .devbook/domain/sessions/features.md#sessions-from-another-machine, .devbook/domain/sessions/domain.md#session-grouping, .devbook/domain/sessions/domain.md#liveness-assessment]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.The_show_strip_offers_open_between_live_and_all_with_its_own_tally, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.An_open_finished_row_reads_idle_in_open_and_finished_everywhere_else, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.Scheduled_runs_sit_in_one_folded_section_at_the_end_of_open, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.The_panel_never_shows_a_folded_row, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.With_only_scheduled_rows_folded_away_there_is_no_panel]
```

The Show choice opens on Live, because "what is going on right now" is why people open
the list. Live keeps running and stalled sessions, since a stalled one may be waiting on
the reader. Open keeps what this PC's Claude desktop app still holds in its sidebar,
whether or not it runs ([Session View](domain.md#session-view)).

### Narrow to one machine

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#environment, .devbook/domain/sessions/features.md#group-by-environment]
```

A machine filter beside Show keeps only the rows one machine gathered, for a reader
whose machines share their sessions. It offers each machine with rows behind it, named
as [Group by environment](#group-by-environment) names its sections, composes with the
view, and starts on "All machines" at every opening.

### Open on the session a task names

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#open-on-the-live-sessions, .devbook/domain/sessions/features.md#narrow-to-one-machine, .devbook/domain/sessions/domain.md#session-view]
```

A task that names a session opens the list on it, marked and focused with its runs
showing, since such a task usually asks about that run. Filters that would hide the row
widen once to All. A session outside the shell's repository scope, or unknown here, is
said to be.

### Only what the agent recorded

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#working-location, .devbook/domain/sessions/domain.session-log.invariants.md#invariant-a-resolved-repository-sits-beside-the-recorded-one]
```

A row shows what its agent recorded. Claude records no repository, so its row shows an
em dash, or the **resolved repository** when the folder sits in a clone the person
registered ([Working Location](domain.session-log.md#working-location)). Guessing from
the path was rejected: a wrong repository looks as convincing as a right one.

### What a session cost and what it shipped

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#the-work-a-run-is-linked-to, .devbook/domain/insights/features.md#what-the-sessions-cost-and-shipped, .devbook/domain/sessions/features.md#the-detail-of-one-session]
```

A row also shows what Claude wrote into its transcript: the pull requests the session
linked itself to, its own tokens (not those of the agents it spawned), and where it was
run from, such as desktop or cli. Copilot records none of these, and a figure nobody
recorded shows nothing rather than a zero.

### Sessions from another machine

```meta
type: sub-feature
related: [.devbook/domain/sessions/requirements.md#sessions-from-another-machine, .devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/features.md#group-by-environment, .devbook/domain/sync/context.md, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
```

[With sync on](requirements.md#requirement-no-session-from-another-machine-shows-while-sync-is-off),
a session run on one of the person's machines joins the list on the
others, saying only what
[travels](domain.session-log.invariants.md#invariant-only-the-published-fields-travel).
Each machine keeps its own record of its sessions, so a row outlives its transcript;
**Update records** amends those records from the files still there
([Session Log](domain.session-log.md#session-log)).

### Re-read on request

```meta
type: sub-feature
related: [.devbook/domain/sessions/requirements.md#re-read-on-request, .devbook/domain/sessions/features.md#record-a-run-as-it-happens]
```

The list is read when opened and when the reader asks again, because one agent leaves
no liveness marker and a self-refreshing list would claim to be live. Two kinds of row
follow by themselves: a [loop session](#loop-sessions), whose check-ins are its
liveness, and a run recorded here, which this application writes
([requirements](requirements.md#re-read-on-request)).

## Session grouping

```meta
type: feature
related: [.devbook/domain/sessions/domain.md#session-grouping]
```

Carve the same list up, without removing any session, by:

- when they ran;
- which plan they belong to;
- what they are for;
- which repository they were in;
- which machine ran them.

The list opens grouped by When, which puts the standing sessions on top, then the live
ones, and the rest under the day they were last active.

### Standing under When

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-title-reading, .devbook/domain/sessions/domain.invariants.md#invariant-a-standing-session-leaves-standing-only-while-it-runs]
```

A session with a [standing purpose](domain.session-log.md#session-title-reading) is one the reader
keeps until it is archived. When opens with a Standing section above
Live now, so they do not sink under the days. A running standing session sits in
Live now and returns to Standing when it stops. A scheduled run does not stand.

### Group by plan

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-title-reading, .devbook/domain/sessions/domain.md#session-grouping]
tests: unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionTitlesTests.By_plan_is_a_section_per_tag_with_the_plan_then_its_runs_then_its_entries_by_step
```

A section per plan tag, headed by the tag with the plan's state, Draft or Imported,
where it has one. It lists the session the plan was agreed in, then its plan runs, then
its entries by step, so a plan reads in the order it was worked. Sessions of no plan
close the list.

### Group by purpose

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-title-reading]
tests: unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionTitlesTests.By_purpose_is_a_section_per_purpose_in_declared_order
```

A section per purpose, in the order the purposes are declared: Artifact, Design, Plan,
Research, Hold, Plan run, Entry, Scheduled, Other.

### Group by environment

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#environment, .devbook/domain/sessions/features.md#sessions-from-another-machine, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
```

A section per machine that has reported, with its own count: a session sits under the
machine that ran it, wherever it is read. Another machine's section is as fresh as its
last exchange, so its count covers what has arrived, while each row ages on the
reader's own clock ([Environment](domain.md#environment)).

### Group by agent

```meta
type: sub-feature
```

A section per agent, so Claude's sessions and Copilot's could be read separately
within one list. The session list does not offer it: every row
wears its agent's mark. The grouping remains in the domain.

### Grouping never hides a session

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#open-on-the-live-sessions, .devbook/domain/sessions/domain.invariants.md#invariant-grouping-never-removes-a-row]
```

The total beside the title is the same whichever grouping is chosen, so a grouping is
no filter in disguise. The count answers to the filters alone: when they leave rows out
it names both numbers, kept and total ([Session Grouping](domain.md#session-grouping)).

## Honest partial answers

```meta
type: feature
related: [.devbook/domain/sessions/domain.session-log.md#session-catalog]
```

Say what could not be read and what was left out, rather than presenting whatever
arrived as the whole picture.

### Name the source that could not be read

```meta
type: sub-feature
related: [.devbook/domain/sessions/requirements.md#name-the-source-that-could-not-be-read]
```

When one agent's records are there but unreadable, the other agent's sessions still
show and the unreadable source is named
([requirement](requirements.md#requirement-one-unreadable-source-costs-only-its-own-sessions)).
An agent not installed is an empty source, not an unreadable one, so a machine that
lacking it carries no standing warning.

### Say how much was left out

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#session-limit, .devbook/domain/sessions/domain.session-log.md#session-catalog, .devbook/domain/sessions/domain.md#session-history]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.A_capped_subtitle_names_the_older_open_sessions_apart, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.A_capped_subtitle_with_no_older_open_session_reads_as_before]
```

A list reads the most recent sessions per agent, up to the
[Session Limit](domain.md#session-limit), plus every one still open in the Claude
desktop app; its subtitle says how many exist, naming the older open ones apart. A
count reads everything since a horizon, uncapped
([Session History](domain.md#session-history)), so no limit poses as a total.

## Delivery runs beside their sessions

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#session-inventory]
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/domain.md#run-attachment]
```

Show the delivery runs an environment's dashboards recorded in the same list as the
sessions, because a run is work a session was doing and a reader wants both answers in
one place. Each run says which skill ran, what it was called, how it ended and what it
cost.

The row is the unit of the list: a session with the runs it drove, or a run standing on
its own when its session aged out of the reading or ran elsewhere.
[Run Attachment](domain.md#run-attachment) decides which session drove a run. A session
can also report its run here directly, as
[Record a run as it happens](#record-a-run-as-it-happens) describes.

### Under the session that drove it

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#run-attachment, .devbook/domain/sessions/features.md#how-each-stage-of-a-run-ran, .devbook/domain/sessions/features.md#each-stage-against-its-usual-cost]
```

A run attached to a listed session shows on that session's run card in the detail
panel: its flow, linked work and outcome, its cost against
[its usual](#each-stage-against-its-usual-cost), figure tiles,
[one row per stage](#how-each-stage-of-a-run-ran), and the bulky run details behind a
fold. The latest run is drawn whole, earlier ones folded.

### One line for a run two surfaces reported

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/domain.session-log.invariants.md#invariant-the-preferred-surfaces-file-is-a-merged-runs-record]
```

A flow reports its run to every surface it is bound to, and each files a run of its
own. The list shows them as one line, and its run details name every surface that
reported it, so a reader who sees one run where a dashboard shows two knows why
([Delivery Run](domain.session-log.md#delivery-run)).

### The work a run is linked to

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run-reference]
```

A run's card header names what it was for and what it produced: the tracker issue it
worked and the pull requests it opened
([Delivery Run Reference](domain.session-log.md#delivery-run-reference)). Its status
leads to the Backlog entry it started from, or else the entry its session was linked
to, by handing that entry to the task list.

### A row of its own in the same list

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#say-how-much-was-left-out, .devbook/domain/sessions/domain.session-log.invariants.md#invariant-a-run-only-row-is-finished]
```

A run no listed session ran in is a row of its own, named after its worktree and saying
which dashboard, not which session record, backs it. It answers every control a session
does, and reads Finished, since nothing shows it alive
([A run-only row is Finished](domain.session-log.invariants.md#invariant-a-run-only-row-is-finished)).

### A schedule's runs as one row

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-row, .devbook/domain/sessions/features.md#a-row-of-its-own-in-the-same-list]
```

The runs a schedule fired, with no listed session behind them, share one row per
schedule and repository, titled by the schedule, each run a line under it. Every
scheduled run cuts its own worktree, so a row per run would add a weekly line named
after a folder nobody reopens. Each run wears a *scheduled* chip.

### Only the rows with a run

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#open-on-the-live-sessions]
```

One toggle narrows the list to the rows that carry a delivery run: a session that
drove one, or a run standing on its own. It is for the reader who came for the work.
The count says what it hid, it composes with the view and the machine filter, and it is off again on every
open.

### Only what the dashboard recorded

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#name-the-source-that-could-not-be-read, .devbook/domain/sessions/requirements.md#only-what-the-dashboard-recorded, .devbook/domain/sessions/domain.session-log.invariants.md#invariant-a-runs-status-is-the-word-its-file-wrote]
```

The list shows only what a run file recorded: its status word as written, made
readable; [no figure it lacks](requirements.md#requirement-a-figure-a-run-did-not-measure-is-left-out);
a numbered stage where the name was lost. A file cut off mid-write costs only its own
run, and an unreadable dashboard folder is named beside the unreadable agents.

## Record a run as it happens

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#delivery-runs-beside-their-sessions]
related: [.devbook/domain/sessions/domain.md#delivery-run-recording, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/sessions/requirements.md#record-a-run-as-it-happens]
```

Let a session report its delivery run to this product while it runs, so the pane shows
work in progress rather than a folder another tool wrote and this product found later.
A run recorded here has the same row, figures and stages as one a dashboard recorded,
and a session with no dashboard installed still leaves a run.

A session that asks to see the runs brings the pane forward and is told what the window
did: showed it, found the area switched off, or had no window open
([Delivery Run Recording](domain.md#delivery-run-recording)).

### Picking a run back up

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-run-recording, .devbook/domain/sessions/domain.invariants.md#invariant-starting-a-run-already-under-way-reattaches-to-it]
```

A session that resumes work already under way continues the run it left, from the first
stage not done, rather than starting a second one. Two rows for one piece of work would
count it twice and split its stages.

### What started a run and what it found

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-run-recording, .devbook/domain/devbook/features.md#sync-verdicts-beside-a-chapter]
```

A run says what started it: a person, or a named schedule in a repository it names. A
devbook sync sweep closes its run with its verdict on every unit and chapter it checked,
and each verdict is filed against its chapter, so the Devbook pane shows a chapter's
latest sweep verdict.

### Scenario evidence from a verify stage

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-run-recording, .devbook/domain/work/features.task.md#acceptance-from-scenario-parts, .devbook/domain/sessions/requirements.md#scenario-evidence-from-a-verify-stage, .devbook/domain/devbook/scenarios.md#read-a-journeys-published-evidence, .devbook/domain/repositories/features.md#repository-devbook-folder-settings]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.SurfaceToolsTests.Update_stage_passes_the_verify_evidence_through_per_part, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliverySurfaceLifecycleTests.A_verify_stage_keeps_its_scenario_evidence_per_part, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunReaderTests.A_stage_s_scenario_evidence_is_read_per_part, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneRunTests.A_verify_stage_shows_its_scenario_evidence_per_part, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneRunTests.A_run_with_no_evidence_draws_no_evidence_list, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunReaderTests.A_stage_s_scenarios_are_read_with_their_screenshots, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunReaderTests.A_stage_s_links_are_read_as_recorded, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunReaderTests.A_stage_link_that_is_not_http_https_or_file_is_left_out, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunStagesTests.A_stage_s_scenarios_list_their_screenshots_in_its_panel, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunStagesTests.A_stage_s_links_are_drawn_in_its_panel, e2e:dotnet:Backlog.EndToEndTests.ScenarioEvidenceTests.A_verify_stage_shows_its_scenario_evidence_and_screenshots]
```

A verify stage can report which scenario parts it ran, the scenarios it exercised with
their screenshots, and links. The stage's row counts the passing parts, as "1 of 2
passing", and its panel lists them, the screenshots and the links. It says what ran and
claims nothing proved ([requirements](requirements.md#scenario-evidence-from-a-verify-stage)).

### What a run cost, reported by the session itself

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-run-telemetry, .devbook/domain/sessions/features.md#only-what-the-dashboard-recorded, .devbook/domain/sessions/features.md#the-cost-of-a-run-and-its-stages, .devbook/domain/sessions/requirements.md#what-a-run-cost-reported-by-the-session-itself]
```

A run recorded here shows what it cost: tool calls by kind and MCP server, the agents it
delegated to, tokens in total, delegated and per stage, and how full its context got.
The session reports these itself, so without its plugin, or outside Claude Code, the
run lacks them ([requirements](requirements.md#what-a-run-cost-reported-by-the-session-itself)).

### What every run spent, for a report

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#what-a-run-cost-reported-by-the-session-itself, .devbook/domain/sessions/features.md#cost-as-claude-code-reports-it, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/sessions/context.md]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.UsageToolsTests.The_default_window_is_the_last_seven_days_by_start, unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.UsageToolsTests.A_run_carries_its_totals_and_its_uncached_figure, unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.UsageToolsTests.Models_are_read_from_the_requests_claude_code_reported_while_the_run_was_open, unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.UsageToolsTests.A_request_belongs_to_one_run_and_an_abandoned_run_ends_where_the_next_began, unit:dotnet:Backlog.Modules.Sessions.UnitTests.Mcp.UsageToolsTests.Runs_are_placed_in_a_repository_by_what_named_one]
```

A report about many runs, such as the weekly cost analysis, reads every run on this
machine that started inside a window, across every repository: its tokens in total,
delegated, per stage and per model, with the uncached figure beside each, its context
peak and compactions, and a total per repository. A figure nothing measured is left
out.

## The session list and its detail

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#session-inventory]
related: [.devbook/domain/sessions/domain.session-log.md#session-row, .devbook/domain/sessions/features.md#session-grouping, .devbook/domain/sessions/features.md#delivery-runs-beside-their-sessions, .devbook/design/effort-and-mode-chips.md#effort-chips]
```

The session list has a filter bar above it, rows that say how each session ran, and a
detail panel beside it for the picked row. The list answers "what
have my agents been doing here" at a glance; the panel answers "what exactly
happened in this one".

This extends [Session inventory](#session-inventory) and
[Delivery runs beside their sessions](#delivery-runs-beside-their-sessions), and every rule
there still holds: one list, nothing hidden by a grouping, nothing shown that was not recorded.

### A filter bar over the list

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#open-on-the-live-sessions, .devbook/domain/sessions/features.md#narrow-to-one-machine, .devbook/domain/sessions/features.md#only-the-rows-with-a-run, .devbook/domain/sessions/requirements.md#a-filter-bar-over-the-list]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.The_show_strip_offers_open_between_live_and_all_with_its_own_tally, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.A_purpose_narrows_the_list_and_each_option_counts_its_rows, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneTests.A_plan_tag_beside_the_row_narrows_the_list_to_its_plan]
```

Every control that narrows the list sits in one filter bar above it, so every reason a
session is missing is in one place: Show, With delivery runs, Machine, Purpose, Plan and
Plan state. Show and Purpose options count the rows they would keep, and the bar applies
its narrowings in the [Session View](domain.md#session-view)'s order.

### Grouped rows that show how each session ran

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#session-grouping, .devbook/domain/sessions/features.md#how-each-stage-of-a-run-ran, .devbook/design/effort-and-mode-chips.md#effort-chips, .devbook/domain/sessions/domain.session-log.invariants.md#invariant-a-row-shows-its-title-less-its-prefix]
```

Each row reads in three lines: what the session is (agent, purpose, title, state, plan
tag); where and how it ran (repository, machine, time, model and effort, output
tokens), since model and effort most change cost and quality; and how far its last run
got, as a stage strip.

### The detail of one session

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#what-a-session-cost-and-what-it-shipped, .devbook/domain/sessions/features.md#the-work-a-run-is-linked-to, .devbook/domain/repositories/features.md#the-detail-panel-of-a-pull-request, .devbook/domain/repositories/features.md#one-verdict-per-pull-request, .devbook/domain/sessions/requirements.md#the-detail-of-one-session]
```

Picking a row opens its detail beside the list. Until one is picked it shows the first
row drawn. It holds the session's facts, a note on where the record came from, its run
cards, and what it produced: the pull requests, each with
[its readiness verdict](../repositories/features.md#one-verdict-per-pull-request), and
the task it was worked for.

## How each stage of a run ran

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#delivery-runs-beside-their-sessions]
related: [.devbook/domain/sessions/features.md#under-the-session-that-drove-it, .devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/domain.md#stage-resolution, .devbook/design/effort-and-mode-chips.md#mode-chips, .devbook/design/effort-and-mode-chips.md#effort-chips]
```

Each stage of a delivery run says how it ran beside how the repository said it should
run, because a cheap or a poor run is usually explained by a stage that ran differently.
A flow's configuration names an agent, a model and an effort per phase.

On the run card each stage has one row: a status dot with a word or time beside it, the
stage's name and rounds, its mode, its model and effort with a mark, its cost against
its usual, and a chevron that opens its panel.
[Stage Resolution](domain.md#stage-resolution) says what each value means.

### The mode a stage ran in

```meta
type: sub-feature
related: [.devbook/design/effort-and-mode-chips.md#mode-chips, .devbook/domain/sessions/domain.md#stage-resolution]
```

Every stage shows its mode, inline, delegate, fork or gate, because an inline stage
shares the driving session's context and cost while a delegated one spends its own
([Stage Resolution](domain.md#stage-resolution)). After its name, the row shows its
rounds, the blockers Review left open and the defects Verify found.

### What ran beside what was configured

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#only-what-the-dashboard-recorded, .devbook/design/effort-and-mode-chips.md#stage-marks, .devbook/domain/sessions/domain.md#stage-resolution]
```

Each stage shows the agent, model and effort that ran next to the ones its configuration
named. A ≠ mark says it ran differently, its tooltip listing each difference; a ? mark
says a value was inferred, because an inferred value reads as convincingly as a recorded
one. The model is compared by family ([Stage Resolution](domain.md#stage-resolution)).

### The stage panel

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#revise-round]
```

A stage opens into a panel, one at a time and closed by default, because a stage can
hold hundreds of tool calls. It says how the stage ran against its configuration, what
its latest pass found, why it wears ≠ or ?, each sub-agent call with its figures, and
any scenario evidence.

## The cost of a run and its stages

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#how-each-stage-of-a-run-ran]
related: [.devbook/domain/sessions/features.md#what-a-run-cost-reported-by-the-session-itself, .devbook/domain/sessions/domain.md#delivery-run-telemetry, .devbook/domain/insights/features.md#what-the-sessions-cost-and-shipped]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunCostsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunBaselinesTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.WeeklyUsageTests, unit:dotnet:Backlog.Channel.Mcp.UnitTests.ClaudeCodeOtlpLogsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.ModelPriceSettingsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneDetailTests]
```

A run and each of its stages show what they cost in money, and whether that was usual. A
token count does not tell a person tuning a flow whether a stage was
expensive.

This extends
[What a run cost, reported by the session itself](#what-a-run-cost-reported-by-the-session-itself),
and its rule still holds: a figure nobody reported is left out rather than shown as
zero.

### Cost as Claude Code reports it

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-run-telemetry, .devbook/domain/sessions/domain.md#claude-api-request-log, .devbook/domain/sessions/domain.md#cost-attribution, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/sessions/context.md]
tests: [unit:dotnet:Backlog.Channel.Mcp.UnitTests.ClaudeCodeOtlpLogsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunCostsTests]
```

```mermaid
flowchart LR
    A[Claude Code session] -->|claude_code.api_request events| B[Desktop app]
    B --> C{Run has telemetry?}
    C -->|yes| D[Cost from cost_usd]
    C -->|no| E[Cost from the price table, marked estimated]
```

A run's cost comes from what Claude Code reports for each request it makes, its own
estimate rather than an invoice, because Claude Code knows the price it applied. The
session's detail, each stage row and each sub-agent call show their share
([Cost Attribution](domain.md#cost-attribution)). Settings shows the block that turns
a session's reporting on.

### A price table for runs without telemetry

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#model-price-table, .devbook/domain/sessions/domain.md#cost-attribution, .devbook/domain/sessions/requirements.md#a-price-table-for-runs-without-telemetry]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.ModelPriceSettingsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunCostsTests]
```

For runs that sent no telemetry, the person can enter a price per model under **Model
prices** in Settings, and the product estimates their cost from their tokens. An
estimate is marked as one, so a reader comparing runs can tell it from a reported cost
([Model Price Table](domain.session-log.md#model-price-table)).

### Each stage against its usual cost

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#delivery-economics, .devbook/domain/sessions/domain.md#cost-baseline]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryRunBaselinesTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneDetailTests.A_finished_run_reads_its_cost_against_the_usual_run_of_its_flow, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneDetailTests.A_finished_runs_insight_line_opens_delivery_economics_on_its_flow]
```

Each stage row shows its cost, its share of the run and its ratio to its
[usual cost](domain.md#cost-baseline) in the same flow, since a run-wide average
explains nothing. A finished run's callout names its own ratio and the stage that
explains most of the difference, and opens [Delivery economics](#delivery-economics)
on that flow.

### Share of the week and the weekly limit

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-log, .devbook/domain/sessions/domain.md#weekly-usage, .devbook/domain/sessions/domain.md#cost-attribution, .devbook/domain/sessions/requirements.md#share-of-the-week-and-the-weekly-limit]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.WeeklyUsageTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneDetailTests.The_panel_and_the_run_show_their_share_of_the_week, unit:dotnet:Backlog.Modules.Sessions.UnitTests.SessionsPaneDetailTests.After_a_weekly_refusal_the_share_carries_an_estimate_of_the_limit]
```

**Where the week ends**

```mermaid
flowchart LR
    R{Weekly-limit refusal recorded?} -->|all-models| A[Reset time of the latest all-models refusal]
    R -->|Fable only| F[Reset time of the latest Fable refusal]
    R -->|neither| S[The last seven days]
```

Each run and each session shows its share of the week's reported cost, and, once a
weekly-limit refusal has been recorded, an
[estimated](requirements.md#requirement-a-share-of-the-weekly-limit-is-labelled-an-estimate)
share of the weekly limit, Fable's apart. Nothing the product reads states the limit's
size; it learns it only from a refusal ([Weekly Usage](domain.md#weekly-usage)).

## Delivery economics

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#the-cost-of-a-run-and-its-stages]
related: [.devbook/domain/sessions/features.md#how-each-stage-of-a-run-ran, .devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/design/effort-and-mode-chips.md#effort-chips, .devbook/design/effort-and-mode-chips.md#mode-chips, .devbook/domain/sessions/domain.md#delivery-economics]
tests: [unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryEconomicsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.DeliveryEconomicsPageTests]
```

A page under Sessions compares how the flows' configurations perform, so a person can
decide which agent, model, effort and mode to give each phase. Deciding needs many runs side by side.

The page reads one flow at a time, chosen from a list of the flows with a finished run
in the window, most runs first. The window is the last 30 or 90 days. A run
counts once finished, placed by when it started.

### Where the page is reached from

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#each-stage-against-its-usual-cost]
```

A button in the Sessions header opens the page, and a run's insight callout opens it on
that run's flow, since the insight raises the question whether the stage is usually
this dear. A Sessions breadcrumb leads back, returning the focus to the way in.

### The flow at a glance

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-economics]
```

Four tiles sum the flow up: the median run and its 90th percentile, what Implement and
Review take of all spend, what two or more review rounds cost against one, and the
defects that escaped review. A tile with nothing to stand on says why instead of
showing a zero ([Delivery Economics](domain.md#delivery-economics)).

### Configurations compared per phase

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-economics]
```

The table has one row per phase, in the latest run's order, with its configuration, its
median cost, its share of the run, its [quality measure](#the-quality-measure-per-phase)
and its [verdict](#the-verdict-per-phase). Selecting a phase lists each recorded
configuration with its phase cost and its whole-run cost, because a cheaper phase can
make the whole run dearer.

### The quality measure per phase

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run, .devbook/domain/sessions/domain.md#delivery-economics]
```

Each phase that reviews or checks the work is read on one quality measure, such as
Implement's mean review rounds or Build & Test's share green first time
([Delivery Economics](domain.md#delivery-economics)). A run that reported nothing reads
"not reported", not zero, and the page says how many runs a measure stands on.

### What the delivery phases report

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#delivery-run]
```

Rounds, blockers and defects come from what the delivery phases report
([Delivery Run](domain.session-log.md#delivery-run)): only the phase that reviews or
verifies the work knows them, so this product works out none itself. The run's
cumulative quality facts come first, a stage's latest-pass counts second.

### The verdict per phase

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-economics]
```

The last column gives each phase a verdict, Nothing to tune, Not compared, Worth it, Try
cheaper or No call yet, the first whose rule holds
([Delivery Economics](domain.md#delivery-economics)). Worth it and Try cheaper tell the
person to act, so they need evidence; a phase without it reads No call yet, with the
reason in the tooltip.

### Lesson cards

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#delivery-economics, .devbook/domain/sessions/requirements.md#lesson-cards]
```

```mermaid
flowchart LR
    A[Lesson card] -->|button| B[devbook-config:local request on the clipboard]
    B --> C[Person pastes it into a session]
    C --> D[Personal overlay changed]
```

A phase's panel draws a lesson card comparing two configurations on phase and whole-run
cost, with their quality measures, sample sizes and a confidence line, since a lesson
from three runs reads as confidently as one from forty. Its button copies a request the
person pastes into a session to change their own overlay.

## Session activity enrichment

```meta
type: feature
depends-on: [.devbook/domain/sessions/features.md#session-inventory]
related: [.devbook/domain/sessions/domain.md#session-activity-publishing, .devbook/domain/sessions/domain.md#session-activity-enrichment]
```

> **Not built yet:** neither the reporting path nor the enrichment exists; TDRs [0024](../../arc42/tdr/0024-the-collections-mcp-reporting-path-is-unbuilt.md), [0025](../../arc42/tdr/0025-the-session-activity-stream-is-unbuilt.md) and [0026](../../arc42/tdr/0026-session-activity-enrichment-is-unbuilt.md) record the debt.

Layer externally reported session activity onto the same session list, so a reader can
see what a session has been doing, without replacing the locally read record that says
the session existed.

The layer is optional. A session with no Collections MCP reporting is
still read, grouped and counted. A session with reporting
adds timeline and correlation detail to the same row.

### Optional Collections MCP reporting

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#session-activity-publishing, .devbook/domain/sessions/domain.md#collections-mcp]
```

When a session has the Collections MCP configured, it reports three updates to that
MCP: start, meaningful activity and finish. When it does not, nothing about the session
surface breaks or changes shape.

Missing configuration reads as reporting switched off, not as an error that needs a
banner.

### Latest meaningful activity

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#session-enrichment-summary, .devbook/domain/sessions/domain.session-log.md#session-activity-entry]
```

Show the latest human-readable activity summary, when it arrived, and any safe
correlation facts that help a person place the session, for example the delivery run
or issue it was working against.

The activity is meaningful, not exhaustive, so the list answers
"what is this session doing" without becoming a transcript or a
tool log.

### Reporting degrades honestly

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.session-log.md#reporting-capability]
```

When reporting is configured but the Collections MCP is out of reach, the session
still appears and the reporting path reads as degraded.

A broken path is a fact worth surfacing, separate from the session's own
[state](domain.session-log.md#session-state).

## In progress, by task

```meta
type: feature
related: [.devbook/domain/work/features.goals.md#the-goals-view, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/domain/sessions/features.md#open-on-the-session-a-task-names, .devbook/domain/repositories/requirements.md#archiving-a-repository]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.Goals_leads_the_view_switch, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.A_stored_in_progress_view_reopens_on_goals]
```

The In progress view is gone: it became
[the Goals view](../work/features.goals.md#the-goals-view), which Work owns, and a shell
remembered on In progress reopens on Goals.

What it answered lives elsewhere: goal progress and the work no goal holds in the Goals
view, a quiet session in the session list, a pull request needing attention in the pull
requests list. What stays here is a task's side panel: linking, unlinking and reading a
linked pull request.

### Unlink what was linked

```meta
type: sub-feature
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkedWorkSectionTests.Unlink_in_the_side_panel_takes_a_pull_request_off_its_entry, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.UnlinkTaskFromIssueTests.Unlinking_removes_only_the_named_link, unit:dotnet:Backlog.Modules.Work.UnitTests.Tasks.UnlinkTaskFromIssueTests.Unlinking_ignores_case_and_keeps_the_entry_repositories]
```

Every linked session and pull request in a task's side panel has an Unlink beside it,
which takes the link off the entry and leaves the entry's repositories. Work still live
or open is then offered again by "Link a session or pull request…".

### What a linked pull request is read for

```meta
type: sub-feature
related: [.devbook/domain/sessions/context.md]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.A_linked_pull_request_the_open_read_did_not_list_is_read_by_number_with_its_state_merge_date_and_author, unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.A_merged_linked_pull_request_is_read_once_and_a_closed_or_open_one_again_on_the_next_read, unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.A_linked_number_github_cannot_find_is_not_asked_about_again, unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.A_read_still_fresh_and_the_side_panels_sessions_read_ask_github_for_nothing_by_number, unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.The_open_read_lands_without_waiting_for_the_read_by_number, unit:dotnet:Backlog.Desktop.UI.UnitTests.WorkInProgressReaderTests.The_projection_carries_the_read_state_and_author_and_the_card_draws_what_it_drew, unit:dotnet:Backlog.Modules.Repositories.UnitTests.GitHubPullRequestStatusesTests.A_merged_pull_request_maps_with_who_merged_it, unit:dotnet:Backlog.Modules.Repositories.UnitTests.GitHubPullRequestSourceTests.A_read_by_number_asks_github_about_at_most_twenty_five_numbers_a_query, unit:dotnet:Backlog.Modules.Repositories.UnitTests.SettledFactTests.A_merged_pull_request_reads_merged_after_a_restart_with_github_out_of_reach]
```

```mermaid
flowchart LR
    L[Pull request a task links] --> O{Listed by the open read?}
    O -->|yes| A[Open read answers]
    O -->|no, once the open read has landed| N[Read by number]
    N -->|merged| K[Read once, kept on this device]
    N -->|closed or open| R[Read again with the next open read]
    N -->|GitHub cannot find it| X[Not asked about again]
```

Every pull request a task links is known by its state, who opened it and when it
merged, so a reader can count what merged. The open pull requests read answers for the
open ones; the rest are read by number once that read lands, without holding up the
cards. No card shows these facts yet.

### From a task's side panel

```meta
type: sub-feature
related: [.devbook/domain/sessions/requirements.md#from-a-tasks-side-panel, .devbook/domain/sessions/context.md, .devbook/domain/work/domain.md#delivered]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkedWorkSectionTests.The_side_panel_section_links_a_session_or_pull_request_to_its_entry, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkedWorkSectionTests.Linking_what_the_entry_already_holds_writes_nothing, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkedWorkSectionTests.A_feature_that_is_off_draws_no_column_in_the_side_panel, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.A_tasks_side_panel_carries_its_sessions_and_pull_requests, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_pull_request_typed_by_number_is_linked_whatever_its_state, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_merged_pull_request_linked_by_its_link_is_kept_by_the_reader, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_pull_request_in_a_repository_not_registered_is_refused_under_the_field, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_number_GitHub_does_not_know_is_refused_and_nothing_is_recorded, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_bare_number_on_a_task_with_no_registered_repository_asks_for_the_link, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_bare_number_on_a_task_with_two_repositories_asks_for_the_link, unit:dotnet:Backlog.Desktop.UI.UnitTests.LinkPullRequestByReferenceTests.A_listed_pull_request_that_merged_before_it_was_chosen_is_still_linked, unit:dotnet:Backlog.Modules.Repositories.UnitTests.UI.PullRequests.PullRequestsPaneTests.A_merged_or_closed_pull_request_opened_from_a_task_is_listed_and_scrolled_to]
```

A task's side panel lists the sessions and pull requests linked to it. **Link a session
or pull request…** offers live sessions and the reader's open pull requests no task
links yet, or takes any pull request by number or link, so work that merged before its
task was linked still [delivers](../work/domain.md#delivered) it.

## Turn the area off

```meta
type: feature
feature-flag: .devbook/domain/sessions/context.md#sessions-area
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.With_the_sessions_feature_off_there_is_no_segment_and_no_list, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.A_remembered_sessions_surface_falls_back_to_the_workspace_when_its_feature_is_off, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeWorkspaceSurfaceTests.Opening_a_session_from_a_task_with_sessions_switched_off_says_so_and_stays, unit:dotnet:Backlog.HostComposition.UnitTests.McpEndpointGateTests.The_delivery_surface_is_absent_while_its_feature_is_off, unit:dotnet:Backlog.Modules.Insights.UnitTests.FileSystem.AgentActivityHoursWorkedSourceTests.With_the_sessions_area_switched_off_the_hours_are_not_read, unit:dotnet:Backlog.Modules.Work.UnitTests.Plans.RoadmapActualHoursTests.With_the_sessions_area_switched_off_the_hours_are_not_read]
```

Switched off, the area leaves no way in and nothing to find: not a disabled control,
and not an empty surface. Nothing else reads the sessions either; the
[Sessions area](context.md#sessions-area) switch lists what leaves with it.

The area has one switch, because "should this product show me sessions at all" is a single question.

## Start a session from an entry

```meta
type: feature
feature-flag: .devbook/domain/sessions/context.md#session-requests
related: [.devbook/domain/sessions/scenarios.md#start-a-session-on-an-entry, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.md#session-request-queue, .devbook/domain/sessions/requirements.md#start-a-session-from-an-entry, .devbook/domain/work/features.task.md#copy-as-a-runnable-paste, .devbook/domain/work/features.task.md#search-filter-and-organize, .devbook/design/interaction-guidelines.md#popover-button, .devbook/design/interaction-guidelines.md#drag-and-drop-reordering, .devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md, .devbook/domain/work/features.task.md#plans-view, .devbook/domain/sessions/context.md]
```

Press the queue icon on a prompt entry, or on a plan, to have a coding session start in
that repository's clone folder and run it, instead of copying and pasting it into a
session by hand. A plan is queued only as a whole.

When an entry waits on unfinished or missing entries, its icon names them and the press
[asks first](requirements.md#requirement-an-entry-waiting-on-open-entries-asks-before-it-queues).
The bulk **Queue each** does not.

The press creates a [Session Request](domain.md#session-request). A dispatcher picks it
up and starts the session on a fixed brief without entry text; the session then links
itself to the entry. The **session queue** beside the Tasks list shows every open request
in the person's order, and can be paused ([requirements](requirements.md#start-a-session-from-an-entry)).

## Answer a session's question from elsewhere

```meta
type: feature
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.md#question-relay, .devbook/domain/sessions/requirements.md#answer-a-sessions-question-from-elsewhere, .devbook/domain/notifications/features.md#answering-from-another-device]
```

When a Claude session waits on the person and they are away from the keyboard, its
question becomes a Backlog notification they can answer from the phone or another
desktop, and the answer gets back into the session. At the keyboard, the session asks
there, and the question leaves it only if still unanswered after a while.

Backlog adds a second place to answer, beside the session's own, and whichever answer
comes first wins ([Question Relay](domain.md#question-relay)). A Waiting row in the
Sessions list shows the question too, as
[A waiting row shows its question](#a-waiting-row-shows-its-question) says. The dialog
that opens in the session while the person is away is not built yet.

## Schedules and their runs

```meta
type: feature
feature-flag: .devbook/domain/sessions/context.md#sessions-area
depends-on: [.devbook/domain/sessions/features.md#delivery-runs-beside-their-sessions]
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.md#schedule-register, .devbook/domain/sessions/requirements.md#schedules-and-their-runs, .devbook/domain/notifications/features.md#asking-from-the-contexts, .devbook/domain/sessions/domain.md#scheduled-run-state]
```

A page in the Sessions takeover lists every schedule this machine runs, with the state
its latest run left it in, and puts the ones that need the person first. Someone keeping
forty schedules across seven repositories has no time to read every run's session to
find the two that need them.

Each scheduled run reports its start and finish to Backlog itself, which is all Backlog
knows of a schedule ([Schedule Register](domain.md#schedule-register)). A run reads one
[Scheduled Run State](domain.md#scheduled-run-state), and Needs you, Held, Failed and
Missed alert. The person marks a run done by archiving its session in Claude Desktop.

### Where the Schedules page is reached from

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#where-the-page-is-reached-from]
```

A **Schedules** button in the Sessions header opens the page, as Delivery economics opens its
own. The button carries a badge counting the schedules that read Needs you or Held. A Sessions
breadcrumb leads back to the list. The Scheduled section of the list links to the page as well.

### What the Schedules page shows

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#scheduled-run-state]
```

The page reads top to bottom: a line counting the schedules and repositories, filters
with their counts, a **Needs you** card per schedule that needs the person, with
**Open run**, and a table of all schedules per repository. Choosing a schedule opens its
cadence, what holds it and its recent runs beside the table.

## Loop sessions

```meta
type: feature
feature-flag: .devbook/domain/sessions/context.md#sessions-area
related: [.devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/domain/sessions/domain.md#loop-register, .devbook/domain/sessions/requirements.md#loop-sessions, .devbook/domain/sessions/features.md#start-a-session-from-an-entry, .devbook/domain/sessions/domain.md#loop-state]
```

The Sessions list says whether each loop session is still doing its job. A loop session
is one a person keeps running on a repeating prompt, such as the Manager that dispatches
session requests or the Brain tender; when one stops or hangs, the work waiting for it
waits silently.

A loop checks in with Backlog on every tick, and the answer tells it whether the person
paused, resumed or stopped it, what work waits, and for the Manager whether the machine
has room. From its check-ins it reads Listening, Holding, Stalled or Not running, and a
stopped loop raises one alert ([Loop Register](domain.md#loop-register)).

### An Agents section leads the list

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#session-grouping, .devbook/domain/sessions/domain.session-log.md#session-title-reading]
```

An **Agents** section leads the Sessions list above whichever grouping is in force,
holding the sessions whose purpose is Agent, the dispatcher and the Brain tender
([Session Grouping](domain.md#session-grouping)). Each loop's row shows its state, last
check-in and a line on its work, such as the requests waiting or the limit holding it.

### The detail of a loop session

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#capacity-reading, .devbook/domain/sessions/requirements.md#loop-sessions]
```

A loop's detail shows the command it runs and four tiles saying how much room the
machine has against the loop's limits ([Capacity Reading](domain.md#capacity-reading)).
The Manager's detail lists its queue in the session queue's order. From the detail the
person pauses, resumes or stops the loop, which obeys at its next check-in.

### A waiting row shows its question

```meta
type: sub-feature
related: [.devbook/domain/sessions/domain.md#waiting-question, .devbook/domain/sessions/features.md#answer-a-sessions-question-from-elsewhere]
```

[A row whose session is Waiting shows the question it asked](requirements.md#requirement-a-waiting-row-shows-the-question-its-session-asks),
as **Asks**, with an **Answer** link.
The link opens the question in the notification centre, so the person answers without opening the
session.
