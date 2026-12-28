---
name: devbook-architecture
description: Structure and authoring rules for the arc42 architecture documentation folder.
---

# Architecture documentation (`architecture/`)

`architecture/` holds arc42-structured architecture documentation for the system:
context, building blocks, runtime views, cross-cutting concerns, and
architecture decisions, at the level of the whole system or a major
deployable unit.

## Where a fact lives

Which folder keeps a fact, and how a task loads one, is "One folder keeps a fact" in
`devbook-writing.md`. `architecture/` ranks first, so it keeps what it shares with any other folder
except a business rule, a term, and a bounded context's whitebox. Load it for architecture, decision, debt, and blueprint
work. Other work looks up the decision records in `adr/` that bear on it, and opens another chapter
only when a decision that governs the change links to it, the change edits it, or a question is
open that it answers.

## Structure

Use the standard arc42 chapter set as individual files (create files only
when a chapter has real content — do not scaffold empty placeholders):

```
.devbook/architecture/
  01-introduction-and-goals.md
  02-constraints.md
  03-context-and-scope.md
  04-solution-strategy.md
  05-building-block-view.md
  06-runtime-view.md
  07-deployment-view.md
  08-crosscutting-concepts.md
  09-architecture-decisions.md   (links out to ADRs, doesn't restate them)
  10-quality-requirements.md
  11-risks-and-technical-debt.md (lists every TDR, one line each)
  12-glossary.md
  workspace.dsl                  (the C4 model — the one non-Markdown file here)
  c4/                            (files workspace.dsl includes, when it splits)
    generated/                   (what a script writes from the code; no person edits it)
  adr/                           (decision records — NNNN-<concern>.md, one per technical concern)
    history/                     (each record's decisions over time — same path as the record)
  tdr/                           (technical debt records — NNNN-<slug>.md, one per item)
  building-blocks/               (one file per building block pulled in from outside the repository)
```

## Folder rules

These rules describe the persisted shape of `architecture/` assets only. Authoring
workflow, routing, and cross-document governance are handled by separate
instructions.

- `12-glossary.md` defines only the words no bounded context owns, and links each
  word a context's ubiquitous language defines to that context's chapter.
- Show context, building blocks, runtime, and deployment as views of the C4
  model, per "C4 model" below. Mermaid draws only inside one element, per
  `devbook-writing.md`.
- Each file's top-level chapter, and any independently trackable ## section
  inside it, must carry the metadata block described in
  `devbook-chapter-metadata.md` (cross-folder tags) — required for the derived
  index and
  graph tooling. There is no `depends-on` field in `architecture/` —
  architecture chapters describe standing structure, not sequenced work;
  cross-references use `related` instead.
- Because an `architecture/` file is always exactly one top-level chapter, that
  chapter's metadata block also serves as the file's file-level metadata
  block described in `devbook-chapter-metadata.md`
  — do not add a second, duplicate block for the file.
- A block carries no `status`, decision rung, or debt ladder: a merged
  chapter is the standing structure. A decision record's `proposed` and a debt
  record's state are the host's, per "Moved to tooling" in
  `devbook-chapter-metadata.md`.
- **Chapters are ordered by their number, not by their filename string.** The
  `<NN>-` prefix supplies it, so `10-quality-requirements.md` sorts after
  `09-architecture-decisions.md` rather than after `01-…`. Only add an explicit
  `number` field when a file's name cannot carry the number.
- **Decision and debt records are numbered.** Every file in `adr/` and `tdr/`
  but the index is `NNNN-<slug>.md` — `adr/0007-storage.md`,
  `tdr/0003-no-retry-budget.md`: four digits, then a kebab-case slug. The
  number is how a record is cited, "ADR 0007", and what orders the folder. It
  is unique within its folder, never changes, and is never reused; the
  filename is the only place it lives, so a record carries no `number` field.
  A new record takes the next free number, or the number it already carries in
  a set the repository adopted. The check reports a record named otherwise,
  the field, and a number two records share as errors. A file in `adr/history/`
  repeats its record's name and claims no number of its own.
- **Give each debt record a `date`** for the day the debt was logged; it is
  content, not a modification timestamp.
