# ADR 0089: Devbook knowledge: where it is read from, indexed and annotated

```meta
date: 2026-12-20
related: [".devbook/arc42/02-constraints.md#technical-constraints", ".devbook/arc42/02-constraints.md#devbook-folders", ".devbook/arc42/05-building-block-view.md#cloud-service", ".devbook/arc42/07-deployment-view.md#local-deployment-desktop", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync", ".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md", ".devbook/arc42/adr/0091-chapter-diagrams-are-mermaid-drawn-on-demand.md", ".devbook/domain/devbook/context.md", ".devbook/domain/devbook/context.md#devbook-status", ".devbook/domain/devbook/domain.md#remark", ".devbook/domain/devbook/domain.md#review-folder", ".devbook/domain/devbook/domain.md#subject-kind", ".devbook/domain/devbook/domain.invariants.md#invariant-leaving-a-decision-step-withdraws-the-decisions-above-it", ".devbook/domain/devbook/features.md#a-devbook-that-stays-current", ".devbook/domain/devbook/features.md#remarks-on-a-chapter", ".devbook/domain/devbook/features.md#rendered-devbook-documents", ".devbook/domain/devbook/features.md#repository-devbook-areas", ".devbook/domain/devbook/features.md#review-folders", ".devbook/domain/devbook/requirements.md#repository-devbook-areas", ".devbook/domain/devbook/requirements.md#requirement-a-review-folder-is-a-path-inside-the-repository", ".devbook/domain/devbook/requirements.md#requirement-decision-state-is-shown-beside-the-status", ".devbook/domain/repositories/features.md#repository-devbook-folder-settings", ".devbook/domain/repositories/requirements.md#requirement-remarks-are-not-written-into-an-archived-devbook", ".devbook/domain/repositories/requirements.md#requirement-subject-state-is-not-set-on-an-archived-devbook", ".devbook/domain/sync/context.md", ".devbook/tech/shared.md#sqlite", ".devbook/tech/tooling.md#devbook-database-writer", ".devbook/tech/tooling.md#devbook-meta-generator"]
c4: [backlog.desktop.devbook]
c4-touches: [backlog.desktop.repositories, backlog.desktop.shell, backlog.desktop.mcp, backlog.desktop.sync, backlog.mobile, backlog.ide, github]
```

A devbook's Markdown is canonical. Backlog reads it from a clone or from a cached snapshot of a
branch, and builds an index of it in the app's own storage. What a person or a workflow adds to a
chapter, a remark or a state, is kept in Backlog's stores and never written into the repository.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built, except that no screen sets a
decision record's state yet (§12). The branch snapshot (§3) and the subject state (§9 to §15) were
still proposed in the records they come from, and this record takes them over as built.

A **local** decision. Every bare ADR number below means the local one. It answers two of devbook's
contracts, `devbook.decision@1` and `devbook.chapter.fingerprint@1`.

## Context

```meta
```

This record merges ADR 0004 (the generated database), 0008 (the branch snapshot), 0015 (the
database in app storage), 0016 (the devbook convention), 0044 (the subject state) and 0077 (the
review folders).

**A derived file in git costs every branch.** The graph and the outline were once twelve committed
JSON files, about 1.8 MB, and two branches that changed different chapters collided on them. A
build output inside a repository is a cost even when it is ignored: a repository Backlog does not
own has no ignore line for it.

**Many repositories are only read.** Cloning one to consult its domain model is a cost paid per
machine, with no edit to show for it.

**Some repositories publish Markdown for others.** The defaults in `JSdotNet/app-defaults` are not
its devbook, and a person still wants to read and remark on them.

**Workflow state moves on another schedule than content.** devbook's contract says a branch's
devbook is true of that branch's code. A committed review state put a branch ahead of or behind its
own decisions, and no state could be set on a branch nobody had cloned.

## Decision

```meta
```

```mermaid
flowchart LR
    Clone["Local clone<br/>editable"] --> Source["Folder source"]
    Branch["Branch on GitHub"] -->|"index, then files on demand"| Snapshot[("Snapshot<br/>read-only")]
    Snapshot --> Source
    Source --> Panels["Devbook panels<br/>and MCP tools"]
    Source -->|"background build"| Db[("devbook.db<br/>per repository path")]
    Db -->|"current"| Panels
    Own[("Remarks and subject states<br/>Backlog's own stores")] <--> Panels
    Own <-->|"sync"| Other["The person's other desktops"]
```

