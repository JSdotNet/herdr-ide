# Inbox

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## Incoming queue

```meta
type: feature
related: [.devbook/domain/capture/features.md#normalized-delivery, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md, .devbook/domain/inbox/requirements.md#columns]
```

**Capture intake and acknowledgement**

```mermaid
sequenceDiagram
    participant P as Phone / IDE
    participant S as Sync Service (replica)
    participant M as Desktop sync client
    participant I as Inbox intake
    participant O as Inbox outbox
    participant A as Attachment store (via sync)

    P->>A: PUT /api/sync/attachments/{id} (each file first)
    P->>S: POST /api/sync/inbox (title, source, attachments: metadata)
    S->>S: write document, type = capture
    M->>S: GET /api/sync/tasks?since=cursor
    S-->>M: documents, captures among them
    M->>I: ReceiveAsync(capture)
    alt unknown id, live
        I->>I: create item with the capture's id, record its attachments, save (Received)
        loop each attachment still waiting
            I->>A: GET /api/sync/attachments/{id}
            A-->>I: bytes
            I->>I: check sha256, write into the item's folder — Downloaded, or Failed with the reason
        end
    else known id, live, later stamp, new words, still open
        I->>I: take the copy's title and body (Updated)
    else known id, live
        I->>I: record attachments it lacks, fetch waiting ones (AlreadyKnown)
    else known id, tombstoned, still open
        I->>I: archive the item, owing nothing (Withdrawn)
    else otherwise
        I-->>M: AlreadyKnown / Ignored
    end
    Note over I,O: later — the reader routes or archives the item
    I->>O: acknowledgement pending
    M->>O: ListPendingAsync()
    M->>S: POST /api/sync/tasks (tombstones of the capture documents, batched)
    S-->>M: accepted
    M->>O: MarkSentAsync(ids)
    P->>S: GET /api/sync/inbox
    S-->>P: the capture is no longer listed
```