- **A quality scenario names its proof, when it has one.** Each `##` or deeper
  chapter of `10-quality-requirements.md` is a quality scenario. Its `tests` may
  name a `count` test, which pins what one operation costs, or a `bench` test,
  which times it — levels no other chapter may use — and its `slo` names the
  production alert that watches it. Both are optional, per
  `devbook-chapter-tests.md` and `devbook-chapter-fields.md`; a scenario without them reports nothing.
- **Give `adr/` and `building-blocks/` an index document.** Neither has a root
  document by convention, so mark the one that introduces
  the set — usually `README.md` — with `index: root` and it sorts first. Without
  it the folder is a bare list. `tdr/` has none: chapter 11 is its list, per
  "Debt records" below.

## C4 model

The folder's architecture is one Structurizr DSL workspace,
`.devbook/architecture/workspace.dsl`, and it is the only place an element or a view is
defined. Start it with `!identifiers hierarchical`. It may `!include` files under
`.devbook/architecture/c4/`, to split a large model by building block, and nothing
outside that folder.

A script that reads the code writes its part of the model under
`.devbook/architecture/c4/generated/`, and the workspace includes it like any other file
in `c4/`. Never edit a file there: the next run replaces it, so change the code or
the hand-written workspace instead. A generated file adds its elements to a
hand-written system or container with `!element <identifier> { … }`, so include it
after the element it reopens. `devbook:c4-update` writes each level through the
repository's `c4-containers`, `c4-components`, and `c4-code` procedures; what a person
writes for one to read, such as an AppHost mapping, sits beside `generated/`, never in it.

It holds the elements, their relationships, and the views:

| Element | What it is |
| --- | --- |
| `person` | Someone outside the system who uses it. |
| `softwareSystem` | A system of its own: this one, or one it talks to. |
| `container` | A part of a system that runs or stores data on its own: an app, a service, a database. |
| `component` | A part inside one container, behind one responsibility. |
| `deploymentNode`, `infrastructureNode` | Where containers run, and what serves them there. |
| `->` relationship | One element using another, with what it does and over what technology. |

Give every element a `description` of one line saying what it is. The workspace
never holds prose, decisions, or debt: the chapter that embeds a view explains it,
and `adr/` and `tdr/` hold the reasons.

Name an element's code folders in one place. An element with a `context.md` or a
building block keeps them in that chapter's `code`. An element with neither, such as
an app, a service, or a shared library, names them itself, in the `properties` of its
`softwareSystem`, `container`, or `component`:

```
!element shop.web {
    properties {
        "code" "src/Web, src/Web.Contracts"
    }
}
```

List folders, never files, from the repository root, with forward slashes and a comma
between two. The check holds them as it holds a chapter's `code`, and `--select` finds
an element's decisions from either. Every other key belongs to another tool and is
ignored. `!element` never reopens a component, so name a generated component's folder
on the container that holds it.

A `domain/` bounded context lives in the element that hosts it: a `container` when
it ships as a service of its own, or a `component` of the container that hosts it as
a module. Its `context.md` names that element in `c4` and keeps its whitebox, per
"Building block or bounded context" below. A relationship between two
contexts' elements opens its description with the DDD pattern —
`"ACL: reads the order total"` — one of `ACL`, `Customer/Supplier`, `Conformist`,
`Partnership`, `Shared Kernel`, or `OHS + Published Language`, and the element carries
the subdomain class as a tag: `Core`, `Supporting`, or `Generic`. A generated
component takes it from its source, through `c4-components`. A published
language and a strategic rule between contexts are `domain/`'s, per "Cross-cutting
concepts" below. There is no context map beside the workspace.

A chapter shows a view with an image embed addressed by the view's key,
`![Containers](c4:containers)` — the same form as `shot:` and `scenario:`. Embed
each view in exactly one section, in the chapter its kind belongs to:

| View kind | Embedded in |
| --- | --- |
| `systemLandscape`, `systemContext` | `03-context-and-scope.md` |
| `container`, `component` | `05-building-block-view.md`, a `building-blocks/<slug>.md`, or a context's `context.md` |
| `dynamic` | `06-runtime-view.md`, or the `## Runtime` of a building block or a `context.md` |
| `deployment` | `07-deployment-view.md` |
| `image` | the component's `context.md` or `building-blocks/<slug>.md`, under `## Structure` |

A component's code is the one level with no element: show it as an `image` view
on the component, `image <component> <key> { mermaid c4/generated/<file>.mmd }`,
whose source is a generated Mermaid file under `c4/generated/`. The path is
relative to the file that holds the statement, as an `!include` is. No other
source format, and never a hand-written one. The block that embeds it names the
component, or an element holding it, in `c4`.

