# Devbook

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## Unified search

```meta
type: feature
depends-on: [.devbook/domain/devbook/features.md#devbook-retrieval]
related: [.devbook/domain/devbook/requirements.md#unified-search, .devbook/domain/devbook/context.md]
```

```mermaid
flowchart LR
    T[The reader types] --> W[Words answer drawn per source]
    W --> R[Results grouped by source, the Brain first]
```

Ask one question of the Brain and every configured repository's devbook at once.
The search offers scope chips (**Everywhere**, **Brain**, and one per
repository). It searches by words, as
[Devbook retrieval](#devbook-retrieval) does for one devbook, over each source's
own database. [A source with no database yet is named](requirements.md#requirement-a-source-with-no-database-is-named)
rather than silently left out, and
[a result opens in its own devbook](requirements.md#requirement-a-result-opens-in-its-own-devbook).

## Repository devbook areas

```meta
type: feature
related: [.devbook/domain/repositories/features.md#repository-devbook-folder-settings, .devbook/domain/work/features.task.md#search-filter-and-organize, .devbook/domain/devbook/requirements.md#repository-devbook-areas, .devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md]
```

Read the devbook a repository already carries alongside its code, next to the
backlog. A devbook is grouped into named areas:

- working instructions;
- domain;
- architecture;
- technology;
- design.

Each is backed by the repository's own folder for that subject. Tasks are not an
area: they are their own workspace section, read and written rather than browsed,
so a repository's backlog folder is not one.

Areas are browsed in the Devbook, which takes the whole screen in place of the task
list and keeps it underneath. One press moves between the devbook and work.

A repository's [review folders](domain.md#review-folder) are browsed beside its
areas, as plain folders. They are not areas: see [Review folders](#review-folders).

### Area selection and scope

```meta
type: sub-feature
related: [.devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/domain/brain/requirements.md#requirement-the-pane-follows-the-anchor-and-defaults-to-the-brain, .devbook/domain/devbook/requirements.md#requirement-a-repository-with-nothing-to-browse-says-so]
```

Switch between areas and between repositories, so what the pane shows belongs to
a known repository or to the Brain.
[The pane follows the scope's anchor](../brain/requirements.md#requirement-the-pane-follows-the-anchor-and-defaults-to-the-brain),
so widening the backlog's scope leaves the chapter being read in place. Each area
is opt-in and can point at a non-standard folder.

### Review folders

```meta
type: sub-feature
related: [.devbook/domain/devbook/requirements.md#repository-devbook-areas, .devbook/domain/repositories/features.md#repository-devbook-folder-settings, .devbook/domain/devbook/features.md#remarks-on-a-chapter, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md]
```

Read and remark on what a repository publishes for others, such as defaults other
repositories adopt, without making it part of the repository's devbook. Each
[review folder](domain.md#review-folder) is a tab after the areas, its files
listed and rendered plainly, with none of an area's conventions.
[It is read-only](requirements.md#requirement-a-review-folder-is-read-only) and
kept out of search.

### Rendered devbook documents

```meta
type: sub-feature
feature-flag: [.devbook/domain/devbook/context.md#devbook-editing, .devbook/domain/devbook/context.md#devbook-status]
related: [.devbook/domain/devbook/requirements.md#rendered-devbook-documents, .devbook/domain/devbook/scenarios.md#read-a-journeys-published-evidence, .devbook/domain/work/features.task.md#acceptance-from-scenario-parts, .devbook/domain/devbook/domain.md#subject-state, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/devbook/model.md#chapter-metadata-the-panels-read, .devbook/design/interaction-guidelines.md#devbook-status-marks, .devbook/domain/repositories/features.md#repository-devbook-folder-settings]
```

Read each area's documents as content: headings, the
[metadata](model.md#chapter-metadata-the-panels-read) each chapter declares,
cross-references and diagrams drawn, in the convention's reading order. A
decision record reads as its parts, with Why as a list to tick off and the
Markdown a toggle away. A click demo shows with its page, and each journey shows
its last run.

### Remarks on a chapter

```meta
type: sub-feature
related: [.devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md, .devbook/arc42/08-crosscutting-concepts.md#storage-and-sync, .devbook/domain/devbook/requirements.md#remarks-on-a-chapter, .devbook/domain/devbook/domain.invariants.md#remark, .devbook/design/interaction-guidelines.md#devbook-status-marks, .devbook/domain/devbook/scenarios.md#leave-and-resolve-a-remark-on-a-feature-card]
```

Leave a [remark](domain.md#remark) on a block of a chapter: a comment, question,
suggestion or flag, [quoting the words
selected](requirements.md#requirement-a-remark-keeps-the-passage-the-reader-selected),
and [reply under it](requirements.md#requirement-the-person-replies-to-a-remark).
It is the reader's own and syncs to their devices, so even a read-only branch takes
one. The Devbook menu [marks the pages with
remarks](requirements.md#requirement-the-menu-marks-a-page-that-has-remarks-open-apart-from-resolved),
so open questions are found without opening every chapter.

### Review notes in a chapter

```meta
type: sub-feature
related: [.devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md, .devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/devbook/features.md#remarks-on-a-chapter, .devbook/domain/devbook/requirements.md#review-notes-in-a-chapter]
```

See the [review notes](domain.md#review-note) a repository keeps in its chapters
as notes on their passage, open or resolved, with their kind and replies. Every
reviewer of the chapter reads the same notes, and they leave with the change that
resolves them. A note is a question about the chapter, not what it says.

### Sync verdicts beside a chapter

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#sync-verdict, .devbook/domain/sessions/features.md#what-started-a-run-and-what-it-found, .devbook/domain/insights/features.md#drift-at-a-glance, .devbook/domain/devbook/requirements.md#sync-verdicts-beside-a-chapter, .devbook/domain/devbook/scenarios.md#read-a-journeys-published-evidence]
```

See beside each chapter heading its [Sync Verdict](domain.md#sync-verdict), and on
a [Sync Unit](domain.md#sync-unit)'s root chapter the unit's own verdict and what
the sweep did, each leading to the pull request or drift issue where it is argued.
A requirement or invariant also shows how far its proof reached in the last
published run.

### The Quality tab

```meta
type: sub-feature
related: [.devbook/domain/devbook/requirements.md#the-quality-tab, .devbook/domain/devbook/features.md#sync-verdicts-beside-a-chapter]
```

See, per boundary, which claims stop the repository reaching its next testing
level: Architecture first, then each bounded context, each with that count. A
boundary opens on how its proof is shaped and the level ladder, then lists its
claims by what blocks them, each leading to its chapter's proof.

### A devbook that stays current

```meta
type: sub-feature
related: [.devbook/domain/devbook/context.md]
```

```mermaid
flowchart LR
    O[The reader opens a chapter] --> C{Does the prepared view prove itself current?}
    C -->|yes| V[Shown from the prepared view]
    C -->|no, or nothing prepared| F[Read directly from the folder]
```

See what a repository's folders say now, even after a chapter was edited outside
the app by another tool, a pull request or by hand. The folders are the source of
truth; the app's [prepared view](context.md) only speeds reading, and a repository
nothing has prepared is still browsable, just slower.

### The devbook on the repository's latest version

```meta
type: sub-feature
related: [.devbook/domain/repositories/features.md#repository-devbook-folder-settings, .devbook/domain/repositories/requirements.md#archiving-a-repository, .devbook/domain/devbook/requirements.md#requirement-the-version-control-is-offered-only-for-the-clone]
```

```mermaid
flowchart TD
    O[The pane first opens on the repository in an app session] --> Q[Background check of the clone]
    P[Somebody presses for a check] --> Q
    Q --> S{What stands in the way?}
    S -->|being behind, nothing else| U[Warns a pull is needed and offers Pull latest]
    S -->|behind, and something else| W[Warns a pull is needed, with git's reason]
    S -->|not behind| R[Reports the state as it stands]
    U -->|somebody presses| N[The chapters on screen become the chapters that arrived]
```

Learn whether the local clone in view is the latest version of the repository's
devbook, and pull it when it is not. A clone falls behind silently: every chapter
still opens.
[The pane checks once per session and warns when a pull is needed](requirements.md#requirement-the-version-control-is-offered-only-for-the-clone);
pulling waits for a press, since someone may be editing there.

### Reading the devbook again

```meta
type: sub-feature
related: [.devbook/domain/devbook/requirements.md#requirement-a-refresh-reads-the-source-again]
```

Refresh the devbook in view with the button beside the source field, whichever
area is open. [A refresh reads the source again](requirements.md#requirement-a-refresh-reads-the-source-again),
so chapters somebody just pushed show without a restart.

### Choosing where the devbook is read from

```meta
type: sub-feature
related: [.devbook/domain/devbook/requirements.md#choosing-where-the-devbook-is-read-from, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md, .devbook/domain/repositories/features.md#repository-devbook-folder-settings, .devbook/design/typography-and-layout.md#iconography]
```

Read a repository's devbook from its local clone or any branch, chosen in one
field beside the area strip. A chapter under review lives on a branch its reader
rarely has checked out, and a repository nobody has cloned has only its branches.
The field suggests the clone and the branches that change the devbook.

```mermaid
flowchart TD
    T[The reader types in the source field] --> L[The suggestions narrow to the typed text]
    L --> N{Does the reader name a source?}
    N -->|no, leaves the field mid-search| X[Nothing switches]
    N -->|yes| H{Does the list hold it?}
    H -->|yes| S[The pane switches and says what it reads]
    H -->|no| G{Does GitHub have the branch?}
    G -->|yes| S
    G -->|no| R[Says so and leaves the source alone]
```

### Reviewing what a branch changed

```meta
type: sub-feature
depends-on: [.devbook/domain/devbook/features.md#choosing-where-the-devbook-is-read-from]
related: [.devbook/domain/devbook/requirements.md#reviewing-what-a-branch-changed, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md, .devbook/domain/devbook/context.md]
```

See what a branch did to the devbook before it is merged, commit by commit, in the
pane that already shows the branch. A pull request's diff shows Markdown as lines;
a devbook reviewer wants the chapters that moved and what moved in each.

```mermaid
flowchart LR
    B[The pane reads a branch] --> R[Review changes]
    R --> C[The branch's own commits, and the whole branch]
    C --> H[The devbook chapters it changed, other files counted]
    H --> S[One chapter compared section by section]
    R -. close, switch to the clone, or another repository .-> P[Back to the chapters]
```

## C4 zoom navigation

```meta
type: feature
depends-on: [.devbook/domain/devbook/features.md#rendered-devbook-documents]
related: [.devbook/domain/devbook/scenarios.md#explore-the-architecture-from-context-to-component, .devbook/domain/devbook/requirements.md#c4-zoom-navigation, .devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md, .devbook/domain/devbook/context.md, .devbook/design/accessibility.md#reduced-motion, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md]
```

```mermaid
flowchart LR
    L[Landscape: every system] --> C1[1 Context: one system]
    C1 -->|zoom in| C2[2 Containers: one system]
    C2 -->|zoom in| C3[3 Components: one container]
    C3 -->|zoom in| C4[4 Code: one component]
    C4 -. zoom out .-> C3
    C3 -. zoom out .-> C2
    C2 -. zoom out .-> C1
    C2 --- D[Dynamic: a numbered flow]
    C2 --- P[Deployment: one environment]
```

Walk the architecture one C4 level at a time, from the landscape down to a
component's code, and see beside every element the chapters, decisions and debt
about it. The architecture panel is one surface a reader zooms through: a zoom bar
names the element each level is about, an inspector lists what documents and
decides a selected element, and an overlay counts the decisions or open debt on
each card. The Code level is drawn from the source when opened. A decision, debt
record or arc42 chapter opened on the surface shows where it lands in the model.

## Technology view

```meta
type: feature
depends-on: [.devbook/domain/devbook/features.md#repository-devbook-areas]
related: [.devbook/domain/devbook/requirements.md#technology-view, .devbook/tech/technology-graph.md#graph, .devbook/design/component-libraries.md#diagram-and-graph-strategy, .devbook/design/color-scheme.md#chart-roles, .devbook/arc42/adr/0089-devbook-knowledge-where-it-is-read-from-indexed-and-annotated.md#8-a-refresh-is-never-a-precondition-and-every-reader-degrades-to-the-markdown]
```

See what a repository's technology stack rests on and what would break if one part
changed, in the Technology area. A layer file reads one technology at a time, but
a reader asks about the links: what sits under this, what uses it, and how far a
change travels.
[Five views](requirements.md#requirement-five-views-replace-the-atlas-and-layers-tabs)
answer from the dependencies each technology chapter already declares, so a
repository writes nothing new. They are an overview table, a technology's
dependencies hop by hop, a scatter of blast radius against depth, the stack by
layer, and one technology read through the lens its type chooses. Each view works
from a list as well as a pointer.

## Domain view by unit

```meta
type: feature
feature-flag: .devbook/domain/devbook/context.md#new-domain-view
depends-on: [.devbook/domain/devbook/features.md#rendered-devbook-documents]
related: [.devbook/domain/devbook/requirements.md#domain-view-by-unit, .devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md, .devbook/design/color-scheme.md#domain-view-element-tones, .devbook/design/color-scheme.md#the-brains-accent, .devbook/design/interaction-guidelines.md#devbook-status-marks, .devbook/domain/brain/features.md#repo-links-and-backlinks, .devbook/domain/devbook/features.md#remarks-on-a-chapter, .devbook/domain/devbook/scenarios.md#leave-and-resolve-a-remark-on-a-feature-card]
```

Read a repository's domain one unit at a time: the context map, then each bounded
context, then each file inside it. Every row in the Domain area's menu is a unit,
and the page it opens is drawn for the kind of file it is: a context's neighbours
and overview, its domain units with the rules that hold for them, its features, its
requirements with their proof, and its model. A reader who wants to know what a
context does reads its functional pages in the chapters' own words; a reader who
wants field types reads Model. Each page also shows the Brain notes and tasks
linking to it, and each card [its chapter's
remarks](requirements.md#requirement-a-card-carries-the-remarks-of-its-chapter).

### Behaviour view

```meta
type: sub-feature
feature-flag: .devbook/domain/devbook/context.md#behaviour-view
related: [.devbook/domain/devbook/requirements.md#behaviour-view, .devbook/domain/devbook/scenarios.md, .devbook/design/interaction-guidelines.md#group-shape-says-cardinality]
```

Read a context's features, requirements and journeys as one graph from one menu
row. Start from a feature, a requirement or a journey; every node unfolds from its
first line, a level at a time, and folds back at once. Each requirement shows how
far its proof reached, and a case a journey walks shows that part's screenshot.

## Instruction optimization

```meta
type: feature
feature-flag: .devbook/domain/devbook/context.md#instruction-optimization
depends-on: [.devbook/domain/devbook/features.md#repository-devbook-areas]
related: [.devbook/domain/devbook/domain.md#instruction-review, .devbook/domain/repositories/features.md#repository-devbook-folder-settings]
```

Review the working instructions as documents whose readers are mostly not people:
the coding agents read them on every run, each tool its own files. The area grows
by addition, because adding a rule feels safe and removing one feels risky.
Findings say what an instruction set costs, where it disagrees with itself, and
what would make it sharper. The repository owns every word, so a finding is a
proposal. Two costs are named apart: the [Context Load](domain.md#context-load),
and the person's cost of knowing which document to reach for. A smaller set that
leaves the agents worse is reported as a failure, not a saving.

### Instruction set inventory

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#instruction-set]
```

See every [Instruction Set](domain.md#instruction-set) the repository carries,
document by document, with what each costs to load and whether on every run or only on
the branch that reaches it. A document of a tool the product does not recognize is
listed as such and not dropped, because a new tool is a normal event.

### Context-load budget

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#context-load]
```

Weigh the instruction weight a repository loads on every run against a budget and rank
what carries it, heaviest first, with the one change that would lighten each. The
ranking follows what a line costs across the turns that pay for it, not its file's
length. A short document loaded every run outranks a long one reached twice a
month.

### Duplicate rule detection

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#instruction-alignment]
```

Surface a rule stated in more than one place, across two documents or twice inside
one, and name the single place that should own it. The same meaning in different
words matters most; identical sentences are the easy case. A candidate is offered
for judgement, not merged, because two rules that read alike may differ.

### Cross-tool alignment validation

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#instruction-alignment]
```

Check whether the instruction sets different tools read for one repository still
agree where they overlap, and surface a rule one tool is told and another is not.
Documents in [Instruction Alignment](domain.md#instruction-alignment) are not
duplicates, so a finding is a disagreement or an omission. Editing one of a pair
raises the other as unfinished work.

### Pointer and phrasing review

```meta
type: sub-feature
```

Judge the wording meant to do the work. A line pointing at a document elsewhere is
judged on whether it makes an agent reach for that document whenever it applies:
guidance that fires only sometimes fails unpredictably. A prohibition is offered
back as the wanted behaviour, so the banned one stays out of view.

### Prune candidates

```meta
type: sub-feature
```

Surface the lines that no longer earn their load: guidance the agent follows
untold, guidance gone stale against the behaviour it describes, and guidance that
copies what the repository's configuration, scripts or folder layout already
state. Each is a proposal; running the agent without the line settles whether it
changes anything.

### Reviewed change proposals

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#instruction-review]
```

Apply an accepted proposal one at a time on an explicit yes, with the previous
wording recoverable exactly. Then measure what the change did, and offer to
withdraw it when the effect is not an improvement. Code blocks, commands, paths and
error strings pass through a rewrite unchanged, because they have to be exact.

### Saving evidence

```meta
type: sub-feature
related: [.devbook/domain/devbook/domain.md#saving-evidence]
```

Show every claimed reduction with its [Saving Evidence](domain.md#saving-evidence).
A figure with none is not shown.

## Devbook retrieval

```meta
type: feature
related: [.devbook/domain/brain/features.md#topic-and-tag-grouping, .devbook/domain/devbook/features.md#repository-devbook-areas, .devbook/domain/work/features.task.md#search-filter-and-organize, .devbook/domain/devbook/context.md, .devbook/domain/devbook/requirements.md#requirement-a-source-with-no-database-is-named]
```

Find the chapter that answers a question across every area and every note at once.
Search works by the words a chapter uses. Results name the chapter they came from,
because a chapter address is what this context links by. Browsing needs no search.
A repository nothing has prepared has nothing to search yet, and search says so and
what would make it available.
