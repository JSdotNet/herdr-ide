# ADR 0090: Devbook views: C4 zoom and the domain view

```meta
date: 2026-12-20
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md", ".devbook/arc42/adr/0091-chapter-diagrams-are-mermaid-drawn-on-demand.md", ".devbook/design/color-scheme.md#domain-view-element-tones", ".devbook/design/component-libraries.md#c4-workspaces", ".devbook/domain/devbook/context.md", ".devbook/domain/devbook/context.md#new-domain-view", ".devbook/domain/devbook/features.md#c4-zoom-navigation", ".devbook/domain/devbook/features.md#domain-view-by-unit", ".devbook/domain/devbook/features.md#rendered-devbook-documents", ".devbook/domain/devbook/requirements.md#c4-zoom-navigation", ".devbook/domain/devbook/requirements.md#domain-view-by-unit", ".devbook/tech/desktop.md"]
c4: [backlog.desktop.devbook]
```

The architecture area is one surface that walks the C4 model from context to code, and the Domain
area lists a bounded context by unit. Both are drawn from what a devbook already says: its
workspace, its metadata fields, its file names and its source. Neither asks a repository for a field
or a file that devbook does not define.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. Both views were still proposed
in the records they come from, and this record takes them over as built. They are always on: the
switches `c4-diagrams`, `c4-zoom` and `devbook-domain-view` are retired. A **local** decision; every
bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0046 (the C4 zoom navigation) and 0047 (the Domain view).

**Both areas read like a file browser.** The C4 tab listed the model's views by name and never said
that one was inside another. The Domain area listed a context's files, so a reader paired an
aggregate with its rules by hand, and read field types beside behaviour.

**A view that needs its own metadata reads well nowhere at first.** Every repository would have to
edit its devbook before the app could draw it, and nothing devbook runs would check the new fields.

## Decision

```meta
```

```mermaid
flowchart LR
    DSL["workspace.dsl"] --> C4["Architecture surface"]
    Fields["Chapter fields: c4, c4-touches, severity, code"] --> C4
    Embeds["Chapter embeds: c4:view-key"] --> C4
    Source["C# source in a block's code folders"] -->|"syntax trees, on demand"| C4
    State["Subject store (ADR 0089 §9)"] --> C4
    Names["File names and kinds"] --> Domain["Domain view"]
    Words["Headings, first sentences, dependency tables"] --> Domain
```

### 1. The architecture area is one surface

```meta
```

The surface is the only reading of the C4 model. Chapters, decision records and debt records open
inside it, beside the elements they name. A folder with no workspace gets a model derived in memory
from its chapters' C4 fences, and with neither it shows its chapters with no picture.

There is one layout. A view embedded in a chapter and the Code level draw the same way as the
surface. What its parts show is the feature's:
[C4 zoom navigation](../../domain/devbook/features.md#c4-zoom-navigation).

### 2. Links to the model are devbook metadata in the chapters

```meta
```

| Fact | Where it is written |
| --- | --- |
| The elements a chapter or a record is about | `c4` and `c4-touches` in its block |
| A debt record's severity | `severity` in its block |
| Which decision record another supersedes | The `## History` row that opens by naming it |
| The code folders a component is built from | `code` in its building block |
| Which chapter documents a view | The chapter's `![…](c4:<view key>)` embed |

- **They are read from the chapter files,** not from the devbook database. The database keeps
  neither `severity` nor `code`.
- **A view embedded where the chapter has its own C4 fence** shows which elements the two do not
  share. The fence stays canonical for the chapter.
- **This repository keeps no file beside the model.** The reader still merges a
  `_c4/references.json` that another repository has, after the embeds.
- **A record's workflow state is not one of these facts.** The surface reads it from Backlog's
  subject store (ADR 0089 §12). The record's own `status` is the fallback, for a repository on an
  older devbook contract.

### 3. The Code level is syntax trees only

```meta
```

Level 4 is drawn when a reader opens it. The app parses the C# files under the folders the
component's building block names in `code`, with `Microsoft.CodeAnalysis.CSharp`, and lists their
types, their members and the uses between them.

It never creates a compilation, resolves a symbol, loads a project file or restores a package. What
syntax alone cannot answer is left out. Nothing at this level is authored or committed. A component
with no `code` stops at level 3.

### 4. The Domain view reads by unit, from file names and kinds

```meta
```

**No chapter gains a metadata field for the view.** A context's files are listed in the devbook
reading order (ADR 0089 §2), and the file name says what each one is:

| File | Becomes |
| --- | --- |
| A file of a known kind | The page of its kind |
| `<kind>.<name>.md` | A child of its kind; each further dot nests one level deeper |
| Any other file | A row that opens as written |

- **A context's `assets` folder gets no row.** The chapters show its images.
- **The words are the chapters'.** A unit's title is its heading, its summary is its first sentence,
  and a relation reads the "Why" column of the dependency tables.
- **The view reads devbook's own state fields:** a block's `rating`, else its `status`.
- **A lifecycle or a process is drawn where its chapter is read,** so no row stands for a diagram
  found inside a file.
- **Types stay on the Model page.** A functional page shows no field type, invocation detail or event
  payload.

Which row, tab or button a file becomes is the feature's:
[Domain view by unit](../../domain/devbook/features.md#domain-view-by-unit).

## Why

```meta
```

- **A field on the record is written once,** beside the decision it is about, and devbook's check
  reports it when it stops resolving.
- **Generated code diagrams do not go stale.** C4 itself recommends generating level 4.
- **Syntax trees need only the files,** so a repository the app cannot build still has a Code level.
- **The file name already says the kind and the parent,** because devbook's convention names split
  files that way.

## Rejected

```meta
```

| Alternative | Why not |
| --- | --- |
| The zoom navigation as a second tab | A record opened away from the model it names. |
| Links in a file beside the model | It is a second place to state them, and nothing devbook runs checks it. |
| Links inferred from prose | A record would land on every element its context mentions. |
| Links read from the devbook database | It keeps neither `severity` nor `code`. |
| Compile the source for the Code level | It needs a restorable checkout and the right SDK. |
| Author the Code level in the DSL | It is stale after the next refactor. |
| A metadata field naming each unit's parent and tab | Every devbook would have to be edited first, to repeat what the file name says. |

## Consequences

```meta
```

- **Every devbook reads well as it is,** in the app and in a Markdown viewer.
- **The Code level is approximate.** It shows declarations: partial types are merged by name, and a
  member's type is shown as written.
- **A branch snapshot has no source,** so its Code level finds no types.
- **The file name carries meaning.** A split file outside the `<kind>.<name>.md` shape opens as a
  page of its own.
- **A weak first sentence is a weak summary.** The fix is the chapter's.
- **Review folders are in neither view** (ADR 0089 §4).

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-20 | One record for the devbook views, merging ADRs 0046 and 0047. | Plan `backlog-solution-refactor`. |
| 2026-11-18 | The surface replaces the C4 tab, always on. | The owner compared the two and chose the surface. |
| 2026-11-12 | `_c4/references.json` leaves this repository. | The chapters' embeds carry every entry it held. |
| 2026-11-06 | Lifecycles are drawn on the page of their unit, and the Flow page goes. | devbook contract 37 folds `flow.md` into the chapters. |
| 2026-11-02 | A record's state is read from the subject store. | It left the chapter (ADR 0089 §9). |
| 2026-10-21 | The C4 zoom navigation (was ADR 0046). | The C4 tab listed views and did not navigate them. |
| 2026-10-20 | The Domain view by unit (was ADR 0047). | The Domain area read like a file browser. |
