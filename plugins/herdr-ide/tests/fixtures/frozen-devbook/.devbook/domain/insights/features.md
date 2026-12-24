# Insights

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## AI productivity tracking

```meta
type: feature
related: [.devbook/domain/insights/domain.md#productivity-ledger, .devbook/domain/work/domain.md#aiworklogged]
```

**AI-assisted activity recording**

```mermaid
sequenceDiagram
    participant Tasks as Tasks
    participant Productivity as Insights

    Tasks->>Productivity: AIWorkLogged
    Productivity->>Productivity: Append Productivity Entry
    Productivity->>Productivity: Recompute derived summaries
```

- Tasks owns the work item and emits activity evidence.
- Insights owns the measurement ledger and derived summaries.
- The dashboard displays them and leaves the ledger as it is.

[AI Productivity Tracking](domain.md#ai-productivity-tracking) shows what changed because of AI assistance: tasks moved, artifacts created, prompts reused, reviews shortened and research summarized.

### AI activity capture

```meta
type: sub-feature
```

Record AI-assisted activity with enough context to understand the work without copying tool internals. The activity comes from task work, Copilot sessions, IDE chats and automation runs.

### Productivity summaries

```meta
type: sub-feature
```

Summarize AI-assisted work so the person can see how AI affects throughput and focus. A summary cuts the work by day, week, repository, activity kind or tool.

### Time-saved estimates

```meta
type: sub-feature
```

Capture optional estimates or calibrated defaults for time saved, kept visibly separate from measured activity.

### AI vendor usage import

```meta
type: sub-feature
feature-flag: .devbook/domain/insights/context.md#ai-usage-metrics
related: [.devbook/domain/insights/dependencies.md#outbound-dependencies]
```

Import token, cost and session usage from the AI vendors the person works through, so insight rests on measured usage rather than recollection. Both vendors report at organization level only: Claude to an organization holding an Admin API key, and GitHub Copilot usage to an organization owner. The import is evidence for the ledger, not the ledger itself.

### When each usage source was last read

```meta
type: sub-feature
feature-flag: .devbook/domain/insights/context.md#ai-usage-metrics
related: [.devbook/domain/insights/features.md#ai-vendor-usage-import, .devbook/domain/insights/context.md#ai-usage-metrics]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.FileSystem.UsageReadLogStoreTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.ClaudeSpendSourceTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.CopilotSpendSourceReadTests]
```

See how fresh each usage figure is: the AI providers settings say when each usage source was last read, or why its last read failed. Each Claude organization and the GitHub AI-credit report is a source of its own. [AI usage metrics](context.md#ai-usage-metrics) says what counts as a read.

### AI providers overview

```meta
type: sub-feature
feature-flag: .devbook/domain/insights/context.md#ai-usage-metrics
related: [.devbook/domain/insights/features.md#when-each-usage-source-was-last-read, .devbook/domain/insights/context.md#ai-usage-metrics]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.AiProvidersOverviewTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.SettingsAiUsageTests]
```

Read at a glance which AI providers report usage: Claude and GitHub Copilot. The settings page opens on one sentence naming the providers set up and those that are not, then a tile per provider with its figure and when its usage was last read or why that read failed. A provider not set up is a dashed tile.

### Local usage accumulation

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#ai-vendor-usage-import, .devbook/domain/insights/context.md#ai-usage-metrics]
```

Accumulate usage locally for the person with no organization behind their AI subscription, since neither vendor offers a personal history. Each Claude response's tokens are rolled up by day, model and work subject, as the import does. It stays an idea: it measures only work through Tasks, a narrower claim the numbers would have to show.

## Personal productivity dashboard

```meta
type: feature
setting: [.devbook/domain/work/context.md#working-week, .devbook/domain/insights/context.md#weekly-usage-reset, .devbook/domain/insights/context.md#monthly-spend-budget]
related: [.devbook/domain/insights/requirements.md, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#1-the-bounded-contexts]
```

See productivity trends as personal insight rather than team performance reporting. It shows patterns and evidence and leaves interpretation to the person.

The dashboard is one pane of six tabs. The Overview answers "how is it going, and what needs me?" in one screen; the other five each answer one question in depth. The last finished week also reads as a short brief.

It is what Monitoring & Dashboard described before it merged into Insights: its layered dashboards are the tabs, its attention rules are [What needs you](#what-needs-you), and its agent-session layer is the Sessions tab. Team monitoring, cross-repository scanning, an application layer, issue-state mismatches, Inbox ageing and stalled-session alerts are not built.

### Six tabs and what each answers

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#what-needs-you, .devbook/domain/insights/features.md#spend-against-a-monthly-budget, .devbook/domain/insights/features.md#the-weekly-brief, .devbook/domain/insights/features.md#the-header-and-its-controls, .devbook/domain/insights/features.md#deltas-against-the-previous-window, .devbook/domain/insights/requirements.md#six-tabs-and-what-each-answers, .devbook/domain/insights/context.md#runtime]
tests: [integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_sections_are_a_tablist_that_opens_on_overview, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.A_pane_opened_again_starts_on_overview, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_devbook_tab_carries_the_open_drift_issue_count, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_devbook_tab_has_no_badge_when_no_issue_is_open_or_none_could_be_read, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_sessions_part_keeps_its_own_more_fold, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_tasks_tab_puts_the_two_task_charts_side_by_side_above_the_roadmap, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsProductivityTabTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsTasksTabTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsSessionsTabTests]
```

Read the dashboard as six tabs [in a fixed order](requirements.md#requirement-the-tabs-come-in-a-fixed-order), each answering one question: the Overview, how it is going and [what needs you](#what-needs-you); then shipping, planned work, agent sessions, [devbook drift](#drift-at-a-glance) and [spend](#spend-against-a-monthly-budget). A tab is the second look a fold used to give. [The requirements](requirements.md#six-tabs-and-what-each-answers) say what the tabs promise.

### The header and its controls

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#six-tabs-and-what-each-answers, .devbook/domain/sessions/domain.md#session-history, .devbook/domain/insights/requirements.md#the-header-and-its-controls, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#3-who-owns-a-shared-thing]
tests: [integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneHeaderTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InsightsHeadlinesTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.InsightsScopeTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.MachineFilterOptionsTests, unit:dotnet:Backlog.Modules.Sessions.UnitTests.FileSystem.SessionMachineRegistryTests]
```

Know at a glance what a tab says: the pane's header names the tab and leads with [one templated sentence](requirements.md#requirement-headlines-and-brief-sentences-come-from-templates) over its figures, such as "41 of 55 points done, 1 behind pace". The repository chips, a Machine select and a Window toggle narrow what the tabs show; [the requirements](requirements.md#the-header-and-its-controls) say where each applies.

### Deltas against the previous window

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#six-tabs-and-what-each-answers, .devbook/domain/insights/requirements.md#deltas-against-the-previous-window, .devbook/domain/sessions/domain.md#session-history]
tests: [integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsDeltaPartTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.ProductivityInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.SessionInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.TaskInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.CostInsightsTests]
```

See whether each headline figure moved: it carries a delta against [the previous window of the same length](requirements.md#requirement-a-figure-is-compared-with-the-window-just-before-it), a count for pull requests merged and story points and a share for agent-active time. Spend is set against [the same days of last month](requirements.md#requirement-spend-is-compared-with-the-same-days-of-last-month). A figure with no honest earlier figure [carries none](requirements.md#requirement-no-delta-without-the-whole-previous-window).

### What needs you

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#six-tabs-and-what-each-answers, .devbook/domain/insights/features.md#drift-at-a-glance, .devbook/domain/insights/features.md#whether-each-plan-will-land-in-its-window, .devbook/domain/insights/features.md#spend-against-a-monthly-budget, .devbook/domain/insights/requirements.md#what-needs-you, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.AttentionInsightsTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsOverviewTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsOverviewBoardTests]
```

```mermaid
flowchart LR
  D[Devbook tab: a unit failed to sync or conflicts] --> N[Needs you on the Overview]
  T[Tasks tab: a plan is behind pace] --> N
  C[Cost tab: a provider will pass its budget] --> N
  P[Productivity tab: over a quarter of reviewed pull requests came back] --> N
  N --> B[Carrying into next week, in the weekly brief]
```

Know what to look at first. The Overview opens with five headline tiles over its main charts, and Needs you lists what deserves attention [in rule order](requirements.md#requirement-needs-you-lists-its-items-in-rule-order), each item [linking to its tab](requirements.md#requirement-a-needs-you-item-opens-the-tab-it-links-to). The list only points; the tab holds the evidence. [The requirements](requirements.md#what-needs-you) say what Needs you promises.

### Spend against a monthly budget

```meta
type: sub-feature
setting: [.devbook/domain/insights/context.md#monthly-spend-budget]
related: [.devbook/domain/insights/features.md#ai-vendor-usage-import, .devbook/domain/insights/features.md#what-needs-you, .devbook/domain/insights/requirements.md#spend-against-a-monthly-budget, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.SpendProjectionTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.CostInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.SpendProviderNamesTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.InsightsMoneyFormatTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsCostPartsTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsCostTabTests]
```

See what each [spend provider](domain.md#spend-provider) has cost this month and whether it will stay inside the budget set for it. The Cost tab holds a card per provider with its spend, budget and [month-end projection](requirements.md#requirement-the-month-end-projection-runs-on-the-last-seven-days), a chart of spend over the month, and spend by model. [Each provider's spend stands alone](requirements.md#requirement-each-providers-spend-stands-alone).

### The weekly brief

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#what-needs-you, .devbook/domain/insights/features.md#six-tabs-and-what-each-answers, .devbook/domain/insights/requirements.md#the-weekly-brief, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.WeeklyBriefSentencesTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsWeeklyBriefTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsBriefFiguresTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.BriefWeekTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.CostInsightsTests]
```

Read the last finished week as a few sentences rather than charts. "Read as brief" on the tab strip shows [the last completed week](requirements.md#requirement-the-brief-opens-on-the-last-completed-week) in blocks for Shipping, Plan, Sessions and Cost, each a [templated sentence](requirements.md#requirement-headlines-and-brief-sentences-come-from-templates) against the week before, closing with what [still needs you](#what-needs-you). It pages back to earlier weeks.

### What the sessions cost and shipped

```meta
type: sub-feature
related: [.devbook/domain/sessions/features.md#what-a-session-cost-and-what-it-shipped, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.SessionInsightsTests.Limit_hits_are_split_by_what_overage_did_about_them, unit:dotnet:Backlog.Modules.Insights.UnitTests.SessionInsightsTests.Refusals_are_counted_over_the_half_open_window_and_agree_with_a_hand_count, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsSessionsTabTests.The_limit_hits_tile_says_unstamped_refusals_are_not_counted]
```

See what the sessions produced beside their time. The Sessions tab charts output tokens and linked pull requests per week, and counts limit hits by what overage did about each. A figure not every session could report says it is partial, and [a missing one is no zero](requirements.md#requirement-a-missing-figure-is-not-drawn-as-zero).

### The longest sessions

```meta
type: sub-feature
related: [.devbook/domain/insights/features.md#six-tabs-and-what-each-answers, .devbook/domain/insights/requirements.md#the-longest-sessions]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.SessionInsightsTests.The_longest_sessions_are_the_six_with_the_most_agent_active_time_in_the_window, unit:dotnet:Backlog.Modules.Insights.UnitTests.SessionInsightsTests.The_longest_sessions_follow_the_machine_filter, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.The_sessions_tab_lists_the_longest_sessions_beside_the_chart_and_links_to_all_of_them, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsSessionsTabTests.The_longest_sessions_read_to_the_minute_and_link_to_all_of_them, unit:dotnet:Backlog.Desktop.UI.UnitTests.InsightsFormatTimeTests]
```

See which sessions took the most agent time. Beside the Sessions tab's figures and charts, [the longest sessions](requirements.md#requirement-the-longest-sessions-are-the-six-with-the-most-agent-active-time) list each one's name, time, repository, main model and prompts, with a link to all the window's sessions in the Sessions pane.

### Hours worked

```meta
type: sub-feature
setting: [.devbook/domain/work/context.md#working-week]
related: [.devbook/domain/insights/requirements.md#hours-worked, .devbook/domain/insights/domain.md#office-hours, .devbook/domain/work/domain.md#actual-hours, .devbook/domain/work/domain.md#working-stretch, .devbook/domain/work/domain.md#day-override, .devbook/domain/insights/dependencies.md#outbound-dependencies, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.HoursWorkedInsightsTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsHoursWorkedPartTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsOverviewTests.Hours_worked_splits_inside_and_outside_office_hours]
```

See how long you actually worked, and how much fell outside the hours you meant to. The Sessions tab charts your [actual hours](../work/domain.md#actual-hours) [split at office hours](requirements.md#requirement-actual-hours-split-at-the-edges-of-office-hours) beside the planned hours, per day over four weeks and per week beyond; the Overview sums the window into one bar.

### Drift at a glance

```meta
type: sub-feature
related: [.devbook/domain/devbook/features.md#sync-verdicts-beside-a-chapter, .devbook/domain/devbook/domain.md#sync-verdict, .devbook/ai/05-unattended-runs.md, .devbook/domain/insights/requirements.md#drift-at-a-glance, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.DriftInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.GitHubDriftIssueSourceTests, unit:dotnet:Backlog.Infrastructure.GitHub.UnitTests.GitHubClientLabelledIssuesTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsDriftPartTests]
```

See how far each repository's devbook has drifted from its code without opening a chapter. The Devbook tab sums up the last [sync verdict](../devbook/domain.md#sync-verdict) of every [unit](../devbook/domain.md#sync-unit), lists by direction the units that need a look, and beside them the open [drift issues](../../ai/05-unattended-runs.md#scheduled-devbook-upkeep), [failed syncs first](requirements.md#requirement-failed-syncs-lead-the-drift-issues).

### Whether each plan will land in its window

```meta
type: sub-feature
related: [.devbook/domain/work/features.plan.md#placing-a-plan-in-time, .devbook/domain/work/features.plan.md#forecasting-work-in-flight, .devbook/domain/work/context.md#story-points-a-week, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md#7-placed_by_import-says-which-rule-placed-a-window, .devbook/domain/insights/requirements.md#whether-each-plan-will-land-in-its-window, .devbook/domain/insights/context.md#runtime]
tests: [unit:dotnet:Backlog.Modules.Insights.UnitTests.TaskInsightsTests, unit:dotnet:Backlog.Modules.Insights.UnitTests.FileSystem.RoadmapPlanProgressSourceTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.An_item_in_two_repositories_says_the_pace_of_each_part_it_was_projected_at, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsPaneTests.A_finished_bar_ends_where_its_work_landed_not_at_its_planned_end, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsTasksTabTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.InsightsOverviewBoardTests.The_points_tile_counts_overdue_items_as_behind_as_their_chips_do]
```

**Each plan's outlook**

```mermaid
flowchart TD
    F{All its work done?} -->|yes| Fin[Finished]
    F -->|no| E{Window still sized by its effort?}
    E -->|yes| W[Reports the window the roadmap stores]
    E -->|no| Z{Anything estimated, with a pace for a part with work left?}
    Z -->|no| X[Not sized, or no pace]
    Z -->|yes| P[Projected part by part, below]
```

**A plan projected part by part**

A plan placed by hand or by due date is projected [part](../work/domain.md#part) by part:

```mermaid
flowchart TD
    A[Each part's estimated work left] --> B[Spent at its repository's pace in use]
    B --> C[From the later of today and the day after the parts it waits on end]
    C --> D{Has the window already ended?}
    D -->|yes| O[Overdue]
    D -->|no| L{Does the latest part end fall inside the window?}
    L -->|yes| K[On track]
    L -->|no| H[Behind]
```

See which plans will land in their window. The Tasks tab draws them as a timeline with an outlook per plan; one [behind pace](requirements.md#requirement-behind-pace-counts-every-plan-the-same-way) is listed under [What needs you](#what-needs-you).