Any other chapter links to that section. An embed names the key, never a file.
"What chapter 5 shows" below gives chapter 5's views their order.

A relationship in a file under `c4/generated/` is a code reference; one in a
hand-written file is a drawn relation, and the two must agree. A code reference
between two different hand-written elements needs a drawn relation from its source,
or an element holding it, to its destination, or an element holding it. A drawn
relation between two elements the code covers — each generated, or holding a
generated element — needs a code reference at or below it. Draw or remove the
relation, or list the pair in `c4/relation-exceptions.json` as
`{ "exceptions": [{ "source", "destination", "reason" }] }`; an exception that
excuses nothing is reported. Each finding warns below `policy.testing.level` 3 and
fails the check from 3.

A chapter in `architecture/` or `domain/` names workspace elements in `c4` and
`c4-touches`, and a building block or a `context.md` names its code folders in `code`, as
`devbook-chapter-fields.md` defines them.

## Decision records (`adr/`)

A decision record holds a choice whose reversal would cost a **migration** — of
code, of data, or of the model's language: a storage engine, an API style, a
messaging or integration protocol, a hosting or deployment model, a runtime or
framework, how packages are managed and built, and equally an aggregate
boundary, a snapshot-versus-reference choice, a consistency boundary, or a
contested term the model now depends on. The test is what reversing it would
cost. A choice a reader could reverse with a find-and-replace is not a record.
Naming, folder layout, process rules, who owns what, and how a document is
written are not architecture: the rule, chapter, or bounded context that states
them carries the reason in a sentence, and no record is opened. Screen layout,
interaction, and business rules are not architecture either: layout and interaction
live in `design/` or the context's `features.md`, and a business rule in the
context's `requirements.md` or an invariants subpage. A record that depends on one
links that chapter and never restates it.

A repository holds the full text of every decision it follows, one its
organization or a template also records included. A record never links to, or
defers to, a record in another repository.

For a technology, the test reads: could a dependency-update pull request reverse the
choice inside one container or context, without migrating data or changing a contract
another part relies on?

| Answer | The choice | Where it lives |
| --- | --- | --- |
| No | An architecture choice: what kind of thing fills a role, such as the storage engine, a protocol, or the UI framework | A record here, naming the category and never a package version |
| Yes | A package choice: which package fills a role a record already settled | The `tech/` chapter: one **Why** sentence, `alternatives`, and a `related` link to the record |

A record is version independent, so an upgrade changes `tech/` alone and never reopens
it. A package whose reason outgrows a sentence usually hides an architecture choice,
which then gets its record.

**One record per concern, not per decision.** The file is the concern —
`adr/0001-storage.md`, `adr/0002-api.md`, `adr/0003-package-management.md` —
numbered per "Folder rules", and it always describes the standing choice. The
number belongs to the concern: a new decision on it keeps the number. A new
decision on a concern that already has a record changes that record: the choice is
rewritten, the reasons and rejected alternatives are brought in line, and its
history follows, per "A record's history" below. Open a new file, with the next free number, only for a concern no record covers.
Two concerns that are always decided together are one record; a record that
keeps growing a second subject is two. A record for a concern the system no
longer has says so in its standing choice and its history; it is never
deleted, and neither is its history.

A repository that starts from a set of default records — its organization's,
a template's — copies the full text of each with its number, never a summary:
every section, rule, sample, alternative, and consequence. It changes the standing
choice in place where its own differs, with the reason in the record's history,
and numbers its own concerns after them. A part of a default the repository does
not use is one line with the reason. The copy keeps no link to the repository it
came from, and the default's history file is not copied.

Each record, in this order:

- The standing choice, in one or two sentences under the title, before any
  section. It says what stands; how it works in detail goes in `## Why`, and
  what it costs in `## Consequences`. The check warns past 100 words, fenced
  blocks and headings not counted. In a record that keeps a `## Decision` section it
  measures that section instead.
- `## Why` — the reasons that carry it, as they stand today. Name each
  constraint and assumption the choice rests on as a fact a reader can check
  is still true: "the shipping system takes at most 50 calls a second", not
  "for throughput". The code shows what was chosen and never what it was
  chosen against, so this is where a later reader learns whether the choice
  still holds. A constraint that has gone reopens the concern as a
  `## Proposed` change, per below; it never leaves the record silently stale.
