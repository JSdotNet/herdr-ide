# Devbook

```meta
index: root
type: context
c4: [backlog.desktop.devbook]
related: [.devbook/arc42/05-building-block-view.md#desktop-app, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md, .devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md, .devbook/domain/devbook/features.md#c4-zoom-navigation, .devbook/arc42/02-constraints.md#technical-constraints, .devbook/domain/devbook/features.md#repository-devbook-areas]
code: [src/Modules/Devbook]
```

Devbook reads the devbook folders a repository carries beside its code: their
Markdown and `meta` blocks in place. It builds their database, renders their
chapters and searches them. It supplies the same machinery to the
[Brain](../brain/context.md), the person's own devbook-shaped folder and a
bounded context of its own (local ADR 0092 §7).

Inside the boundary:

- reading a repository's devbook folders in place;
- the devbook database and its builder;
- the chapter viewer and the Devbook pane;
- the reader's [remarks](domain.md#remark) on chapters;
- the [workflow state](domain.md#subject-state) of a change proposal, a decision
  record and a debt record;
- the planning fields every devbook chapter may carry;
- instruction review;
- retrieval across every devbook the app reads.

Outside it:

- a repository's folders themselves, which the repository owns and edits elsewhere;
- the Brain's notes, areas, conventions, capture and links, which the
  [Brain](../brain/context.md) owns and reads through this context's machinery;
- the [Lobes atlas](../brain/features.md#lobes-atlas), which the Brain owns and
  the pane's **Atlas** button opens while its `atlas-lobes` flag is on: it reads
  every registered repository's devbook database through this context's reader;
- the header scope that picks between the Brain and the repositories, which the
  desktop shell owns and this context only follows;
- the work items a chapter links to, which [Work](../work/domain.task.md#task) answers;
- gathering chapters under planned work, which
  [Work](../work/domain.plan.md#roadmap-item) answers.

The Devbook component of the desktop app reads a repository's devbook folders,
from a clone or a branch snapshot, and draws their chapters in the Devbook pane. It
owns the devbook database the app builds in its own storage (local ADR 0089 §6) and
the C4 zoom surface over `workspace.dsl` (local ADR 0090 §1). Where the folders are on
disk is answered by its own `DevbookFolderSource`, over clones and branch
snapshots. A record's workflow state lives in Backlog's subject store (local ADR 0089 §9). Chapter 05's
[Desktop App](../../arc42/05-building-block-view.md#desktop-app) section describes the
database tables and the Brain's use of the same builder.

**Devbook Database**

- **Markdown is canonical and the layer over it is generated.** All of these are derived:
  - the graph between chapters;
  - the resolved reading outline;
  - the retrieval indexes;
  - the diagram artifact index;
  - the click demo index;
  - the C4 nodes and edges.

  Nothing derived is authoritative, and nothing authored lives only in the derived layer.
- **One generated SQLite database per repository path, in the app's storage.** It
  sits at `_databases/<name>-<hash>/devbook.db` under the devbook cache folder the
  branch snapshots use, keyed by the repository root's absolute path. It is
  outside every repository, so nothing about it is committed or needs ignoring,
  and a repository the app reads is left as it was found. It is per path, so two
  worktrees of one repository, and a branch snapshot, each get their own.
- **The authored half stays text.** The Structurizr C4 workspace is committed and
  reviewed in diffs. It is `workspace.dsl` in the arc42 folder, with any files it
  includes from its `c4/` folder.
  Only what a generator produces goes into the database.
  - Diagrams are mermaid fences in the chapters. Archify is retired (local ADR 0091 §2),
    so no specification or rendered page sits beside them.
  - The reading order is not authored either. Both writers derive it the way the
    devbook generator does, from `index: root`, the folder's convention root and the
    numbers in filenames (local ADR 0089 §2).
  - The C4 workspace's derived half is its graph. Both writers add an `element` node per
    element and a `view` node per view, with `contains` and `relationship` edges, plus
    `embeds`, `c4` and `c4-touches` edges.
  - The app draws each view from the DSL on demand, so no rendering of it is stored.
- **Structural and full-text only.** The database is deterministic and builds
  offline. Search is full-text; no chapter is embedded and no model is called
  (local ADR 0089 §6).
- **The app builds it.** A C# builder beside the reader parses the folders the
  way the devbook generator does and writes every table; the reader stays
  read-only. `tools/devbook/build-database.mjs` remains as CI's build check. It is
  also the reference a comparison test holds the C# builder to, row for row, on
  this repository's own corpus, which keeps the two parsers in step. A chapter the
  app has just edited is still treated as drifted, and served from its markdown
  until the next check rebuilds.

  The writers differ on purpose in one place. A Brain kept in OneDrive's Files
  On-Demand is all reparse-point placeholders: the C# builder indexes a cloud-only
  file by its name alone, unread, and the Node writer skips every reparse point, as
  the generator's walk does. Matching it would mean changing the generator, which
  `devbook:update` owns, and opening a placeholder downloads it. The parity test's
  Brain fixture is plain files, where the two agree. A devbook release that changes
  the parse fails the parity test, and the pull request taking it ports the change.
- **Refresh is an optimisation, never a precondition.** The app's own write
  triggers nothing. A background check runs when a repository's database is first
  asked for, and again after a quiet interval. It stats each file against its row
  and rebuilds the whole database when anything differs, and the read that
  triggered it never waits. **Nothing runs on startup** for a repository. A watcher
  for repositories and an idle pass for repositories nobody has opened remain
  unbuilt optimisations.

The Brain is the one folder that is watched, because its notes change from outside
the app through the folder's own sync:

```mermaid
stateDiagram-v2
    [*] --> Watching: App starts and asks for the first check
    [*] --> Polling: Folder missing at start
    Polling --> Watching: Folder appears (looked for every 30 s)
    Watching --> Settling: A note changes
    Settling --> Settling: Another change within 10 s
    Settling --> Watching: 10 s quiet, one check, rebuild, open pane reloads
    Watching --> Watching: Setting names another folder (the watch moves)
    Watching --> [*]: Setting cleared
```

- **The Brain is built the same way, under its own convention** (local ADR
  0092 §1). Its database sits under `_databases/`, keyed by the Brain folder's
  absolute path. Nothing derived is written into the folder, which is often
  synced. Its folders are the areas its `CONVENTIONS.md` declares, then every
  other top folder holding a note, minus the folders it lists under `Ignore`.
- **A OneDrive placeholder is indexed by its name.** While its content is still in
  the cloud it is not opened, since opening it would download it. Once the sync
  client hydrates it, the changed attributes make the database stale, and the next
  build reads the note's `meta` and text.

A reader degrades in defined steps rather than on or off:

```mermaid
flowchart TB
    Read["A reader asks for a chapter"] --> Db{"Database present,\nreadable, unlocked?"}
    Db -->|no| Md["Read the markdown"]
    Db -->|yes| Schema{"Schema version\nrecognised?"}
    Schema -->|"no: ignore the database"| Md
    Schema -->|yes| Row{"File matches\nits row?"}
    Row -->|yes| Current["Serve the current row"]
    Row -->|"no: drifted"| Md
```

- **Browsing always works.** Every failed step ends in the markdown.
- **Search is the one exception.** Without an index it is unavailable and says so,
  because scanning the corpus per query is a hang, not a fallback.
- **One artifact, every channel.** Desktop, mobile and the IDE extensions read the
  same schema rather than each carrying its own markdown parser.

**Reading the chapters**

- **The C4 surface reads the chapter files' own metadata**, never the database or a
  file beside the model (local ADR 0090 §2): which element a record names, a TDR's
  severity, which ADR supersedes which, and which code a component maps to. Each
  load checks the files the model was read from, so a pull or an editor's change is
  read on the next load; a change to chapters alone keeps the parsed workspace and
  its layout.
- **A journey's run** is fetched from the evidence branch only when a run or a
  screenshot is shown, so opening the pane never waits on GitHub. Without one it is
  read at `<scenarios file without .md>/<journey>/run.json`. Run versions 3 (names
  the journey), 2 (names a pre-scenarios journey page) and 1 (spec-manager's older
  format, proving no signature) are read; the scenario register only at schema 2,
  any other read as none. Staleness is worked out on read by signing each journey
  the way devbook does, never stored.
- **Click demos are indexed beside the chapters**: `demo.html` pairs with the
  boundary document, `<page>.demo.html` with its page, and each `demo` field points
  into one. A demo has no place in the reading order and is not searched. An
  assistant reading a page is told its demos by path and place, never their HTML.
- **A branch review is held for the session only**: read from GitHub, nothing
  cloned, written to disk or prepared.
- **A cross-reference into the backlog folder** reads with that folder's own status
  vocabulary, though the folder is not an area.

## Devbook editing

```meta
type: feature-flag
key: devbook-editing
default: off
related: [".devbook/domain/devbook/features.md#rendered-devbook-documents", ".devbook/domain/brain/requirements.md#requirement-a-brain-note-is-always-editable"]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookScopeViewerSwitchesTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookPanelsViewerSwitchesTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.AppFeatureSettingsStoreTests.The_devbook_viewer_switches_are_released_product_areas_that_start_off]
```

Turning it on offers Edit in the header of a repository devbook file, in the
architecture, domain, design, AI adoption and instruction areas. Edit swaps the
rendered chapter for its editor. Off, a chapter reads only and its header shows
no Edit control. Turning it off while an editor is open saves what was typed,
then closes the editor.

A Brain note is outside the switch: it is
[always editable](../brain/requirements.md#requirement-a-brain-note-is-always-editable),
whatever the switch says. The switch is therefore the repository viewer's, not
Devbook-wide.

The `devbook-editing` flag is released and off by default while the owner weighs
removing repository editing altogether. It is retired either way: the key goes when Edit is
removed, or when Edit stays and is simply there. It has its own key, apart from
[Devbook status](#devbook-status), because the two may be kept or removed
separately. The scope service answers whether Edit is offered, and each panel
follows a change live, with no restart.

## Devbook status

```meta
type: feature-flag
key: devbook-status
default: off
related: [".devbook/domain/devbook/features.md#rendered-devbook-documents", ".devbook/domain/devbook/requirements.md#requirement-decision-state-is-shown-beside-the-status", ".devbook/domain/devbook/requirements.md#requirement-a-records-state-is-shown-from-the-apps-store", ".devbook/design/content-editing.md#knowledge-metadata-blocks"]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookScopeViewerSwitchesTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookPanelsViewerSwitchesTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.DevbookPaneBrainStatusSwitchTests, unit:dotnet:Backlog.UI.Components.UnitTests.MetadataStatusHiddenTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.AppFeatureSettingsStoreTests.The_devbook_viewer_switches_are_released_product_areas_that_start_off, unit:dotnet:Backlog.Desktop.UI.UnitTests.Arc42DevbookPanelTests.With_the_status_display_off_no_record_state_is_drawn]
```

Turning it on shows the status every devbook file and chapter
states. That is the selector or badge beside the file's name and each heading, and
the decision state that qualifies it. It covers every area, the technology
ratings and Brain notes included. It also shows the workflow state the app keeps
for a decision or debt record ([Subject State](domain.md#subject-state)), with who
set it and when.

Off, no status, decision state or record state is drawn there,
and neither are the findings about them. A record's state is still kept, and an
assistant can still read and set it over MCP. A chapter's other fields, such
as `related`, are still drawn, and so is a unit's sync direction, which the app
keeps in its direction map. A heading over an otherwise empty `meta` fence still
renders.

The flag switches the file and chapter surfaces only. The AI loop's usage pills
and the atlas badges read a chapter's status as a summary shown elsewhere, and are
not behind it.

The `devbook-status` flag is released and off by default while the owner weighs
removing the status display, and is retired when that is decided. It has its own key, apart from
[Devbook editing](#devbook-editing), because a status is read where the reader
cannot change it, so it can stay or go apart from Edit. Each panel follows a
change live, with no restart.

## Instruction optimization

```meta
type: feature-flag
key: instruction-optimization
related: [".devbook/domain/devbook/features.md#instruction-optimization"]
```

The `instruction-optimization` flag is reserved for the instruction review of the
same name. It is not in the
feature catalog yet: no code checks the key, so there is no default and nothing to
switch. The chapter exists so the feature has its gate before it is built. When the review ships, the key lands in `DevbookFeatures` and in the
catalog, and this chapter gains its `default`.

## New domain view

```meta
type: feature-flag
key: devbook-domain-view
default: off
related: [".devbook/domain/devbook/features.md#domain-view-by-unit", ".devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md"]
```

The switch is retired. The Domain area of the Devbook is the
[Domain view by unit](features.md#domain-view-by-unit) for everyone: the menu lists a
bounded context's files as units, and each row opens a page drawn for the kind of
file it is (local ADR 0090 §4). The key is no longer in the feature catalog in
`AppFeatures.cs`, and a `features.json` that still names it reads and saves without
it. The chapter stays so the references to the switch keep resolving.

The plan has built every page: the Context map, a context's page with its
neighbours and its **Overview**, Domain, Features, Requirements, Model, Flow, and
any other file as written. The pages carry the Brain notes and tasks that link to
each, and a **Demo** option in the view switch for each click demo.

Model opens on **Diagram**, headed by the root's name. It draws each `classDiagram`
of the model file as the aggregate's consistency boundary. The root card sits in the
middle of the band with its key fields and a link to Fields, and its composed parts
form a tree joined to it above and below. Outside the band stands one card per type
the root names by id: the class a dashed line reaches, or the aggregate or entity
chapter whose alias or heading the id attribute spells.
The context's domain-service chapters sit below it, and a class no
aggregate holds is a card outside every boundary. A diagram that does not parse
or has no aggregate root is drawn with mermaid as before.

**Fields** lists each class's attributes grouped by kind, with the model's
relationship notes beneath and how each domain service runs, read from its chapter's
invocation semantics. **Events** reads each `domain-event` chapter as a contract:
what raises it, who consumes it, its payload and its published-language rules, and
whether the chapters say it is emitted or only documented.

On Domain, an unsplit `domain.md` offers its units in a chapter bar, and a split
file opens on its one aggregate. An aggregate reads as **About** beside **Always
true**, which reads its rules from the invariants file beside the page; see
[Domain view by unit](features.md#domain-view-by-unit).

The Domain page draws each lifecycle and process a unit's chapter opens with in
the lifecycle's own style, and the Domain page's Glossary lists the context's terms and model chapters A to Z.

## Behaviour view

```meta
type: feature-flag
key: behaviour-view
default: on
related: [".devbook/domain/devbook/features.md#behaviour-view", ".devbook/domain/devbook/requirements.md#requirement-the-flag-off-keeps-the-features-and-requirements-rows"]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.AppFeatureSettingsStoreTests.The_behaviour_view_is_a_beta_product_area_that_starts_on, unit:dotnet:Backlog.Desktop.UI.UnitTests.AppFeatureSettingsStoreTests.Features_are_listed_in_settings_order]
```

Turning it on replaces a context's Features and Requirements rows in the Domain
area's menu with one Behaviour row, between Actors and Skills. Its page reads the
context's features, requirements and journeys as one graph; see
[Behaviour view](features.md#behaviour-view). A reference to a features or
requirements file then opens that page on the node it names. Off, the menu lists
Features and Requirements as before.

It ships on and marked `BETA`. For one release it is the way back: switched off, the
menu lists the two pages the graph replaces. Only the Domain area's menu and its
pages read it. The menu is drawn again when it changes, with no restart. The flag
is retired after that release.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2).

Each tool is the nested `Tool` of a use-case file at the module's root (local ADR 0085 §6), listed in one of three groups of `DevbookMcpTools`:

- `Devbook`: `devbook_list_contexts`, `devbook_list_chapters`, `devbook_read_chapter`, `list_annotations` and `resolve_annotation` (`ListContexts`, `ListChapters`, `ReadChapter`, `ListAnnotations`, `ResolveAnnotation`). The [Brain](../brain/context.md#over-mcp) is a scope on them, `#brain`, not a second group. The first three also answer to the names they had before, `list_knowledge_contexts`, `list_knowledge_chapters` and `read_knowledge_chapter`, which `tools/list` leaves out (local ADR 0085 §4).
- `Decisions`: `devbook_get_state`, `devbook_set_state`, `devbook_list_notes`, `devbook_post_note`, `devbook_resolve_note` and `devbook_remove_resolved_notes` (`GetDecisionState`, `SetDecisionState`, `ListNotes`, `PostNote`, `ResolveNote`, `RemoveResolvedNotes`): a subject's workflow state and its review notes (local ADR 0089 §13).
- `SyncDirections`: `list_sync_directions` (`ListSyncDirections`).

All are always listed. The decision and sync-direction tools compose two contexts: the state, notes and directions are Devbook's, and the `repository` a call names resolves through [Work](../work/context.md#over-mcp)'s `IRepositoryDirectory`. They only combine calls; no rule of either context lives in them. What several tools share sits in `Mcp/`: `ChapterAnswers`, `DecisionNotes` and `SyncDirectionAnswers`.

## Interfaces

- **The Devbook pane:** `DevbookPane`, which the shell offers. Its architecture
  section is always the C4 zoom surface.
- **The pane mode:** `IDevbookPaneMode` in `Backlog.Modules.Devbook.UI`,
  the one extension point the Brain's screens conform to. The viewer they read a
  note with is the shared `DevbookMarkdownView` in `Backlog.UI.Components`.
- **The ports:** `IDevbookFolderSource`, `IDevbookSubjectStateStore` and the other
  interfaces in `Backlog.Modules.Devbook.Contracts`, with the switch keys in
  `DevbookFeatures`.
- **The writes:** the remark, subject-state and sync-direction use cases the panes send,
  published in `Backlog.Modules.Devbook.Contracts` (`AddRemark`, `EditRemark`,
  `SetRemarkResolved`, `DeleteRemark`, `ReplyToRemark`, `RemoveResolvedRemarks`,
  `SetSubjectState`, `ApproveSubject`, `AcceptSubject`, `SetSyncDirection`), each with its
  `<UseCase>Handler` in the module. The Devbook panes and the Brain's Devbook panel send them
  through `DevbookWrites`. Each runs in no unit of work: the stores are JSON files of the
  Devbook's own and `devbook.db` a rebuildable index.
- **The database:** `DevbookDatabaseBuilder` and `DevbookDatabaseRefresher` in the module's
  `Storage/`, and the read-only `DevbookDatabase`, with `IDevbookDatabaseRefresher`, in
  `Backlog.Modules.Devbook.Contracts`, under `Database/`.
- **The Code level:** `CSharpCodeReader` in the module's `Roslyn/`, which reads the C#
  types under a building block's `code` folders.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Devbook.Contracts` | The one contract project: the ports, the published writes, the reading rules the builder and the pane share, and under `Database/` the devbook database's reader other contexts read: `DevbookDatabase`, `DevbookDatabaseLocation`, the row records and `IDevbookDatabaseRefresher` |
| `Backlog.Modules.Devbook` | The chapter format, its parser and the write guard, and the remark rules (local ADR 0085 §10); the MCP tools and the write handlers, one file per use case; and its adapters as folders (local ADR 0085 §8): `Storage/` (the database builder and refresher, search), `FileSystem/` (the folder and scenario readers, the JSON stores), `Roslyn/` (the C# code reader), `Sync/`, `Mcp/` and `Remarks/` (the remark store's notification decorator) |
| `Backlog.Modules.Devbook.UI` | The pane and its panels, the C4 surface among them, and what the pane publishes to a mode from another context: `IDevbookPaneMode`, the atlas and Lobes, the scope, and the chapter content, editor and parser (local ADR 0085 §3) |

`code` names `src/Modules/Devbook`. The generated component reads its description from
`Backlog.Modules.Devbook`'s `<Description>`, and the Contracts project holds the block's two
aggregates, a reading note and a record's workflow state:

![Code — Devbook](c4:backlog-desktop-devbook-code)
