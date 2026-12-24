# ADR 0092: The Brain: a personal devbook and its own context

```meta
date: 2026-12-20
related: [".devbook/arc42/02-constraints.md#technical-constraints", ".devbook/arc42/05-building-block-view.md", ".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/12-glossary.md#terms", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md", ".devbook/arc42/adr/0100-inbox-capture-and-clarify.md", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0088-what-rides-the-task-feed.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/design/color-scheme.md#band-identity-tokens", ".devbook/design/interaction-guidelines.md#shell-header", ".devbook/domain/brain/context.md", ".devbook/domain/brain/domain.md#cross-linking", ".devbook/domain/brain/domain.md#journal-day", ".devbook/domain/brain/domain.md#knowledge-note", ".devbook/domain/brain/domain.md#para-category", ".devbook/domain/brain/domain.md#task-link", ".devbook/domain/brain/domain.invariants.md#cross-linking", ".devbook/domain/brain/features.md#bi-directional-linking", ".devbook/domain/brain/features.md#books", ".devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane", ".devbook/domain/brain/features.md#brain-scope", ".devbook/domain/brain/features.md#capture-into-the-brain", ".devbook/domain/brain/features.md#collections", ".devbook/domain/brain/features.md#filing-an-inbox-note", ".devbook/domain/brain/features.md#journal", ".devbook/domain/brain/features.md#life-lens", ".devbook/domain/brain/features.md#mcp-brain-scope", ".devbook/domain/brain/requirements.md#brain-scope", ".devbook/domain/devbook/context.md", ".devbook/domain/devbook/features.md#area-selection-and-scope", ".devbook/domain/inbox/domain.md#journal", ".devbook/domain/inbox/features.md#journal-on-the-phone", ".devbook/domain/inbox/features.md#route-to-brain", ".devbook/domain/work/domain.md#roadmap-item-gathering", ".devbook/domain/work/domain.plan.md#knowledge-ref", ".devbook/domain/work/features.plan.md#archiving-a-finished-plans-project-note", ".devbook/domain/work/features.task.md#acceptance-from-scenario-parts"]
c4: [backlog.desktop.brain]
c4-touches: [backlog.desktop.shell, backlog.desktop.devbook, backlog.desktop.inbox, backlog.desktop.work, backlog.mobile]
```

The Brain is the person's own notes. It is one folder per user, outside every repository, laid out
as a devbook and read with Devbook's machinery. It is a bounded context of its own, and the scope of
everything filed against no repository.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. The bounded context (§7, §8),
the link writer and archive move (§11, §12) and the note references (§13) were still proposed in the
records they come from, and this record takes them over as built.

A **local** decision. Every bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0026 (the personal devbook), 0027 (the scope), 0040 (the bounded context),
0052 (the link writer), 0053 (the note references) and 0076 (the journal and filing).

**A person's notes span repositories.** A folder per repository would split them, and would put
personal notes into shared history.

**The reading machinery exists.** The app already reads a repository's devbook, builds its database
and draws its chapters (ADR 0089). A notes folder in the same shape reuses all of it.

**The folder is synced.** OneDrive is its likely home. A file-sync product corrupts SQLite and its
WAL sidecars, and it writes a conflict copy, `<name>-<MACHINE>.md`, when two machines change one
file before it syncs.

**The two devbooks have different owners and words.** A repository owns its devbook and changes it
through pull requests. A person and their agent own the Brain. Its words are note, area, capture and
journal, not chapter, sync verdict and branch snapshot.

**"No repository" was a second scope.** The Tasks filter had a chip for it, kept apart from the
header's scope and forgotten at the end of the session.

**Work and its note should name each other.** A person turns a note into a task or a plan. A session
that picks up the work needs the note that explains it.

**A thought during the day had nowhere quick to go.** A capture asks to be clarified, and a note
asks for a title.

## Decision

```meta
```

```mermaid
flowchart LR
    Phone["Phone: a journal line"] -->|"journal note on the task feed"| Inbox["Inbox"]
    Inbox -->|"To Brain, journal lines"| Brain[("Brain folder<br/>Markdown the person owns")]
    Brain <-->|"the folder's own sync"| Other["Another machine"]
    Brain -->|"background build"| Db[("Database in app storage")]
    Db --> Pane["Devbook pane in Brain mode<br/>and MCP #brain"]
    Work["Plans and tasks"] <-->|"#brain: address, task id"| Brain
    Brain -.->|"repo: link, one way"| Repo["A repository's devbook"]
```

