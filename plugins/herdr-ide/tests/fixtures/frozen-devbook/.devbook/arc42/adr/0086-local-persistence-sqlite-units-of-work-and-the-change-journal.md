# ADR 0086: Local persistence: SQLite, units of work and the change journal

```meta
date: 2026-12-24
related: [".devbook/arc42/adr/guidelines/0005-persistence.md", ".devbook/arc42/adr/guidelines/0007-application-layer.md", ".devbook/arc42/adr/guidelines/0008-messaging.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0096-entry-text-import-and-the-roadmap.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0079-domain-rules-are-named-return-result-and-are-proved-by-knockout-tests.md", ".devbook/arc42/tdr/0027-the-backups-sha-lookup-sends-the-default-media-type.md", ".devbook/arc42/02-constraints.md#technical-constraints", ".devbook/arc42/07-deployment-view.md", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync", ".devbook/arc42/11-risks-and-technical-debt.md#architectural-risks", ".devbook/design/interaction-guidelines.md#undo-and-history", ".devbook/domain/work/domain.task.md#task", ".devbook/domain/work/features.task.md#backup-to-a-repository", ".devbook/tech/shared.md#sqlite"]
c4: [backlog.taskStore, backlog.desktop.persistence]
c4-touches: [backlog.desktop, backlog.desktop.mcp, backlog.desktop.work, backlog.mobile, backlog.cloud, backlog.cloudDb, github]
```