- `## Rejected` — each alternative considered and the reason it lost. Someone
  arriving to propose one of them should find it here.
- `## Consequences` — what the choice costs and the risks it accepts, one line
  each, linking the `tdr/` record of any debt it takes on. Omit the section
  only when the choice costs nothing a reader would weigh.

The record's `date` field carries the date of the newest row in its history; it
is content, not a modification timestamp.

**A record's history is a file of its own**, under `adr/history/` at the record's
path below `adr/`: `adr/history/0001-storage.md` for `adr/0001-storage.md`,
`adr/history/guidelines/0001-platform.md` for a record in a subfolder. A record
holds no `## History` section and does not link to the file, so opening a decision
never loads it. Open the history when the change reopens the decision, or when the
question is how it came to stand.

- The file is titled `# <record title> History`, and its `related` names the record.
- It holds one table headed `| Date | Change | Why |`, newest first, one row per
  change to the decision itself: the date, what changed, and why in a clause. The
  bottom row is the day the record was taken over from a set of defaults or written
  for the repository, with its first choice. The header is fixed, so a
  reader can list one concern's decisions across every record.
- Never a row: moving or completing the text, renumbering, renaming, or restructuring
  the record, updating a citation, levelling with a default without a changed choice, or build
  progress, such as what was built or released.
- Until the first version of the system is built, a record keeps that one row: a
  choice revised before then is rewritten in place, in the record and in the row,
  and the date stays.
- From then on, add a row in the same change that rewrites the standing choice, and set the
  record's `date` to it. Create the file with a new record's first row, and move it
  with a record that moves.

The check reports a `## History` section left in a record and a history file
without its record as errors that say where to move the table or the file by hand. A
record without a history file and a table with another header are warnings: a table
written before the header was fixed keeps validating until a person splits each row's
reason into its own column.

A proposed change to a concern lives in that record, on the branch of its pull
request, in a `## Proposed` section stating the candidate choice against the
standing one; while the pull request is open the host keeps the record's
`proposed` state, and the record carries none. Decided, it folds into the choice
and its history and the section goes; declined, it changes no choice, so it becomes
an entry in `## Rejected`. A proposal never sits as a loose document beside the set.

The `adr/` index lists every concern with its standing choice in one sentence, and
`09-architecture-decisions.md` links to the index and restates nothing.

`adr/0001-storage.md`:

```markdown
# Storage

\`\`\`meta
date: 2026-09-17
\`\`\`

PostgreSQL 16 through EF Core, one database per bounded context.

## Why

\`\`\`meta
\`\`\`

## Rejected

\`\`\`meta
\`\`\`

## Consequences

\`\`\`meta
\`\`\`
```

`adr/history/0001-storage.md`:

```markdown
# Storage History

\`\`\`meta
related: [".devbook/architecture/adr/0001-storage.md"]
\`\`\`

| Date | Change | Why |
| --- | --- | --- |
| 2026-09-17 | SQL Server to PostgreSQL. | The licence no longer covered the features in use. |
| 2026-03-01 | SQL Server. | The team knew it. |
```

## Building block or bounded context

What fills a part decides where its whitebox lives:

| The part | Example | Its whitebox lives in |
| --- | --- | --- |
| Pulled in from outside the repository: an organization default package, a framework, a product or service someone else builds | Camunda, the workflow engine; Keycloak, the identity provider; an `app-defaults` package | `building-blocks/<slug>.md`, a building block |
| A module or bounded context written in this repository | the order module, hosted as a component of the API | `domain/<context>/context.md`, per `devbook-domain.md` |
| A deployable of this repository | the API, its database | Chapter 5's container view |

A building block's chapter records what the outside thing gives the system and how
it is integrated, never how it works inside. One file per block,
`building-blocks/<slug>.md`, the slug being the name the repository uses for it —
`camunda`, `keycloak`. Each file, in this order:

- What the block gives the system, in prose under the title, before any section:
  for Keycloak, sign-in and the tokens every API checks; for Camunda, the engine
  that runs the order process.
- `## Interfaces` — the interfaces the system uses: Keycloak's OpenID Connect
  endpoints and admin API, Camunda's REST API and job workers.
- `## Integration` — how the system wires and configures it: the realm, clients,
  and role mapping; the deployed process models and the worker registration. Its
  `code` names the folders that hold that wiring.