### 1. One folder per user, outside every repository

```meta
```

The person picks the folder on first use, and there is no default path. The path is kept in the
app's settings on this machine and never written into the folder. OneDrive is the expected place,
but any folder outside a repository works
([Brain folder](../../domain/brain/context.md#brain-folder)).

### 2. The convention lives in the folder

```meta
```

Two files carry it: `README.md`, marked `index: root`, and `CONVENTIONS.md`, the one structure file
the app parses. **Create conventions** writes both, the declared folders and the note templates from
the app's own copy.

- **An area is a top folder, and a tab.** The areas `CONVENTIONS.md` declares come first, in its
  order, and an empty or missing folder keeps its tab. With none declared, the PARA set applies:
  `_inbox`, `projects`, `areas`, `resources`, `someday` and `archive`.
- **Every other top folder that holds a note is an area too,** after the declared ones, by name.
- **`## Ignore` wins over a declaration.** A dot-folder is never an area either. **Show hidden**
  draws them as tabs on this device and changes no area.
- **The search and the database use the same areas.** The tabs differ in two cases: a lens folder's
  notes show in the area tabs, and a collection's folder is its collection's tab.
- **`AGENTS.md` and `CLAUDE.md` are the agent's own.** The app never parses them.

The file also declares the [collections](../../domain/brain/features.md#collections) and the
[lens folders](../../domain/brain/domain.md#lens-folder), which move no file.

### 3. A note is a devbook chapter, and its fields live in the `meta` block

```meta
```

A note keeps the devbook `meta` block and adds fields to it:

| Field | Holds | Written by the app |
| --- | --- | --- |
| `para` | The note's area, derived from the folder and written only to override it | No |
| `repos` | The repositories a project note concerns | No |
| `tasks` | The ids of the tasks the note links to | Appended (§11) |
| `review` | The date to look at the note again (ADR 0100 §6) | No |
| `life` | `work` or `personal`, for the [life lens](../../domain/brain/features.md#life-lens) | Only in a note it creates |

A [Book](../../domain/brain/domain.md#book) and the other typed notes add fields of their own.

**YAML `---` front matter is not read.** A note with only front matter has no fields to the app.
`tend-brain` converts it into a `meta` block in each copy it files, and leaves the original as it
was.

### 4. The database is built into app storage, never into the folder

```meta
```

The Brain's database is keyed by the folder's absolute path, as a repository's is (ADR 0089 §6), so
a synced folder never carries SQLite and a moved folder gets a new database. The app watches the
folder and follows the setting, where a repository is only checked when it is read. The database is
disposable, and without it the pane reads the Markdown.

### 5. Conflict copies are shown, never merged

```meta
```

When the folder holds a conflict copy, the pane names the pair and changes neither file. The person
resolves it.

### 6. A Brain note is not an Inbox note

```meta
```

An Inbox note rides the task feed between the desktop and the phone and waits for triage (ADR 0088
§8). Triaging it **To Brain** writes it into the Brain as a note. A Brain note never rides the feed:
the folder's own sync carries it between machines, and the phone does not see the Brain.

### 7. The Brain is a bounded context

```meta
```

It is a Core subdomain, with its own chapters in `.devbook/domain/brain/` and its own module in
`src/Modules/Brain/`. It owns:

- the [Knowledge Note](../../domain/brain/domain.md#knowledge-note), its value objects and the areas;
- the folder setting, capture, filing, the journal and the collections;
- the Brain scope, and the Brain mode of the Devbook pane;
- the repo links and their backlinks, and the task links;
- what the `#brain` scope means over MCP, and the
  [Lobes atlas](../../domain/brain/features.md#lobes-atlas).

### 8. Devbook supplies the reading machinery, as Customer/Supplier

```meta
```

Devbook is upstream. It supplies the Markdown and `meta` reader, the database builder and refresher,
the chapter viewer, search and remarks. The Brain conforms to the devbook convention (ADR 0089 §2)
as a published language.

- **The Brain's needs enter through hooks Devbook offers,** a corpus profile for the builder and a
  mode for the pane. Devbook names no Brain type, area or capture, and references no Brain project.
  `BrainModuleBoundaryTests` holds it to that.
- **`effort` and `roadmap` stay Devbook's fields.** A note may carry them as any chapter does, and
  the person writes them.
- **The Lobes atlas reads every registered repository's devbook** through the same reader,
  read-only.

### 9. Brain is the scope of everything filed against no repository

```meta
```

Brain is one value of the header's repository scope, and it means the tasks filed against no
repository. The scope therefore renders with no repository configured. How each view reads it is
[Brain scope](../../domain/brain/features.md#brain-scope) and
[Brain mode of the Devbook pane](../../domain/brain/features.md#brain-mode-of-the-devbook-pane).

`shell-navigation.json` keeps the scope in `repositoryScope`, in order, with the anchor first. Brain
is stored there as the empty string, which no configured alias can be:

| `repositoryScope` holds | It reopens as |
| --- | --- |
| Nothing | Everything |
| `""` | Brain in that position, the anchor if first |
| An unknown alias | Dropped |

### 10. Links run from the Brain into a repository, never back

```meta
```

A note may link into a repository's devbook with `repo:<alias>/<devbook path>[#slug]`. A
repository's devbook never links into a Brain, because it is shared history and a link back points
every other reader at a note they cannot read.

A repository chapter shows **From your Brain** backlinks to its owner only. They are read from the
owner's own Brain database (§4), and nothing is written into the repository.

### 11. The app appends a task id to a note, and changes nothing else in it

```meta
```

When the app makes a task from a note, [Cross-Linking](../../domain/brain/domain.md#cross-linking)
appends the task's id to the `tasks` field in the note's top `meta` block. It never removes,
reorders or rewrites a value
([its invariants](../../domain/brain/domain.invariants.md#cross-linking)), and it writes no Roadmap
Tag (ADR 0095 §1).

**Capture stays create-only.** `IBrainNoteWriter` only creates notes. The link writer is a second
port, `IBrainNoteLinkWriter`, and it appends that id and makes the move of §12 alone.

Any other change to a note is the person's own edit, in the pane, on the Books shelf or by a filing
(§14), or the journal's own lines (§15).

### 12. A finished project note moves to the archive on the person's press

```meta
```

When the plan a project note names in its `roadmap` field is done, the app offers to archive the
note. The press moves the file into the Brain's archive area and changes no byte inside it. A Brain
without an archive area gets no offer
([Archiving a finished plan's project note](../../domain/work/features.plan.md#archiving-a-finished-plans-project-note)).

### 13. A plan or a task may reference a Brain note

```meta
```

A Roadmap Item's [Knowledge Ref](../../domain/work/domain.plan.md#knowledge-ref) and a task's
Devbook references may name a note as `#brain:<path from the Brain's root>[#slug]`.

- **It never matches a repository.** A chapter's address starts with a path, never with a `#`, and
  no GitHub owner or name holds one.
- **It resolves for the Brain's owner only.** For anyone else, with no Brain set, or after the note
  moved, it reads as unresolved and never as an error.
- **The address travels, the note's content never does.** The path rides the replica with the plan
  or the task, and each device resolves it from the folder it has.
- **It is a reference by value.** The app does not check that the note exists. The one repair it
  makes is §12's: the archive move repoints the plan's own Knowledge Refs.
- **Gathering by tag reaches the owner's notes too.** A note whose `roadmap` list names the item's
  Roadmap Tag is gathered, and it never counts as progress.

Plans and tasks are the owner's own records, not repository history, so §10 stands.

### 14. The app files an inbox-area note where tend-brain suggested

```meta
```

A note in the Brain's inbox area with a `suggested:` field offers **File it**. The press does what
`tend-brain` does: it writes a copy at that home, stamps the original and moves it to
`archive/processed/`. It does not convert front matter (§3). The app computes no home of its own. Without a suggestion the person picks
one ([Filing an inbox note](../../domain/brain/features.md#filing-an-inbox-note)).

### 15. A journal is one file a day, fed from the phone

```meta
```

A [journal day](../../domain/brain/domain.md#journal-day) is one file,
`journal/YYYY/MM/YYYY-MM-DD.md`, of lines `- HH:MM <text>`.

- **The phone writes into an Inbox note** of the content kind `journal`, one a day, which rides the
  task feed (ADR 0088 §8). The desktop appends each new line to the day's file, and copies a line's
  photo into that month's `att/` folder.
- **A line marked `[ ]` becomes an Inbox capture,** linked back to the day. That happens at a time
  the person sets, 18:00 by default and kept per device, or on **Send to Inbox now**.
- **The app appends lines, and rewrites one only to mark it sent,** so a line is sent once.

## Why

```meta
```

- **The Brain follows its folders, not a list.** With declared areas only, a note in a new folder
  vanished from the pane until somebody edited a second file.
- **One name for "no repository".** The header answers it, every view that reads the scope follows,
  and it is remembered.
- **Append-only writes leave the note the person's.** A repeated append changes nothing, so after a
  conflict copy the person keeps either file and links again.
- **Filing rules stay in the Brain's own root files,** where `tend-brain` reads them.

## Rejected

```meta
```

- **A default path.** A guessed one may land inside a repository or outside the synced folder.
- **A `.brain/` folder per repository or workspace.** It splits one person's notes and puts them
  into shared history.
- **Merging conflict copies.** A wrong merge loses text silently.
- **Carrying Brain notes on the task feed.** A second channel would race the folder's own sync.
- **Reading the areas from `AGENTS.md`.** It is prose an agent rewrites, so a rewording would move
  the tabs.
- **Keeping the Brain inside Devbook.** Two models and two languages would share one boundary.
- **A Shared Kernel for the reader, or a reader of the Brain's own.** The first makes every devbook
  release a joint change, and the second is a copy that drifts.
- **Storing Brain as the word `brain`, or a bare `brain:` prefix.** A repository's alias may be
  `brain`.
- **Links from a repository into a Brain, or backlinks for everyone.** They expose one person's
  notes to every reader.
- **The app editing a note's body.** The person could no longer tell which words are theirs.
- **Keeping links on the task or plan side only.** The note would not show the work made from it.
- **Copying a note's text onto a plan or a task.** Two copies drift, and the content would travel.
- **Reading front matter beside `meta`.** The database and the devbook check would each need two
  syntaxes.
- **Migrating the person's `Work/` and `Personal/` folders into the areas.** It breaks every link
  into years of filing.
- **Journal lines as Inbox captures.** Most lines are not actions, and each would wait to be
  clarified.

## Consequences

```meta
```

- **Nothing shows until the person picks a folder,** and a Brain set up on one device resolves
  references on that device only.
- **A stray folder becomes a tab** once it holds a note, until it is listed under `## Ignore`.
- **Several writers share a synced folder.** Capture, the link writer, filing, the shelf and the
  journal can each cross an edit on another machine and leave a conflict copy (§5).
- **A note with a broken `meta` block cannot be linked** until the person repairs it.
- **A note's path leaves the folder** with a plan or a task that names it, and a path can say
  something about its note.
- **An older build drops a task's Brain references.** If it then pushes the task, they are gone on
  every device.
- **The empty string is a magic value.** Code that reads `repositoryScope` must know it means Brain.
- **The Brain's teal is also a repository's.** The divider and the chip's first place tell them
  apart, not the colour alone.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | One record for the Brain, merging ADRs 0026, 0027, 0040, 0052, 0053 and 0076. | Plan `backlog-solution-refactor`. |
| 2026-12-15 | The link writer no longer appends a Roadmap Tag. | Its only writer needed a hosted model (ADR 0095 §1). |
| 2026-12-01 | `meta` over front matter, filing from the app and the journal (was ADR 0076). | A thought had nowhere quick to go, and filing happened outside the app. |
| 2026-11-11 | A plan or a task may reference a note (was ADR 0053). | A session needs the note that explains its work. |
| 2026-11-11 | The app appends links and moves a finished project note (was ADR 0052). | A note should name the work made from it. |
| 2026-11-11 | `someday` joins the PARA set, and a note may carry a `review` date. | Clarify needed a home for possibilities (ADR 0100). |
| 2026-10-29 | The Brain leaves the Devbook context (was ADR 0040). | It has its own owner, language and neighbours. |
| 2026-10-28 | The folders on disk are the tabs. | Notes in an undeclared folder vanished from the pane. |
| 2026-10-13 | One personal devbook per user, and a scope beside the repositories (were ADRs 0026 and 0027). | Notes were to be split over a `.brain/` folder per repository. |