One SQLite database, `backlog.db`, is the canonical local store, written with hand-written SQL
and no EF Core. It changes by additive, idempotent setup. A command is one transaction, filed
under one change set of a journal a person can restore from. A backup is a copy of the
file committed to a GitHub repository.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`. A **local** decision: it applies
inherited ADR 0005 to a client app and keeps the differences it names. Every bare ADR number
below means the local one.

Built: the store (§1 to §4), the unit of work (§5 and §8), the domain events and their outbox (§6),
the journal (§7 to §13) and the backup (§14). Not built yet:

| Section | Today | Plan step |
| --- | --- | --- |
| §5 | A sync pull is no unit of work: each document it applies commits alone and raises no domain event, because a pulled capture downloads its attachments inside the page. A command marked `[OutsideUnitOfWork]` commits each write alone. Two kinds of marked command stay beyond what §5 allows: Notifications' writes, which commit under the gate that lets the first valid reply win, and the Sessions tools' writes, which commit in their stores' own transactions | No step yet |
| §6 | The goal, the plan, the task, the Inbox item, the knowledge event, the event series and the notification raise domain events; every other write is announced by a change signal its module raises after the save (ADR 0085 §8). No handler is `[Durable]`, so no host keeps an outbox table | Which aggregates raise events is settled ([ADR 0085, Status](0085-solution-structure-modules-use-case-files-and-contracts.md#status)); no step yet for the outbox |
| §11 | Deleting an inbox item removes its attachment files at once | No step yet |
| §12 | Only a goal is saved over the version it was read at; a task refuses on its `updated_at`, and every other aggregate keeps the save it had | `Goal` stays the only immutable aggregate ([ADR 0085, Status](0085-solution-structure-modules-use-case-files-and-contracts.md#status)); no step yet for the others' version check |

## Proposed

```meta
```

**The candidate choice: the backup copy also leaves out `claude_api_requests`,** the request log
of ADR 0093 §9. The backup worker empties that table in its temporary copy beside the journal's
tables, then runs `VACUUM`, before it reads the bytes. The live database keeps every row. The
standing choice in §14 names the journal alone.

**A standing ceiling: the copy stays under GitHub's 100 MiB file limit.** GitHub blocks a larger
file, and the Contents API serves none above 100 MB
([Get repository content](https://docs.github.com/en/rest/repos/contents?apiVersion=2022-11-28#get-repository-content)).
A table that grows with use and holds only this machine's records stays out of the copy, unless a
decision record keeps it in and shows its size against the limit.

**Why.** The 2026-11-25 measurement found a copy of 83.1 MiB with the journal already out. About
80 MiB of it was the request log, which grows about 1.93 MiB a day and is never pruned. At that
rate the copy passes 100 MiB within about nine days, and GitHub then refuses every backup.

| Choice | Copy after 90 more days | Copy after 365 more days |
| --- | --- | --- |
| Standing: the request log travels | about 257 MiB | about 788 MiB |
| A. Keep 90 days of rows | about 177 MiB | about 177 MiB |
| A. Keep 50 days of rows | about 100 MiB, at the limit | about 100 MiB, at the limit |
| **C. Leave the table out (proposed)** | **about 3.1 MiB** | **about 3.1 MiB** |

**What C gives up.** The request log is lost with the machine. It is cost history, not backlog
data. On this machine nothing changes. After a restore from a backup:

| Consumer | Window it reads | After a restore |
| --- | --- | --- |
| Session page costs | Any session, any age | Estimate for sessions before the restore |
| Run and stage costs, Delivery economics | 30 or 90 days, and earlier runs for baselines | Estimate for runs before the restore |
| Share of the week, weekly limit | 35 days | Counts only requests since the restore, until 35 days pass |
| `list_run_usage`, `weekly-cost-analysis` | 7 days by default, up to 366 | Estimate for runs before the restore |

**Considered and lost.**

- **A. Retention in the live table.** The copy stays under the limit only for about 50 days of
  rows. The consumers read up to 366, so GitHub's limit would set the window, not the reports.
- **B. Roll-up: raw rows for some days, then totals.** The raw rows face the same arithmetic, and
  run spans need per-request timestamps that daily totals lose.

## Context

```meta
```

This record merges ADR 0003 (SQLite is the canonical store), 0006 (additive setup), 0010 (backup),
0064 (no EF Core and no outbox) and 0071 (the change journal), and adds the unit of work and the
domain events of the solution refactor.

**Backlog is mostly a client app.** The store is a file on the person's desktop, opened inside a
MAUI process, so no host can run a migration before it. The modules share one process, and
between devices the replica carries each change (ADR 0087). The cloud holds whole Cosmos
documents per kind, with nothing relational in them.

**A command is not one transaction today.** Each repository opens its own connection, so a
command that saves twice can stop halfway. A reaction to a change runs after the commit, from an
in-process signal, and is lost if the app stops in between.

**An agent's mistake had to be reversible.** An agent writes through the MCP server inside the
desktop app (ADR 0093 §1), and a write replaces the row. An AI-applied change MUST be undoable like
any other edit ([Undo and History](../../design/interaction-guidelines.md#undo-and-history)).

## Decision

```meta
```

### 1. One database is canonical; Markdown is content

```meta
```

`backlog.db` is the one canonical local store. A task's content stays Markdown, as a text column:
Markdown is no storage format, and it is still the published language of ADR 0096. A content
column round-trips byte for byte.

Work, Inbox, Events, Notifications and Sessions keep their tables in this file. Each module owns
its tables, and no other module's code touches them.

Not everything is a row. Workspace settings, feature flags, devbook subject states and remarks
stay files, and `mcp-audit.db` is a file of its own.

### 2. The shape of a table and a value

```meta
```

- **An aggregate is read and written whole.** A field that ordering or filtering runs on is a
  real column. An owned collection is JSON text, because nothing queries into it.
- **An enum is stored as its wire token,** such as `in_progress`, never as an ordinal. An ordinal
  changes meaning when somebody inserts a member. Where the entry text has a spelling for a value,
  the store uses the same helper, so the two cannot drift apart.
- **A wall-clock moment has no offset.** `remind_at` is the person's local intent.

### 3. Hand-written SQLite, without EF Core

```meta
```

SQLite is read and written with `Microsoft.Data.Sqlite` and hand-written SQL, and Cosmos with
`Microsoft.Azure.Cosmos`. This is a deliberate difference from inherited ADR 0005.

- A module's repositories, read ports, mappings and setup DDL sit in the module, as
  [ADR 0085 §8](0085-solution-structure-modules-use-case-files-and-contracts.md#8-storage-and-adapters-sit-in-their-module)
  says.
- `Backlog.Infrastructure.Sqlite` and `Backlog.Infrastructure.Cosmos` hold only what knows no
  context: the connection, the setup runner, the change journal, the Cosmos client.
- There is no migration-runner resource. The desktop and the phone bring their own file up to
  date (§4), and Bicep declares the Cosmos containers (ADR 0087 §4).

### 4. The schema changes by additive, idempotent setup

```meta
```

Each owner of tables declares its whole setup as one `SqliteSchemaDefinition`, in three parts that
run in order:

1. **The DDL:** `IF NOT EXISTS` tables and indexes.
2. **The columns** added after their table already had rows.
3. **The statements that need those columns:** seeds, rewrites of a retired value, indexes.

`schema_stamps` keeps one row per owner with a SHA-256 fingerprint of all three parts. An open
runs the setup only when the row is missing or differs, and writes the stamp last. A setup that
fails halfway therefore runs again. The stamp says that a setup ran, never which step, so it is
no version number.

**At start a background runner sets up every registered owner,** the journal first, in one fixed
order. Each store still sets up its own tables on open, so nothing waits for the runner.

**What is allowed:**

| Shape | Why it is safe |
| --- | --- |
| **Create a table or an index** with `IF NOT EXISTS` | A file full of data gains it and loses nothing |
| **Add a column,** nullable or `NOT NULL` with a constant default | No existing value is read, moved or destroyed |
| **Seed a new column** with `UPDATE ... WHERE <column> IS NULL` | Writes only where there was nothing |
| **Rewrite a retired value** with `UPDATE ... WHERE <column> = '<retired>'` | The code that understood the value is gone, and it matches nothing once it has run |
| **Rename a table** by copying its rows once into the new one | The old table stays in the file, unread |

Every statement is idempotent by construction and carries a comment that says which shape it is.

**A default is right when one constant is true of every older row:** `'[]'` for a list, `0` for a
flag. Where the true value differs per row, the column is nullable and seeded, as
`tasks.updated_at` is from `created_at`. A column that ships with its table may be `NOT NULL`
without a default, because no row was ever without it.

**What is forbidden is everything else:** dropping or renaming a column, narrowing a type,
splitting or merging columns, changing a primary key, overwriting a value the previous version
wrote on purpose.

**The boundary.** The first change that is not additive needs a versioned mechanism, and a decision
that replaces this section. That mechanism needs a stored schema version, an ordered list of named
steps, a record of which ran, an answer for an older build that opens a newer file, and a backup
before the first destructive statement.

### 5. One unit of work per command

```meta
```

A command runs on one connection and in one transaction. The handler pipeline opens it and
commits it ([ADR 0085 §12](0085-solution-structure-modules-use-case-files-and-contracts.md#12-the-handler-pipeline)).

- **Repositories enlist.** While a unit of work is current, none opens a connection or a
  transaction of its own.
- **A dependency-injection scope does not open it.** A Blazor circuit's scope outlives a command.
- **No remote call and no file write runs inside it.**
- **A query opens none.** It projects columns into its response through a read port.

**How it is built.** `SqliteUnitOfWork` in `Backlog.Infrastructure.Sqlite` holds one connection to
`backlog.db` and one transaction. The first store that opens the file while it is current opens the
connection, and the first write begins the transaction, so the reads and any call before it take no
write lock. Every store that opens the file through `SqliteSchema.OpenAsync` is handed that
connection: the stores of Work, Inbox, Events, Notifications and Sessions, the change restore and
the document journal. A store left on a connection of its own would wait on the unit of work's write
lock. `TrackedAggregates` records the tasks, inbox items, knowledge events and notifications a
command wrote, the goals Work's `GoalChanges` saved or deleted and the plan Work's `PlanWrites` saved, with the
instance whose events §6 drains.

- **After the commit.** A change signal is queued with `UnitOfWork.AfterCommit` and runs once
  the commit lands. A write that cannot join and may follow the
  commit, such as one to `devbook.db`, goes through `UnitOfWork.AfterCommitAsync`, which runs it in
  order after the commit and tries it three times; no command makes such a write today. A write whose
  failure must stop the command, such as a Brain note, comes first instead, in a command outside a unit
  of work, tried as often through `UnitOfWork.RetriedAsync`. A rollback drops the queue.
- **Outside, by name.** A command carries `[OutsideUnitOfWork(reason)]`, and each of its writes
  commits alone, when its handler
  - calls out or writes a file between its writes,
  - writes to a store that is not `backlog.db`, or
  - sends other commands, each of which runs in its own unit of work.
- **Inherited ADR 0007 differs.** It has each command handler save its own unit of work, and rejects a
  pipeline step that opens it. The pipeline keeps doing it here, so no handler can forget to save.

### 6. Domain events

```meta
```

An aggregate raises a typed domain event (ADR 0079 §9), and events stay in the process. The
pipeline hands them to their handlers before the commit, inside the command's transaction. So a
reaction commits with the command, or neither does.

**An outbox is only for a `[Durable]` handler:** a reaction that must not be lost and cannot run
inside the transaction, such as a remote call. Its record is written in the command's transaction,
and it runs after the commit, at least once, so the handler is idempotent.

There are no integration events and there is no broker between modules. Between devices the replica
and the phone's write outbox carry the change (ADR 0087). `DeviceOutbox` on the phone is not the
outbox of this section.

**How it is built.** The events step of the pipeline (ADR 0085 §12) sits inside the unit of work.
Once the handler answers anything but a `Failure`, it drains `DequeueEvents()` from every aggregate
the command tracked with `UnitOfWork.Track(aggregate, kind, id)`, and hands each event to its
`IDomainEventHandler<T>`s, registered with `AddEventHandlers`.

- **A refusal rolls back.** A handler's `Failure` becomes the command's, so the unit of work rolls
  back, and with it the outbox rows and everything queued with `UnitOfWork.AfterCommit`.
- **A reaction that tells a screen** queues its notice with `UnitOfWork.AfterCommit`, so the screen
  reads the committed state.
- **A command in no unit of work** (a host without one, or `[OutsideUnitOfWork]`) still has its
  events handled, after its writes.
- **A `[Durable]` handler** is not run but written as a row of `outbox` in `backlog.db`, through the
  shared `OutboxWriter` of `Backlog.Infrastructure.Sqlite`, in the command's transaction. Once the
  command commits it wakes the `OutboxDispatcher` through a channel. The dispatcher runs each
  durable handler's rows oldest first, in a scope of its own and no unit of work. It deletes a
  handled row and retries a failed one after 2, 4, 8 … seconds. After ten attempts it keeps the row,
  with its error and no due time, for a person. The table is created by the first write or the
  dispatcher's first look, so a host with no durable handler has none. Each head starts the
  dispatcher with its other workers, since the MAUI head has no generic host.

**The goal is the pilot.** `Goal` raises one `GoalChanged` per save, a deletion included. Two
handlers replace every listener of the retired `GoalSaved` signal: `AnnounceGoalChange` raises the
`GoalChangeNotice` the goal screens re-read on, and `ForwardGoalChangeToSync` tells the sync loop,
each after the commit. A pulled goal is written verbatim, never through the aggregate. It raises
no event and is never pushed back, and the screens hear it through the notice. A goal is immutable
(ADR 0079 §10), so `GoalChanges` tracks the version it saved, and a version built from another
carries that one's events: `TrackedAggregates` hands each event on once, compared by reference,
however many tracked versions carry it.

**The plan follows.** `RoadmapPlan` raises one `PlanChanged` per save, at most one while one is
pending, and only for a behaviour that changed it. `PlanWrites` tracks the plan only when it saves,
and its two handlers replace the plan's retired change signal as the goal's did: `AnnouncePlanChange`
raises the `IPlanChangeNotice` the plan's readers re-read on, and `ForwardPlanChangeToSync` tells the
sync loop. A pulled plan raises the notice alone.

**The task follows too.** `TaskItem` raises `TaskStatusChanged` when its status moves, and one
`TaskChanged` per save for any other change, unless an event is already pending.
`SqliteTaskRepository` tracks the task once the row is written. Four handlers replace
the listeners of the retired task change signal. Each hears both events and acts once per command,
after the commit:

- `AnnounceTaskChange` raises the `ITaskChangeNotice` the Tasks pane, the Calendar and Events re-read
  on.
- `ForwardTaskChangeToSync` wakes the sync loop.
- `AnnounceRoadmapWorkChange` redraws the Roadmap band.
- `SweepFinishedSessionRequests` closes the session requests whose work is finished.

**A pulled task raises nothing.** `LoadStamps`, the last step of reading a task from a row or from a
replica document, takes back the events the reading raised. So a pulled copy is never pushed back,
and no listener hears it. That was the meaning of the signal's `Suppress()`.

**Two task writes run in no command:** the next occurrence a pulled tick spawns, and a restore from
the change journal. Both are this machine's own writes, so `WriteOutsideCommand` hands their events
on once the write ends.

**Pushing a task is not `[Durable]`.** The handler sends nothing; it only wakes the loop. Every cycle,
at start and on its timer too, pushes each task changed since the push watermark this device keeps on
disk. A wake lost in a crash delays the push and loses no change. A durable push would have to send
the task from the outbox itself, beside the batches and the watermark the exchange already keeps
(ADR 0087): a second delivery path for the same guarantee.

An aggregate that raises no event yet keeps its change signal.

### 7. The change journal

```meta
```

**The rows stay the truth; a journal beside them keeps what each change set replaced.** Two tables
in `backlog.db` are shared by every context, because one change set can span several:

- **`change_sets`:** id; actor kind `person`, `agent`, `sync`, `system` or unknown; the MCP
  caller; session id; the correlation id of its first MCP call; label; start time; the change set
  that undid it.
- **`revisions`:** sequence; change set; document kind; document id; the document before the
  change set touched it, or null when the change set created it; the `updated_at` the change set
  left; time.

```mermaid
flowchart LR
    W["Any writer<br/>app, sync, sqlite3"] -->|"one transaction"| R["journalled row"]
    C["journal_context<br/>names the change set"] -.-> T
    R -->|"trigger"| T["revisions<br/>document before"]
    T --> S["change_sets<br/>actor, session, label"]