- `## Runtime` — optional: the flows through the block, as dynamic views. A flow
  across several parts belongs in `06-runtime-view.md`, which links here.
- `## Dependencies` — what in the system depends on the block, and what the block
  needs from it, one table each, with the mechanism and the contract.

The rules of the folder apply unchanged: no `type`, no `depends-on`, `related`
for every cross-reference, and the top-level block doubling as the file-level
one. That block carries `c4`, the block's element, and `code`.

### What chapter 5 shows

Chapter 5 shows what the system is built from, in this order:

1. **The building blocks**, when `building-blocks/` holds a file for one taken from
   outside: the `building-blocks` view, then the block table.
2. **The parts the repository writes itself**, under a heading of their own: the
   container view, with its own deployables — apps, services, databases — and the
   edges between them.

A repository without such a file opens with the container view. A package that only has
a `tech/` chapter is no building block and gets no row.

The block table has one row per block, linked to its file, and no other chapter
repeats it:

| Column | Holds |
| --- | --- |
| Block | Its name, linked to `building-blocks/<slug>.md` |
| Provides | What the block offers any system, as its source describes it |
| Used here | How much of that this repository takes: all of it, which part, or planned |

Add a column for the package or product it comes as when the name does not say so.
Interfaces, integration, and dependencies stay in the block's file.

The `building-blocks/README.md` index (`index: root`) links to that table and lists no
block itself. It holds what is true of the set: where the blocks come from, and which
ones that source offers and the repository leaves out, with the reason. Only where
chapter 5 has no block table does the index list the blocks, one line each.

The view holds every block in the table, a planned one included, and the relationships
between them. It is always a C4 view with the key `building-blocks`, never Mermaid, and
stays one view however many blocks there are:

| The block | Its element |
| --- | --- |
| Runs inside a container, such as a package or framework | A `component` of that container; of the one that uses it most, when several do |
| Runs on its own in the system, such as a workflow engine | A `container` |
| Is someone else's running service, such as a hosted identity provider | A `softwareSystem` tagged `External` |
| Only builds, checks, or ships the system, such as a CI pipeline or a development tool | A `container` of a separate `softwareSystem` for development |

Make it a `component` view of the container that holds most of the blocks, and
`include` the blocks outside that container by name. When no block is a component, make
it a `container` view of the system. Draw no relationship from another container to a
component several containers share, because it would read as one container calling the
other; the block's `## Dependencies` lists its users.

## Cross-cutting concepts

`08-crosscutting-concepts.md` holds a concept only when it passes this test:

| The concept | Example | It lives in |
| --- | --- | --- |
| Defined outside any one bounded context — often adopted from an organization default or a library — and applied the same way across two or more | Feature flags; authorization | A `##` section of `08-crosscutting-concepts.md` |
| One context's behaviour | That context's sync, notifications, or tagging | That context's `domain/` chapter: a feature, domain service, or `context.md` |
| A published language, or a strategic rule that constrains how two contexts collaborate | The order events the billing context reads | The `context.md` of the context that publishes the language or is constrained by the rule, under `## Interfaces` or `## Dependencies` |

## Debt records (`tdr/`)

The `## Technical Debt` section of `11-risks-and-technical-debt.md` lists every
record, one table row each: a link to the record, the debt in one line, and its
`severity`, copied from the record. Add or change the row in the same change as
the record; the check warns about a record the chapter does not link. Why the
debt was taken, what it costs, and what resolves it stay in the record only.

Give `tdr/` no index document: a second list there would repeat the chapter's
table and drift from it. One left from an earlier release still validates; move
what it explains into the chapter and delete it.

A debt record carries one field beyond `date`, in its top-level
block:

- `severity` — always stated, per `devbook-chapter-fields.md`; a record
  without it is reported as a warning, never an error. It ranks the set by cost;
  the number still orders the folder.

Where the debt stands — identified, planned, in progress, resolved — is the
host's state for the record, never a field. A resolved record stays, and its
prose says what resolved it.

## Template

```markdown
# <NN>. <Chapter Name>

\`\`\`meta
\`\`\`

Chapter content.

## <Section Name>

\`\`\`meta
\`\`\`

Section content.
```

`related` is omitted above rather than written empty, per the omit-when-empty
rule; add it when it carries a value. Keep the empty fence — it is what makes
the heading an addressable chapter.