Every capture the sync client delivers gets an answer, and a decision on a
[replica-backed item](domain.md#replica-backed-item) reaches the phone on the
next push that succeeds.

Receive [Inbox Items](domain.md#inbox-item) from every Capture source into one
queue, so everything waiting for a decision is in one place. Items arrive
unprocessed, newest first,
[grouped by the day they were captured](requirements.md#requirement-rows-are-grouped-by-day).
Each row leads with its [content kind](domain.md#content-kind) and its
[source](domain.md#source), so the reader sees what a thing is and who sent it
before deciding. The chosen item opens beside the rows, in a detail shaped by
its kind, and a row with a [suggestion](#classification-and-enrichment) to take
says **suggested**.

### Add by hand

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#capture-source, .devbook/domain/capture/domain.md#capture-source, .devbook/domain/capture/features.md#run-capture-now, .devbook/domain/inbox/requirements.md#columns, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.CaptureItemTests]
```

The capture field in the queue's header takes a thought the reader has right
now, as a title and optional notes. It asks nothing about where the item goes,
which would be triage before the item exists. The result is a
[Capture (manual)](domain.md#capture-manual) that needs no phone, so it also
works offline. Its keys are in [Columns](requirements.md#columns).

### Capture attachments

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#capture-attachments, .devbook/domain/inbox/domain.md#attachment, .devbook/domain/inbox/domain.md#attachment-folder, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.AttachmentIntakeTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.A_captured_picture_is_a_thumbnail_and_a_captured_file_is_a_row_with_open, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.Clicking_a_picture_previews_it_in_the_app_and_open_in_external_app_hands_it_over, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.A_file_that_failed_to_download_shows_why_and_retry_brings_it_down, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.A_file_not_fetched_yet_says_it_is_waiting_and_a_picture_not_on_disk_is_a_row]
```

A phone capture often brings a photo, a screenshot or a PDF, and the
reader sees it on the desktop while deciding. Pictures show as thumbnails that
preview in the app, other files as rows that open. A file that failed
[does not hold up the capture](requirements.md#requirement-a-capture-lands-whatever-happens-to-its-files),
says why, and offers **Retry**. The files
[go with the routed tasks](requirements.md#requirement-routed-tasks-carry-the-items-files).

### Organise into lists and groups

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#inbox-list, .devbook/domain/inbox/domain.md#inbox-group]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.OrganizerTests]
```

A side menu holds the fixed **Inbox** and [Deferred](#defer) entries, then the
reader's own [groups](domain.md#inbox-group) and [lists](domain.md#inbox-list),
each counting what still waits in it. The reader creates, renames, moves and
deletes them in place, to sort what waits without deciding it yet.
[Deleting a list returns its items to the inbox](domain.invariants.md#invariant-deleting-a-list-unfiles-its-items).

### Filter by content kind

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#content-kind, .devbook/domain/inbox/requirements.md#columns]
```

A row of pills over the rows, one per [content kind](domain.md#content-kind) in
the slice with its count and [led by **All**](requirements.md#requirement-kind-pills-are-led-by-all),
narrows the rows to the kinds toggled on. The pills only change what is shown;
filing an item is a list's job.

## Triage workflow

```meta
type: feature
depends-on: [.devbook/domain/inbox/features.md#incoming-queue]
```

Review unprocessed items one by one or in batch and take an action per item.

### Per-item triage actions

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#columns, .devbook/domain/inbox/requirements.md#clarify-outcomes, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
```

Each decision on an item is one outcome of the GTD clarify step, so every item
ends in one home: let go, kept as reference, or a commitment in the backlog ([Clarify outcomes](requirements.md#clarify-outcomes)).
The decisions
[stay at the foot of the detail](requirements.md#requirement-the-decisions-stay-at-the-foot-of-the-detail).
Tags, repositories and Delete sit in the detail, because
they are not the decision the item waits for.

### Act on several at once

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#bulk-editing, .devbook/domain/inbox/requirements.md#act-on-several-at-once, .devbook/domain/inbox/features.md#filter-by-content-kind]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.BatchTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests]
```

**Select** puts a box on every row, as
[bulk editing](../work/features.task.md#bulk-editing) does in Tasks, so
captures that belong together are handled at once. Across the picks the reader
archives, moves to a list, adds or removes tags, sets repositories, or moves
them to the backlog as one [batch](#route-a-batch-to-tasks).
[Each item is decided by its own act](requirements.md#requirement-each-item-is-decided-by-its-own-act).

### Quick-triage shortcuts

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#triage-from-the-keyboard, .devbook/design/accessibility.md#keyboard-navigation, .devbook/domain/inbox/requirements.md#clarify-outcomes, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxKeyboardTriageTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxSomedayDoneNowTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxWaitingForTests]
```

A triage session runs from the keyboard, so the reader decides without reaching
for the mouse. **j** and **k** move between rows, each decision takes the key
its button names, **t** starts [triage mode](#triage-mode), **u**
[undoes](#undo-a-decision), and **?** lists every key.
[A key does what its button does](requirements.md#requirement-a-key-does-what-its-button-does),
and [a key in a field types](requirements.md#requirement-a-key-in-a-field-types).

### Triage mode

```meta
type: sub-feature
depends-on: [.devbook/domain/inbox/features.md#quick-triage-shortcuts]
related: [.devbook/domain/inbox/requirements.md#triage-from-the-keyboard, .devbook/domain/inbox/features.md#undo-a-decision, .devbook/domain/inbox/features.md#inbox-zero, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxKeyboardTriageTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxTriageModeTests]
```

```mermaid
flowchart TD
    A["A decision is taken"] --> B{"Another row after this one?"}
    B -->|yes| C["The next row"]
    B -->|no| D{"An item still waiting?"}
    D -->|yes| E["The first item still waiting"]
    D -->|no| F["Inbox zero"]
```

**Start triage**, or **t**, shows one item at a time, full width, so the reader
decides without the list pulling at them. Around the item sit its
suggestions, a repository picker, the decisions
as large buttons, **Up next**, and a bar that
[counts the session](requirements.md#requirement-triage-counts-the-session).
[Triage moves on after each decision](requirements.md#requirement-triage-moves-on-after-each-decision),
and Escape [keeps the reader's place](requirements.md#requirement-leaving-triage-keeps-the-readers-place).

### Undo a decision

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#undo-a-decision, .devbook/domain/inbox/features.md#triage-mode, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxUndoTests, integration:dotnet:Backlog.Desktop.UI.UnitTests.UndoOutlastsSyncEchoTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxUndoRouteTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.UndoDecisionTests]
```

```mermaid
flowchart TD
    U["u, or Undo beside the last decision, takes the newest one not yet undone"] --> R{"The undo"}
    R -->|succeeds| O["The item is open again where it was before"]
    R -->|is refused| D["The undo is dropped, so the next u reaches the decision before it"]
    R -->|fails: the store could not take the decision back| S["The undo stays on top and says it could not be done. The decision still stands and counts. The next u tries it again"]
```

Every decision of the session can be taken back, newest first, until the app
closes: every archive, defer, filing, route and link it took. What reached
Tasks is bounded there:
[only unstarted tasks are deleted](requirements.md#requirement-undoing-a-move-to-the-backlog-deletes-only-unstarted-tasks).

### Inbox zero

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#inbox-zero, .devbook/domain/inbox/features.md#defer, .devbook/domain/inbox/scenarios.md#triage-the-inbox-to-zero]
```

When nothing waits in the Inbox or the Brain's inbox area and the session
decided something, the pane
[reports the session](requirements.md#requirement-an-emptied-slice-reports-the-session)
in place of the list: what it decided, what comes back soonest from
[Deferred](#defer), and the fullest list to open next. Finishing is marked, and
the reader sees what is still ahead.

## Classification and enrichment

```meta
type: feature
related: [.devbook/domain/inbox/requirements.md#classification-and-enrichment, .devbook/domain/inbox/domain.md#classification]
setting: .devbook/domain/inbox/context.md#inbox-routing-rules
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.SuggestionTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests]
```

Read what an item is and propose where it goes, so triage starts from a
proposal. While an item is open, the detail shows a **Suggested** row of chips:
tags its text names, repositories whose
[routing rules](context.md#inbox-routing-rules) it matches, and one destination,
Archive, Move to backlog or Keep as knowledge. Each chip says why. The reader
takes it with its number key, Enter or a click, or turns it down with ×.
[Nothing is applied until the reader takes it](requirements.md#requirement-nothing-is-applied-until-the-reader-takes-it).
These suggestions are rules; no model is asked.

### Related items and tasks

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#classification, .devbook/domain/inbox/features.md#undo-a-decision]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.RelationFinderTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.RelationActsTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.The_detail_lists_related_items_and_tasks_with_their_reasons_and_offers_the_two_acts, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.An_open_item_with_nothing_related_says_so_and_a_decided_one_offers_neither_act]
```

The detail's **Related** section lists the Inbox items and tasks that share the
item's link, title, site or issue, each with its reason, so a capture filed
twice is caught before it becomes a second task. Under it, **Archive as
duplicate of…** and **Link to task…** settle the item against what it repeats,
and both can be [undone](#undo-a-decision).

## Routing

```meta
type: feature
depends-on: [.devbook/domain/inbox/features.md#triage-workflow]
related: [.devbook/domain/work/features.task.md#task-creation, .devbook/domain/brain/features.md#knowledge-capture]
```

**To Brain**

To Brain writes into the Brain first and changes the item only once that write
succeeded.

```mermaid
sequenceDiagram
    participant I as Inbox (Triage)
    participant B as Devbook (Brain)

    Note over I,B: To Brain
    I->>I: refuse a decided item
    I->>B: write a Knowledge Note into the Brain's inbox area
    alt the note is written
        I->>I: route the item, target devbook
    else no Brain folder is set up, or the write fails
        I->>I: the item stays open and unrouted
    end
```

- Writing first means a failure leaves no item routed to a note that was not written.

**Batch route**

Two or more items routed to Tasks together, as one plan import
([Route a batch to Tasks](features.md#route-a-batch-to-tasks)). A single item
routes on the press, without the panel.

```mermaid
flowchart TD
    A["Reader picks items, or opens a list"] --> B["Panel shows order, plan tag, tasks and dependencies"]
    B --> E["Confirm"]
    E --> F["Items that would spoil the document are left out by name"]
    F --> G{"Tasks imports the rest whole?"}
    G -->|yes| H["Each item is marked routed to its own tasks"]
    G -->|no| I["Nothing is routed, every item stays"]
```

- A loop among the dependencies holds Confirm until a switch breaks it.

Routing is the terminal outcome of triage
([One routing target](domain.invariants.md#invariant-one-routing-target)).

### Route to Tasks

```meta
type: sub-feature
related: [.devbook/domain/work/features.task.md#task-creation, .devbook/domain/inbox/domain.md#itemtriaged, .devbook/domain/inbox/domain.md#attachment-folder, .devbook/domain/inbox/requirements.md#route-to-tasks, .devbook/domain/inbox/requirements.md#clarify-outcomes, .devbook/domain/work/domain.md#waiting-for, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.RouteToBacklogTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.AttachmentIntakeTests.Routing_hands_the_items_folder_to_the_task_as_its_attachment, unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxBacklogTargetTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxSomedayDoneNowTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxWaitingForTests]
```

**Move to backlog** (**r**) makes one draft task per assigned repository, or
one untargeted task, each carrying the item's files, and routes it once. Siblings
[name each other and share a tag](requirements.md#requirement-sibling-tasks-name-each-other-and-share-a-tag),
and [a due date or My Day](requirements.md#requirement-move-to-backlog-may-set-a-due-date-or-my-day)
may go with them, as do
[archived duplicates](requirements.md#requirement-archived-duplicates-go-with-the-item).
**Done now** (**n**) and **Waiting for** (**w**) are its GTD
variants ([Clarify outcomes](requirements.md#clarify-outcomes)).

### Route to Event

```meta
type: sub-feature
aliases: [To Event]
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/inbox/requirements.md#route-to-event, .devbook/domain/events/features.md#to-event-route, .devbook/domain/events/domain.md#knowledge-event, .devbook/domain/events/domain.md#event-series, .devbook/domain/capture/features.md#event-page-monitor, .devbook/domain/inbox/domain.md#event-facts]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.RouteToEventTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxEventTargetTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxToEventTests]
```

```mermaid
flowchart TD
    Item[Item routed To Event] --> Match{A Series whose page is the item's watched page?}
    Match -- yes --> Same[Spotted event in that Series]
    Match -- no --> New[New Series named after the page's title]
    New --> NewEvent[Spotted event in the new Series]
```

**To Event** (**e**) makes the item a Spotted
[Knowledge Event](../events/domain.md#knowledge-event), for an edition the
[event page monitor](../capture/features.md#event-page-monitor) brought in or
anything else worth tracking as one. The event
[joins the Series of its watched page](requirements.md#requirement-the-event-joins-the-series-of-its-watched-page),
and the item is [routed once the event exists](requirements.md#requirement-to-event-routes-once-after-the-event-exists).

### Route a batch to Tasks

```meta
type: sub-feature
depends-on: [.devbook/domain/inbox/features.md#route-to-tasks, .devbook/domain/inbox/features.md#act-on-several-at-once]
related: [.devbook/domain/inbox/domain.md#batch, .devbook/domain/inbox/requirements.md#route-a-batch-to-tasks, .devbook/domain/work/features.task.md#import, .devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.RouteBatchToBacklogTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxBacklogTargetTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests]
```

Captures that belong together go to the backlog as
[one plan](requirements.md#requirement-a-batch-is-one-plan): **Move to backlog**
in the selection bar, or **Move list to backlog** for every open item of a
list. Each item becomes what [Route to Tasks](#route-to-tasks) would make of it.
An item the batch has to leave out is
[named](requirements.md#requirement-a-decided-item-is-left-out-and-named),
and the rest still go.

### Before you route

```meta
type: sub-feature
depends-on: [.devbook/domain/inbox/features.md#route-a-batch-to-tasks]
related: [.devbook/domain/inbox/requirements.md#before-you-route, .devbook/domain/inbox/domain.md#dependency-tier, .devbook/domain/inbox/domain.md#batch, .devbook/domain/work/features.task.md#import]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.ProposeBatchTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.DependencyProposalTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.InboxBatchOrderTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxRouteDraftTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxBatchDependencyImportTests]
```

Routing two or more items first opens a panel showing what the batch would do:
the order, the plan tag and task count, the repositories, and the items left
out and why. Each [stated dependency](domain.md#dependency-tier) is a switch a
person can turn off. [Duplicates](domain.md#direct-duplicate) get a switch that
[merges them](requirements.md#requirement-a-merge-sends-only-the-kept-item)
instead. Confirm routes the batch once; Cancel changes nothing.

### Route to Brain

```meta
type: sub-feature
aliases: [Route to Devbook, To Brain]
related: [.devbook/domain/brain/features.md#knowledge-capture, .devbook/domain/brain/features.md#capture-into-the-brain, .devbook/domain/inbox/requirements.md#route-to-brain, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/domain/brain/scenarios.md#set-up-a-brain-and-file-into-it]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.RouteToBrainTests, unit:dotnet:Backlog.Modules.Brain.UnitTests.InboxBrainTargetTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxToBrainTests, unit:dotnet:Backlog.Modules.Brain.UnitTests.FileSystem.BrainNoteWriterTests.Routing_the_same_item_again_reuses_the_untouched_note_it_wrote, unit:dotnet:Backlog.Modules.Devbook.UnitTests.BrainNoteDestinationsTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.SuggestionTests.Keep_as_knowledge_says_why_it_cannot_be_taken_while_no_brain_is_set]
```

**To Brain** (**b**) files the item into the person's
[Brain](../brain/domain.md#brain) as a note with its title and body, for
[collected material](domain.md#collected-material) worth keeping rather than
acting on. A destination picker lists the Brain's areas and projects, starting
on its inbox area, so **b b** files there. **Someday** (**s**) files into the
someday area in one press. See [Route to Brain](requirements.md#route-to-brain).

### Defer

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#inbox-item]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.DeferAndResurfaceTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests.Deferring_with_a_date_moves_the_row_to_the_deferred_slice_and_counts_it_there, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeInboxWiringTests.Every_opening_of_the_inbox_runs_the_resurface_sweep]
```

Put an item aside with an optional **Review on** date. It leaves the Inbox for
the side menu's **Deferred** row and keeps its list, then
[comes back unprocessed on its own](domain.invariants.md#invariant-a-deferred-item-resurfaces)
through the [resurface sweep](domain.md#resurface-sweep). **Return to inbox**
brings it back sooner.

### Archive

```meta
type: sub-feature
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.InboxItemTests.A_routed_item_cannot_be_archived]
```

Dismiss items that are not actionable while keeping them findable.
[A routed item stays routed](domain.invariants.md#invariant-a-routed-item-is-never-archived),
because routing is the terminal outcome. Archiving a
[replica-backed item](domain.md#replica-backed-item) tells the phone to stop
offering it.

### Delete

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#delete, .devbook/domain/inbox/features.md#archive, .devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.DeleteItemTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests]
```

Remove an item for good, such as a mis-capture or an archive being cleared out.
The detail asks first and says which this is, because archive keeps an item
findable and delete keeps nothing.
[The phone hears about a deleted capture](requirements.md#requirement-the-phone-hears-about-a-deleted-capture),
and the item's downloaded files go with it unless a task holds them.

### Work the queue over MCP

```meta
type: sub-feature
depends-on: [.devbook/domain/inbox/features.md#archive]
related: [.devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/inbox/features.md#capture-attachments, .devbook/domain/inbox/requirements.md#capture-to-inbox-over-mcp, .devbook/arc42/adr/0100-inbox-capture-and-clarify.md]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.Mcp.InboxToolsTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxMcpToolsOverSqliteTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.HomeInboxWiringTests.An_item_captured_and_archived_over_mcp_reaches_the_open_inbox_without_moving_the_selection, unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxDesktopStateTests.A_write_outside_the_pane_is_announced_only_while_a_loaded_state_listens, unit:dotnet:Backlog.Desktop.UI.UnitTests.SurfaceWindowTests.An_inbox_capture_made_outside_the_window_reloads_its_inbox]
```

An assistant can list, read, archive and capture Inbox items over MCP without
opening the pane: it files captures elsewhere, such as conference notes into
the Brain, or captures an action it hears so it reaches clarify. Archive and
capture take the acts of [Archive](#archive) and [Add by hand](#add-by-hand),
and an open Inbox shows the change at once.

## Queue health

```meta
type: feature
related: [.devbook/domain/insights/features.md#personal-productivity-dashboard]
```

Track unprocessed count and oldest item age, surface items unprocessed for too
long, and raise configurable alerts when the queue exceeds a threshold.

### Queue health bar

```meta
type: sub-feature
related: [.devbook/domain/inbox/requirements.md#queue-health, .devbook/domain/insights/features.md#personal-productivity-dashboard, .devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.InboxPaneTests, unit:dotnet:Backlog.Modules.Brain.UnitTests.InboxBrainTargetTests]
```

The foot of the side menu counts what waits unprocessed and
[splits it by age](requirements.md#requirement-the-bar-splits-the-whole-unprocessed-queue-by-age),
whichever list is open, so the reader sees how far behind the queue is.
[The Brain's inbox area is counted beside it](requirements.md#requirement-the-brains-inbox-area-is-counted-beside-the-inbox),
and pressing that line opens the Brain there.

## Notes

```meta
type: feature
related: [.devbook/domain/inbox/domain.md#note, .devbook/domain/inbox/domain.md#content-kind, .devbook/arc42/06-runtime-view.md#mobile-note-sync, .devbook/domain/capture/features.md#talk-note, .devbook/domain/inbox/features.md#route-to-brain, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
```

**A note on the phone**

How a note saves on the phone
([Notes on the phone](features.md#notes-on-the-phone)).

```mermaid
stateDiagram-v2
    state "Saving..." as Saving
    state "Waiting to sync" as Waiting
    [*] --> Empty : the editor is set to Note or Meeting
    Empty --> [*] : left empty, nothing is made
    Empty --> Saving : the first save with something in it creates the note
    Saving --> Waiting : the outbox still holds the note
    Saving --> Saved : the outbox has sent it
    Waiting --> Saved : the outbox sends it
    Saved --> Saving : another edit
    Waiting --> Saving : another edit
    Saved --> Removed : the desktop archived or deleted it, seen on the next pull
    Removed --> [*]
```

- A note is kept on the phone first, so it saves with no signal.

Keep and edit [notes](domain.md#note) on the phone and the desktop. Every note
reaches the phone, whichever device made it, and an edit on either side reaches
the other; the later edit wins. A [meeting](domain.md#meeting) is a note in all
of this. An Inbox note waits for triage, and
[Route to Brain](#route-to-brain) turns it into a Brain note.

### Notes on the phone

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#note, .devbook/domain/inbox/domain.md#meeting, .devbook/arc42/06-runtime-view.md#mobile-note-sync, .devbook/domain/inbox/requirements.md#notes-on-the-phone, .devbook/design/interaction-guidelines.md#phone-inbox]
```

The phone Inbox shows today: the journal field at the top, then
[one stream](requirements.md#requirement-the-phone-inbox-shows-today-as-one-stream)
of today's journal lines, this phone's captures, and the notes and meetings that
changed today. [Kind chips](requirements.md#requirement-kind-chips-narrow-the-phone-inbox)
narrow it. The field's expand control opens the editor, whose
[type switch](requirements.md#requirement-the-editors-type-switch-says-what-the-words-become)
makes the words a journal line, a capture, a note or a meeting.

### Journal on the phone

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#journal, .devbook/domain/brain/features.md#journal, .devbook/arc42/adr/0088-what-rides-the-task-feed.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/arc42/06-runtime-view.md#mobile-note-sync, .devbook/domain/inbox/requirements.md#journal-on-the-phone]
```

Jot a timed line on the phone, with no title and no decision. The phone keeps
one [journal](domain.md#journal) item per day, and the desktop appends each new
line to the Brain's day file ([Journal](../brain/features.md#journal))
[once](requirements.md#requirement-each-journal-line-reaches-the-days-file-once-as-the-phones).
Lines are written and read at the top of the phone Inbox, and a journal item
[skips the desktop Inbox](requirements.md#requirement-a-journal-never-waits-in-the-desktop-inbox).

### Share to journal

```meta
type: sub-feature
related: [.devbook/domain/inbox/features.md#journal-on-the-phone, .devbook/domain/inbox/features.md#capture-attachments, .devbook/domain/inbox/requirements.md#journal-on-the-phone]
tests: [unit:dotnet:Backlog.Mobile.UI.UnitTests.JournalShareTargetTests]
```

The phone's share sheet offers **Journal** beside **Backlog**, so text, a link
or a photo shared from another app becomes
[a line in today's journal](requirements.md#requirement-a-share-through-journal-is-a-line-in-todays-journal)
without opening the field. It saves on the phone first and waits for a signal,
and a share it [keeps nothing of says why](requirements.md#requirement-a-share-the-journal-cannot-keep-says-why).

### Journal widget

```meta
type: sub-feature
related: [.devbook/domain/inbox/features.md#journal-on-the-phone, .devbook/domain/inbox/requirements.md#journal-on-the-phone]
tests: [unit:dotnet:Backlog.Mobile.UI.UnitTests.JournalWidgetRequestTests]
```

An Android home-screen **Journal** widget reading **What's happening?**
[opens the Inbox journal field](requirements.md#requirement-the-journal-widget-opens-the-inbox-journal-field)
from any tab or a closed app, so a line is one tap away.

### Notes on the desktop

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#note, .devbook/domain/inbox/domain.md#meeting, .devbook/domain/inbox/features.md#filter-by-content-kind, .devbook/domain/inbox/requirements.md#notes-on-the-desktop]
```

A note or meeting shows on its row with a mark of its own, and the Notes and
Meetings chips filter it like any kind. **Edit note** changes its title and
body in the detail, and [the edit reaches the phone](requirements.md#requirement-a-desktop-edit-to-a-note-reaches-the-phone).
Routing leaves it on the phone, and
[archiving removes it there](requirements.md#requirement-an-archived-note-leaves-the-phone).
An event's note chip opens it here.

### Triage stays on the desktop

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#triage, .devbook/domain/capture/features.md#offline-first-sync, .devbook/domain/inbox/requirements.md#triage-stays-on-the-desktop]
```

[The phone offers no triage](requirements.md#requirement-the-phone-offers-no-triage), notes,
meetings and journal lines included. Of the other captures, the
phone's Inbox shows only those the phone made itself, each with its sync state,
until the desktop decides them. Until then the phone may
[edit or delete](#edit-and-delete-a-capture-on-the-phone) each one. The desktop
decides what an item becomes, because the backlog and the repositories are there.

### Edit and delete a capture on the phone

```meta
type: sub-feature
related: [.devbook/domain/inbox/features.md#triage-stays-on-the-desktop, .devbook/domain/capture/features.md#offline-first-sync, .devbook/arc42/06-runtime-view.md#mobile-capture-and-sync, .devbook/domain/inbox/requirements.md#edit-and-delete-a-capture-on-the-phone]
```

The phone's capture sheet offers **Edit** and **Delete** on every capture its
Inbox lists, until the desktop decides it. An edit
[is kept without a save button](requirements.md#requirement-an-edit-on-the-phone-is-kept-without-a-save-button)
and [reaches the open item](requirements.md#requirement-a-phone-edit-to-a-capture-reaches-the-open-item);
a delete asks first and
[archives the open item](requirements.md#requirement-a-phone-delete-archives-the-open-item).

### Meetings

```meta
type: sub-feature
related: [.devbook/domain/inbox/domain.md#meeting, .devbook/domain/capture/features.md#meeting-recording, .devbook/domain/inbox/requirements.md#meetings-on-the-phone]
```

A [meeting](domain.md#meeting) starts in the phone's editor: the reader picks
the Meeting type and presses **Record**
([A meeting is started from the editor](requirements.md#requirement-a-meeting-is-started-from-the-editor)),
then types notes beside the [recording](../capture/features.md#meeting-recording).
The desktop shows it with the meeting mark and keeps the recording untranscribed:
[Transcribe is disabled](requirements.md#requirement-each-recording-row-shows-transcribe-disabled)
with the reason "No transcription service is set up".