```

**SQLite triggers write the revisions,** so a write from any process is caught, an agent running
`sqlite3` included. A write that names no change set is recorded under an unknown writer. Repeated
saves in one change set leave one revision per document.

- **Journalled rows:** tasks, the plan, goals, impediments, inbox items with their hard deletes,
  and knowledge events.
- **Journalled files:** devbook subject states and remarks record the prior document through a
  journal port before the file is written, and withdraw it when the write fails.

**There is no event sourcing.** A task edit is one whole-text save with no verb in it. Sync never
moves a document backwards, so rewinding a stream would never reach another device. The need is
"take back that run, keep what I did since", which replay does not answer.

### 8. The change set is the unit of work's transaction

```meta
```

**One command is one commit, under one change set.** The unit of work of §5 names the current change set
in `journal_context` inside its transaction and empties it before the commit. `ChangeSetTransaction`
on the unit of work's connection joins that transaction and leaves the commit to it, so a rolled-back
command leaves no change set. A command that runs inside an open change set joins it, so a gesture or an agent's run of several commands stays one
change set over several commits.

**The actor and the change set of an MCP write:**

- The actor is the principal ADR 0093 §14 names on every call: the grant by name and id, or
  `unauthenticated` under ADR 0093 §13.
- Every write tool takes an optional `sessionId`.
- Writes join one change set per caller and session within 30 minutes of the previous write. The
  same session id from another caller opens a set of its own. A write without a session id joins
  its caller's set.
- `mark_session_request` and `start_run` keep their own `sessionId`, the started session and the
  run's session, and join the change set of the session they name.
- Each change set keeps the correlation id of its first call, so it can be read beside the MCP
  audit log. That log stays in its own file for 30 days.

Other entry points open their own: a gesture in a pane is `person`, an applied sync page is
`sync`, and work nobody asked for, such as the roadmap's keep-up, is `system`. A worker starts
detached from the change set of whoever woke it.

### 9. A restore is a later save the person makes

```meta
```

Restoring a change set walks its revisions newest first:

- **A document whose `updated_at` still matches** what the change set left is saved again with its
  prior content, stamped now. What the change set created is taken back
  as the table below says.
- **A document whose `updated_at` no longer matches is a conflict the person decides.**
- **The restore is a change set of its own,** and the undone one records it.

| Created by the change set | On restore |
| --- | --- |
| A task, a goal or a remark | Tombstoned, so the deletion syncs |
| A knowledge event | Removed |
| A devbook subject's first state | Dropped on this device only, because its wire has no tombstone |
| An impediment, the roadmap plan or an inbox item | Stays |

A restore is never a rewind, so it reaches other devices through ordinary sync.

### 10. Agents list and propose; the person restores

```meta
```

| Tool | Scope |
| --- | --- |
| `list_change_sets` | `work:read` |
| `propose_restore` | `work:write` |

A proposal only asks. Restoring is the person's action in the app. Both tools join the scope table
of ADR 0093 §11.

### 11. The journal is local, kept 90 days, and left out of the backup

```meta
```

- **It is local to the device that took the write** and is not replicated.
- **Revisions are kept 90 days by default.** The Storage page sets 30, 90 or 365 days, and one
  action clears the history.
- **A hard-deleted inbox item keeps its attachment files** until the journal prunes the revision
  that holds its before-image. Restoring the delete brings them back, and pruning removes them.
- **The backup leaves it out** (§14). After a restore from a backup the tables and triggers are
  there and empty, and no earlier change set can be listed or restored.

### 12. A checkpoint, and a stale save is refused

```meta
```

- **A checkpoint copy of the database is taken before an agent's first write,** with the files the
  journal does not cover: the settings files of §13, `mcp-grants.json`, the subject states and the
  remarks. At most one is taken every 30 minutes, and the newest 10 are kept.
- **A task save, delete or reorder refuses a write based on an older `updated_at`** as
  `tasks.stale_write`, so two sessions cannot silently overwrite each other.
- **A goal is saved over the version it was read at.** `work_goal` keeps a `version` beside the
  document, since the document travels; every write of the row, a pulled copy and a tombstone
  included, moves it on, and a save while the row holds another version writes nothing and is
  refused as `work.goal.changed-since-read`. A restore writes the journalled columns back and leaves
  the version as it is.
- **MCP write tools on an existing entry take an optional `expectedUpdatedAt`,** the `updatedAt`
  that `read_item` answered, so a write built on an older read is refused too.

### 13. Outside the journal

```meta
```

- **GitHub pull requests.** GitHub keeps their history, and the person reverts there.
- **The Brain folder,** including the links the app writes into its notes (ADR 0092 §11). Its files fit
  git better than a table.
- **The settings that ride the task feed** (ADR 0088), beyond the
  checkpoint.

### 14. A backup is the database committed to a repository

```meta
```

**A backup is one consistent copy of `backlog.db`, committed to a GitHub repository the person
names, at `backlog/backlog.db` on its default branch.** Every backup replaces that file, and the
repository's history holds the earlier ones.

- **The database and only the database.** What sits beside it is the app's own bookkeeping, or the
  person's own files.
- **Taken through SQLite's backup API,** never by reading the file. In WAL mode a raw read misses
  the newest writes.
- **The copy leaves the change journal out.** The worker empties `revisions` and `change_sets` in
  its temporary copy and runs `VACUUM` before it reads the bytes. The live database keeps both.
- **An unchanged database makes no commit.** The worker compares git's blob id of the copy with
  the one GitHub holds.
- **One way.** Nothing in the app reads the repository back. Restoring is a file copy the person
  makes by hand.
- **Scheduled in local time:** off, daily or weekly, with a button for now. A slot that passed while
  the app was closed is taken shortly after the next start.
- **The credential** is the one the app already resolves for that repository.

## Why

```meta
```

- **One file holds the truth,** so no two files can disagree about a task, and moving a backlog is
  one file to copy.
- **The setup is safe by construction.** It cannot express a destructive change, which is what
  inherited ADR 0005 forbids at start-up.
- **A command that stops halfway leaves nothing behind,** and a reaction cannot be lost between a
  commit and its signal.
- **An agent's run can be taken back without losing later edits.** The conflict check names every
  document edited since.

## Rejected

```meta
```

- **EF Core.** Every store and every existing file would be rewritten in place. Its migrations
  assume a runner the client does not have, and its start-up and trimming cost lands on Android.
- **A versioned migration framework now.** It is machinery for a change nobody has needed. §4 says
  what brings it in.
- **`PRAGMA user_version` for the stamp.** One number would answer for every owner's schema.
- **An outbox for every event, or integration events.** No second process sits between the modules,
  and the replica already gives at-least-once delivery between devices.
- **Full event sourcing, or a domain-event log for restoring.** §7, and restoring would need inverse
  logic per event type.
- **Recording revisions in the repositories.** It would miss a write from any other process.
- **A checkpoint alone.** It restores the whole file or nothing.
- **Letting an agent restore its own run.** An agent proposes; the person confirms.
- **A shorter retention to fit the journal in the backup.** 30 days at the typical rate is about
  116 MiB, still past GitHub's limit.
- **A backup as an export in the entry text grammar.** It carries no Inbox table, no plan and no
  timestamps, so a restore would lose what a backup exists to keep.
- **Date-stamped backup files or a branch of their own.** One path with history is the same set of
  copies, named by git, where the person can see it.
- **The sync replica as the backup.** A replica is a live copy that comes back; a backup is not.

## Consequences

```meta
```

- **A task is not readable outside the app** without a SQLite browser. The app owns the editing.
- **A database is a bad file to keep in a cloud-synced folder.** A conflicted copy cannot be merged.
- **Every query is hand-written SQL** that a storage test covers.
- **An older build that opens a newer file is undefined.** It ignores columns it does not know, so
  it can bring back a deleted task. It can also leave rows a seed was meant to repair. The versioned
  mechanism of §4 is where that gets fixed.
- **Two builds with different definitions on one file** rerun the setup each time they alternate.
  That costs time only.
- **No test checks that a setup statement is one of the allowed shapes.** A reviewer does.
- **A slow event handler lengthens the command's write lock,** because it runs inside the
  transaction.
- **Deleted text is retained** until its revision is pruned, and old revisions keep old payloads.
- **A restore works only on the device that took the write,** and can overwrite an unsynced edit on
  another device.
- **The backup is bounded by GitHub's limit.** The Backup card warns above 80 MiB encoded, a copy of
  about 60 MiB.
- **The backup's `sha` lookup rests on undocumented behaviour** for a file above 1 MB.
  [TDR 0027](../tdr/0027-the-backups-sha-lookup-sends-the-default-media-type.md) records the debt.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-24 | §5: a Brain note is written before the database write that depends on it, not after the commit. | A person decided it: a note that fails after the commit leaves a record of a note that does not exist (ADR 0085 §12). |
| 2026-12-23 | §5 widened: `[OutsideUnitOfWork]` also covers a command whose store is not `backlog.db` and one that sends other commands. The pipeline keeps saving the unit of work, not the handler. Status §6 and §12 follow ADR 0085. | A person decided both on [PR #2806](https://github.com/JSdotNet/Backlog/pull/2806): the code already marks those commands, and a handler cannot forget a save it does not make. |
| 2026-12-23 | Status §5 names the kinds of command marked `[OutsideUnitOfWork]`, two of them beyond what §5 allows, where it counted seven commands. §5 names its difference from inherited ADR 0007. Inherited ADRs are cited by their new numbers. No decision changes. | Plan `backlog-solution-refactor`, entry `reimport-renumbered-guidelines`: the module steps marked the commands, and app-defaults changed and renumbered its records. |
| 2026-12-23 | Status: the §6 and §12 rows point at ADR 0085's Proposed, since `r12-immutable-goal` landed and no step follows it. No decision changes. | Plan `backlog-solution-refactor`, entry `adr-0085-status-current`. |
| 2026-12-23 | §6: the task raises `TaskChanged` and `TaskStatusChanged`, which replace `ITaskChangeSignal` and its `Suppress()`. Pushing a task stays without `[Durable]`: the push watermark already keeps what a lost wake misses. | Plan `backlog-solution-refactor`, entry `task-domain-events` (proposal R11). |
| 2026-12-21 | Status §6: the Inbox item raises `InboxItemChanged`, whose handler raises `IInboxChangeNotice` after the commit, in place of `IInboxChangeSignal`. | Plan `backlog-solution-refactor`, entry `wave3-inbox` (proposal R11). |
| 2026-12-21 | §6: the plan raises `PlanChanged`, which replaces its change signal, and its handlers announce and push it after the commit, as the goal's do. A command that begins its own unit of work under one marked `[OutsideUnitOfWork]` drains its own events. | Plan `backlog-solution-refactor`, entry `wave3-work-plans-goals` (proposal R11). |
| 2026-12-21 | §6: the goal is immutable, and `TrackedAggregates` hands each event on once however many tracked versions carry it. §12: a goal is saved over the version it was read at, kept in `work_goal.version`. | Plan `backlog-solution-refactor`, entry `r12-immutable-goal` (proposal R12). |
| 2026-12-21 | §6 built: the pipeline's events step drains the tracked aggregates' events inside the unit of work, a `[Durable]` handler's row goes into `outbox` through `OutboxWriter` and the `OutboxDispatcher` runs it after the commit. The goal is the pilot: `GoalChanged` replaces the `GoalSaved` signal, and a pulled goal raises nothing. §5's `TrackedAggregates` records goals. | Plan `backlog-solution-refactor`, entry `r11-domain-events` (proposal R11). |
| 2026-12-21 | §5 and §8 built: `SqliteUnitOfWork` holds one connection and one transaction per command, every store opening `backlog.db` joins it, and `ChangeSetTransaction` is its transaction. Change signals run after the commit. The sync pull stays outside, recorded in the Status table. | Plan `backlog-solution-refactor`, entry `r26-unit-of-work` (proposal R26). |
| 2026-12-21 | Status: §6's change signals are raised by their modules after the save, no longer by a storage adapter, so only `r11-domain-events` is left for §6. | Plan `backlog-solution-refactor`, entry `r6-signals-in-module`. |
| 2026-12-20 | One record for local persistence, merging ADRs 0003, 0006, 0010, 0064 and 0071. New: one unit of work per command, domain events handled inside it, an outbox only for `[Durable]` handlers, and the change set as the unit of work's transaction. The events and their outbox narrow 0064 §4. | Plan `backlog-solution-refactor`, after the inherited ADRs were imported again on 2026-12-20. |
| 2026-12-10 | Proposed: the backup copy also leaves out `claude_api_requests`. | The request log was about 80 of the copy's 83.1 MiB. |
| 2026-12-02 | Data access moved from the infrastructure projects to adapters per module. | Infrastructure is organised by technology. |
| 2026-11-30 | A hard-deleted inbox item keeps its attachment files until its revision is pruned. Not built. | A restored item without its attachments is half restored. |
| 2026-11-27 | Every gesture, worker and write tool names its change set. A restore counts a failed write apart from a kept one. Inbox hard deletes are journalled. | The end-to-end validation, kept under `.qa-workspace/evidence/qa-change-journal-13/`, found writes under an unknown writer. |
| 2026-11-25 | The backup leaves the journal out, reversing the first choice. Measured: a copy of 87,158,784 bytes (83.1 MiB) before the journal, of which `claude_api_requests` about 80 MiB at 1.93 MiB a day; with 90 days of journal at 215 revisions a day, 176.7 MiB. | GitHub blocks a file over 100 MiB. |
| 2026-11-25 | No EF Core, no migration runner and no outbox between modules (was ADR 0064). | The difference from inherited ADR 0005 had no local decision. |
| 2026-11-24 | The change journal, its restore and the stale-save refusal (was ADR 0071). | An agent's write could not be taken back. |
| 2026-10-13 | The setup runs once per definition, stamped by fingerprint. An added column may be `NOT NULL` with a constant default. | Running it on every open slowed each one, and five columns already had a default. |
| 2026-09-16 | A backup is the database committed to a repository (was ADR 0010). | The backlog had no copy anywhere but the machine. |
| 2026-08-20 | One SQLite database replaces one Markdown file per task (was ADR 0003), and additive setup is its migration mechanism (was ADR 0006). | Three files disagreed about the same task. |
| 2026-08-03 | Markdown with YAML frontmatter, one file per task, is the canonical format. | A task was a document a person might open in an editor. |