### 1. The Markdown is canonical and the index is derived

```meta
```

| Authored, committed in the repository | Derived, in the devbook database | The person's, in Backlog's stores |
| --- | --- | --- |
| The chapters and their `meta` blocks | The reference graph and the reading outline | Remarks (ADR 0087 §8) |
| The C4 workspace | The chapter text, its hashes and the full-text index | Subject state (§9) |
| The `*.demo.html` click demos | Which page and which `demo` field each demo belongs to | Sync directions (§9) |

**Nothing derived is committed,** and no reader treats the index as authoritative. Nothing the
person adds goes into the database either, because it is rebuilt whole from the Markdown.

### 2. The folders follow the devbook convention, and names give the order

```meta
```

A repository's devbook sits under `.devbook/<name>`. The product also reads a root-level `.<name>`
as the legacy layout. Why this repository follows the convention is
[a constraint](../02-constraints.md#devbook-folders).

- **The reading order is derived** from `index: root`, the folder's conventional root document and
  the numbers in filenames. A `_reading-order.json` is ignored in any repository.
- **`devbook-derived` is not adopted**, and nothing under `_meta/` is committed here.
- **The installed generator is never edited.** `tools/devbook/` imports what
  `.devbook/_tools/devbook-meta/` exports.
- **The root-level `.backlog` has no successor.** `DevbookFolder.Backlog` stays in the code, because
  a person's settings store it.
- **A root-level key is an identifier, not a path.** `.arc42` is how a section and a stored
  remark are keyed, whichever layout the files are in.

### 3. A devbook is read from a clone or from a branch snapshot

```meta
```

The choice is made per repository. **Only a clone of an active repository is editable** (ADR 0102
§4). On a snapshot the panels offer no editor, no rating selector and no folder launcher, and the
writers refuse if reached anyway.

- **The default protects an existing install.** A repository with a clone and no stored preference
  reads the clone. With no clone it reads the default branch, or the branch chosen for it.
- **The branch is shared, and the choice of source is the machine's.** Which branch holds a
  repository's devbook is true on every device. Whether there is a clone to read is not.
- **A snapshot is an index plus the files fetched so far.** The index lists every path of one
  commit, in one call. The listing fetches any committed `_meta/index.json`, and an area's files are
  fetched when its panel first opens. Per branch, the cache holds `snapshot.json`, `index.json`, `fetched.json` and `tree/`. A file
  under `tree/` is always the indexed commit's version of that path.
- **Resolution never waits on the network.** The first resolve of an unfetched branch starts the
  download and answers "fetching". A snapshot on disk is served at once, and its branch head is
  re-read at most every ten minutes. A failed fetch leaves what was there.
- **A reader says what it needs.** It awaits `PrepareListingAsync` or `PrepareContentAsync` on the
  folder port and then walks a real directory. Both do nothing for a clone.
- **The branch list loads once per app session,** in the background, when the pane opens. It is
  bounded by two minutes and 1000 branches, and only "Refresh branches" asks again.
- **A clone is fetched to learn whether it is behind, never pulled** without a press, because a
  pull touches a working tree somebody may be editing.
- **The cache is `devbook-cache` under the storage folder,** or the folder named in Settings. It is
  safe to delete, and it is not backed up.

### 4. Review folders are read-only areas beside the sections

```meta
```

A repository may list **review folders**: folders inside it and outside its devbook, shown for
reading and remarks.

- **The list is shared.** It rides the registry row as `reviewFolders` (ADR 0088 §6), because a
  repository-relative path means the same on every device. The sections list stays on the machine,
  because a section may name an absolute path. What a listed path may be is
  [a requirement](../../domain/devbook/requirements.md#requirement-a-review-folder-is-a-path-inside-the-repository).
- **Each folder is a plain tab,** keyed `review/<path>`. It resolves as a section does, from the
  clone or the snapshot, and it is never editable. No area convention applies to it.
- **The database does not index it,** so search, the Domain view and the C4 view do not reach it.
- **MCP reads it.** `devbook_read_chapter` admits a Markdown path under a listed folder, and
  `devbook_list_contexts` lists each folder, marked as one.

### 5. One file has one key, and the sections win

```meta
```

`DevbookChapterKey.Canonical` turns a path into the one key remarks are kept under.

```mermaid
flowchart TD
    P[Repository-relative path] -->|a section claims it| S[Key under the section's conventional prefix]
    P -->|only a review folder holds it| R[Key is the path as spelled]
    S --> M[Remarks under the key]
    R --> M
    S --> K{Directly in adr/ or tdr/?}
    R --> K
    K -->|yes| D[State, keyed by the repository path]
    K -->|no| N[No state]
```

A file that a section and a review folder both show has one set of remarks and one state, from
either tab. `DevbookSubjects.Classify` alone decides what is a record. An index file is none, and
neither is anything in `adr/guidelines/`.

### 6. One database per repository path, in the app's storage

```meta
```

```text
<devbook cache folder>/_databases/<name>-<hash>/devbook.db
```

`<hash>` is the first 12 hexadecimal characters of the SHA-256 of the normalized repository root.

- **The path is the key,** not the remote. Two worktrees have two sets of files, so each has its
  own database. A snapshot's `tree/` is a path like any other, so a branch nobody cloned has search.
- **A scope is `WHERE folder = …`,** not another file, so adopting a folder adds rows and nothing
  else. Documents are addressed by path, because not every scope is a devbook folder.
- **Search is full-text (FTS5) alone.** No embedding is computed or stored (ADR 0095 §1).
- **A database left inside a repository is never opened,** and the app deletes nothing in a working
  tree it does not own.

### 7. The app builds the database, and the Node writer is its reference

```meta
```

The desktop builds it in C#, into a temporary file it renames into place. Readers open it
read-only, so "absent" stays a state of its own and never becomes "present and empty".

- **The schema is one text,** `tools/devbook/devbook-schema.sql`, which both writers load. Any
  change a reader could notice bumps its version.
- **`tools/devbook/build-database.mjs` is the reference.** CI runs it with `--check`, and
  `DevbookBuilderParityTests` builds this repository's `.devbook/` both ways and compares the
  tables, `meta` and `problem` apart. A devbook release that changes the parse fails that test, and
  the C# builder follows in the same pull request.
- **Validation is not ported.** The builder records what it could not read or place. A broken
  reference is the devbook checker's to report.
- **What other contexts read is published** in `Backlog.Modules.Devbook.Contracts`, under
  `Database/` (ADR 0085 §5): the reader, its rows and the refresher port.

### 8. A refresh is never a precondition, and every reader degrades to the Markdown

```meta
```

**The check runs when a repository is read,** in the background, at most once per ten seconds per
repository, and never at startup. It compares the recorded size and time of each file with the disk,
and rebuilds whole when anything differs. The app's own write rebuilds nothing: an edited file is
drifted, so it is read from its Markdown until the next check. Only the Brain's folder is watched
(ADR 0092 §4).

| State | What the reader does |
| --- | --- |
| The database is current for this file | Serves from the database |
| This file has drifted | Reads this file's Markdown |
| The schema version is not recognised | Ignores the database, as if it were absent |
| The database is absent, locked or unreadable | Reads the folder's committed `_meta/*.json` where it has one, else the Markdown |
| The atlas, and there is neither a database nor a `_meta/graph.json` | **Says the index is absent** |
| A search, and there is no database | **Says search is unavailable** |

The last two rows are the exceptions. Browsing touches the few files on screen, while scanning the
corpus for a map or a query is a hang, not a fallback.

### 9. A subject's workflow state lives in Backlog's own store

```meta
```

A devbook **subject** is the only thing that has a workflow state:

| Subject | States | Keyed by |
| --- | --- | --- |
| Change proposal | `draft`, `approved`, `accepted` | The change's folder name |
| Decision record | `proposed`, `decided`, `declined` | The record's path and its pull request |
| Debt record | `identified`, `planned`, `in-progress`, `resolved` | The record's path |

- **The store is a file per repository,** in `devbook-subjects/` under the storage folder, so a
  moved storage folder takes it along.
- **`DevbookSubjectRules` holds the rules once,** and every store applies them. A refusal writes
  nothing. Setting a proposal to `draft` withdraws both decisions, and approving again withdraws
  the acceptance.
- **The host stamps who and when.** A caller never passes either. The import (§15) is the one
  exception.
- **The same file keeps the sync direction map,** one direction per stated block address. The
  nearest statement wins, over the unit, its page, its context and its folder, else `report`.
  `list_sync_directions` answers it. Directions a clone's Markdown still
  states are imported once, never from a snapshot. The map does not replicate, because the sweep
  that reads it runs on the machine that keeps it.

### 10. A proposal's decisions hold for one fingerprint

```meta
```

Approval and acceptance carry the fingerprint of the change they were given on, computed from its
proposal and its deltas. Acceptance stands on an approval at the same fingerprint. When the change
moves on, the approval has lapsed and the person is asked again.

```mermaid
stateDiagram-v2
    [*] --> draft: set to draft
    [*] --> approved: approve
    draft --> approved: approve
    approved --> accepted: accept, same fingerprint
    accepted --> approved: approve again, acceptance withdrawn
    approved --> draft: set to draft, both withdrawn
    accepted --> draft: set to draft, both withdrawn
```

`ChapterFingerprintVectorTests` holds the computation to every case of devbook's shared vector.

### 11. No workflow state is written into a chapter

```meta
```

**A rating is content and stays in the file.** `DevbookMarkdownRatingWriter` writes `rating` in
`tech/` and `ai/`, and refuses every other folder. A `status` from a repository that has not
migrated is still read, and the writer renames it to `rating`.

An authored `status` in `arc42/`, `domain/` or `design/` still shows, as a read-only badge.

### 12. The panels show a record's state, and set a debt record's

```meta
```

With the [`devbook-status`](../../domain/devbook/context.md#devbook-status) flag on, the
architecture surface and a review folder's panel show a record's state, who set it and when.

- **A debt record's state is picked there,** on a branch snapshot too, because the pick changes no
  file.
- **A decision record's state is read-only there.** It shows the state last set for that path, under
  any pull request. No screen sets one today: it arrives by import (§15) or from another device.
- **An archived repository offers no pick** (ADR 0102 §2).

### 13. Over MCP an agent reads, and only the person decides

```meta
```

The decision group answers the read and note half of `devbook.decision@1`. The tools are listed
whatever the feature flags say.

- **`devbook_set_state` takes `draft` alone,** and only for a proposal. Every other state answers
  `bad-state`. Approve and Accept are buttons on the Proposals tab of the Instructions area (ADR
  0093 §18).
- **A note is a remark** on the default branch (ADR 0087 §8), and a reply is folded into its body.
  Nothing writes an `annotation` fence.
- **`devbook_remove_resolved_notes` removes resolved notes** and leaves the open ones.
- **An open question blocks a decision.** Approve and Accept refuse `open-question` while a question
  note stands under `openspec/changes/<name>/`.
- **An agent's write is stamped `agent via MCP`,** so a record never names the person for what an
  agent did.
- **The Brain has no workflow state,** and an archived repository reads but refuses every write.

### 14. The state replicates through a container of its own

```meta
```

Subject state follows the pipeline of remarks (ADR 0087 §8) through `devbookSubjects`, with three
differences:

| | Remarks | Subject state |
| --- | --- | --- |
| Id | Fresh per remark | A digest of the repository alias and the subject's key, the same on every device |
| Precedence | The later stamp, and a tombstone wins a tie | The strictly later stamp wins whole, and a tie changes nothing |
| Deletion | A tombstone that expires | None, so the container has no TTL |

It runs as a loop of its own behind the `sync` flag, so one exchange failing does not stop another.
A service without the route reads as not served yet, not as an error.

### 15. The default branch's states and notes are imported once

```meta
```

For a repository whose Markdown still carries workflow state, `DevbookImportWorker` reads the
default branch once and writes what it finds into the subject and remark stores.

| Read from the default branch | Becomes |
| --- | --- |
| A proposal's status, approval and acceptance | Its state, with the authored who, when and fingerprint |
| A decision record at `proposed` | A `proposed` state, keyed by the pull request that added the file |
| A debt record's `status` | The record's state |
| An open `annotation` fence | A remark of the fence's kind |

- **It never replaces a state.** `ImportIfAbsent` writes only where the store holds none.
- **Once per repository and workspace.** A ledger in `devbook-imports/` marks a repository when its
  import ran to the end, so a failed lookup is tried again. A
  proposed record that no pull request added is reported and passed over.
- **The Brain and an archived repository are skipped,** and nothing is written into a repository.

## Why

```meta
```

- **SQLite because the app already has it.** It gives a narrow read and full-text search in one
  disposable file (ADR 0086 §1).
- **A second parser, held by a test,** costs this repository's tests. Starting Node from the desktop
  would cost every user a runtime dependency, on Android too.
- **The old reader is the fallback.** Reading the Markdown needs no index, so correctness never
  rests on a build that ran.
- **A snapshot cannot disagree with a clone.** It is a verbatim copy of a named commit, and it
  records which one.
- **A remark or a state is the person's data.** It has to be writable where the Markdown is not, and
  it has to reach the person's other desktops.

## Rejected

```meta
```

| Alternative | Why not |
| --- | --- |
| Commit the derived indexes, or a database | Every chapter change conflicts, over text nobody authored. |
| Keep the database beside the folders | It is generated state in a repository that may not be ours, and a snapshot could never have one. |
| A vector index for search by meaning | Backlog calls no hosted model (ADR 0095 §1). |
| Read each file over the API when it is opened | Every reader would become asynchronous, need the network and spend rate limit. |
| Download the branch as one archive | It carried the whole repository to draw a menu. |
| Edit a snapshot and push | The app would take on branches, conflicts and review, which a clone and an editor do better. |
| A review folder as another section, or in the repository's `config.json` | A section carries area conventions, and which folders a person reviews is the person's setting. |
| A key namespace of its own for review folders | A file that a section also holds would have two keys and split remarks. |
| Workflow state in the chapter, or in the devbook database | A snapshot cannot be written, and the database is rebuilt whole. |
| Subject state as a table in `backlog.db` | That file belongs to other contexts. |
| Subject state in the `annotations` container | A remark is deleted by a tombstone that expires, and a state never is. |

## Consequences

```meta
```

- **Two implementations of one parse.** The parity test is what notices a difference, and it needs
  Node wherever the .NET tests run.
- **Two ways to read a chapter,** the database and the Markdown, both of which have to stay correct.
- **A repository read from a branch needs the network** to list it and to open each area the first
  time. What has been opened reads offline.
- **Nothing prunes the cache.** A moved clone, a removed worktree and an abandoned branch leave a
  folder behind.
- **A private repository needs an account the app can use.** There is no anonymous read of a public
  one either.
- **An older build narrows a review folder list.** Its next registry write drops `reviewFolders`.
- **Backlog's state and another tool's may differ.** devbook's contract allows it, and a skill names
  the host that answered.
- **Remarks, states and directions are not in the backup** (ADR 0086 §14). They travel with a moved
  storage folder, and remarks and states also through sync.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | §4 names the MCP tools by their new names, `devbook_read_chapter` and `devbook_list_contexts` (ADR 0085 §4). | The tools were renamed for the devbook. |
| 2026-12-20 | One record for devbook knowledge, merging ADRs 0004, 0008, 0015, 0016, 0044 and 0077. | Plan `backlog-solution-refactor`. |
| 2026-12-15 | The semantic search tier is dropped. | Backlog calls no hosted model (ADR 0095 §1). |
| 2026-12-07 | Review folders (was ADR 0077). | A repository's published Markdown was reviewed by posing as its devbook. |
| 2026-11-11 | Only the person approves and accepts; MCP sets `draft` alone. | An agent could approve its own change under the person's name (ADR 0093 §18). |
| 2026-11-02 | The one-time import, the note tools and the sync direction map. | The Markdown's existing states and notes had to arrive in Backlog's stores. |
| 2026-10-30 | A subject's state leaves the chapter for Backlog's own store (was ADR 0044). | devbook's contract took workflow state out of the Markdown. |
| 2026-09-26 | The folders move under `.devbook/` and the reading order is derived (was ADR 0016). | The devbook checker supports only that layout. |
| 2026-09-25 | The database moves to the app's storage and the app builds it (was ADR 0015). | Nothing built it where the app needed it. |
| 2026-09-15 | The branch snapshot becomes lazy and refreshes itself. | The archive carried the whole repository, and a branch looked empty until somebody pressed a button. |
| 2026-09-15 | A devbook may be read from a branch snapshot (was ADR 0008). | Registering a repository bought nothing until it was cloned. |
| 2026-08-27 | One generated database holds the derived layer (was ADR 0004). | Committed indexes collided on every branch. |
