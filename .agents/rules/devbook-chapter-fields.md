---
name: devbook-chapter-fields
description: The meta fields most chapters do not carry — date, number, index, c4, code, slo, severity, ext — with sync units, where removed fields went, reading order, and the derived index.
---

# Less common chapter fields

Beside `devbook-chapter-metadata.md`, before writing one of these fields or changing a folder's
reading order.

## Fields

- **date** (optional) — the calendar day this chapter or file records, in
  `YYYY-MM-DD` form: the day a decision was taken, debt was logged, or a record
  was dated. It is **not** a last-modified timestamp — git already knows that,
  and a hand-maintained one goes stale the first time someone forgets. Set it
  where the date is part of the content (a decision record's newest decision, a TDR's logged
  date) and omit it everywhere else. Available in every folder.

- **slo** (optional, `arc42/` quality scenarios only) — the production alert
  that watches a quality scenario once it ships, one name as the monitoring
  system knows it:

  ```text
  slo: catalog-search-latency-p95
  ```

  It names something outside the corpus, so it draws no edge. The check reports
  a list, an empty value, and the field anywhere but a chapter of arc42
  chapter 10 below its title. Omit it while no alert watches the scenario.
- **number** (optional, **file-level blocks only**) — this document's number
  within its directory, as a single non-negative integer: arc42 chapter 9,
  an `ai/` usage file. A numbered filename (`09-architecture-decisions.md`)
  supplies the number on its own, so the field is only needed when the
  filename does not carry one, or carries the wrong one. A decision or debt
  record never carries it: its number is its filename, per `devbook-arc42.md`. See
  "[Where reading order comes from](#where-reading-order-comes-from)".
- **index** (optional, **file-level blocks only**) — how this document steers
  the generated outline. `index: root` makes it its directory's entry point, so
  it sorts first; `index: exclude` keeps it out of `_meta/index.json` altogether
  while leaving it in the reference graph. Omit the field for an ordinary listed
  document, which is nearly every file.
- **c4** (optional, `arc42/`, `domain/`) — the C4 model elements this chapter or
  file is about, as bare identifiers of `.devbook/arc42/workspace.dsl`:
  `c4: [backlog.cloud.api]`. Each must name an element the workspace defines.
  Like `tests`, the entries are not `<path>#<heading-slug>` references; each one
  is an edge to an element, and an element's chapters, records, and code are
  read back along those edges, never stored on it.
- **c4-touches** (optional, `arc42/`, `domain/`) — the elements this chapter's
  consequences name but its decision is not about, in the form of `c4`. An
  element belongs in one of the two fields, never both.
- **code** (optional, the top-level block of a `domain/<context>/context.md` or an
  `arc42/building-blocks/<slug>.md` file only) — the repository-relative folders that
  hold the context's code, or the code that wires a building block in:
  `code: [src/Modules/Orders]`. Folders, never files. The chapter names its element
  in `c4` beside it, per `devbook-arc42.md`.
- **severity** (required on an `arc42/tdr/` debt record, and nowhere else) — `low`, `medium`, `high`, or
  `critical`: what the debt costs while it stands. A record without it is reported as a
  warning, never an error, so a debt set written before the field keeps validating until each is ranked.
  Where the debt stands — identified, planned, in progress, resolved — is the
  host's state, per "Moved to tooling" in `devbook-chapter-metadata.md`.

- **ext** (optional) — the extension namespace: state owned by a plugin layered
  on top of devbook, not by devbook itself. Keys are dotted and namespaced by
  their owner, `ext.<plugin>.<key>`, because the block grammar is flat:

  ```text
  ext.some-plugin.checked: 2026-09-17
  ```

  The generator carries every `ext.*` key through **untouched and unvalidated**
  and produces no graph edge from any of them — it has no opinion on what the
  values mean, and gathers them under one `ext` key on the node so a consumer
  can hand the block back to its owner. Nothing about them is checked, including
  the omit-when-empty rule that governs every other field.

  That is deliberate: without it, an extension that needs to remember one fact
  about a chapter would force a devbook schema change, a contract bump, and a
  migration in every consuming repository. Namespace by the owning plugin so two
  extensions never collide — this file states that convention and the tooling
  does not enforce it, because enforcing it would mean validating the one field
  that must stay opaque.

  Never move a devbook field into `ext` to dodge a rule, and never read another
  plugin's `ext` keys as if they were schema.

`number` and `index` are file-level only because they place the *document* in
its directory. A chapter's position is already its position in the document.

## Where each removed field went

| Field | Where it went |
|---|---|
| `status` in `domain/`, `arc42/`, `design/`, on a journey, on a change's `proposal.md` | Nowhere for an ordinary chapter. A decision record's `proposed` is the host's state while its pull request is open; a change proposal's `draft`, `approved`, `accepted` are the host's, over the proposal's fingerprint. A chapter that should no longer be followed is removed by a change's `REMOVED` delta, per `devbook-changes.md` |
| `status` on a debt record | The host's state for the record. The record's prose says what resolved it |
| `approved-by`, `approved-at`, `approved-hash`, `accepted-by`, `accepted-at`, `accepted-hash` | The host's state for the change proposal, keyed by the fingerprint of the devbook plugin's `resources/chapter-fingerprint.md` |
| `.devbook/statuses.json` | The host's configuration per product. The check no longer reads the file |
| `sync` | Backlog's direction map per repository and folder |
| `issue` | The tracker's reference to the chapter |
| `effort` | A change proposal's tasks, and the work item each becomes |
| `roadmap` | Dropped. Backlog's goals and roadmap plans group the work |
| `change` | Dropped. Git history and the archived change folder record the merge |

## Sync units

The converters and `verify-change` read a chapter together with what it owns,
as one **sync unit**: an aggregate with the entities, value objects, and enums
it owns, the domain events it raises, its invariants, and the requirements and
terms that name it; a domain service the same way; a feature with its
sub-features and requirements; one `feature-flag` or `setting` chapter; one
`user` or `technical` actor chapter; one `arc42/building-blocks/<name>.md` file;
one `##` component chapter of `design/component-libraries.md`. An
`organisation` roots no unit. `.devbook/_tools/devbook-meta/units.mjs` lists
the units and groups them; which units a sweep levels, and which way, is
Backlog's and never a field.

A `domain-event` chapter names the `aggregate` or `domain-service` that raises
it in `related`. That entry is what places the event in its unit; an event
without it is reported and belongs to none.

## Where reading order comes from

Files in a devbook folder have an intended reading order that alphabetical
sorting does not capture — `domain/` reads `context` → `domain` → `features`
before `model`, not alphabetically, and TDR 10 comes after TDR 7 rather than
after TDR 1.

That order is never declared by *listing siblings* in one document's block. It
comes from the folder convention, and from what a document says about **itself**
— its number, or that it is its directory's entry point.

Per directory, `_meta/index.json` is generated like this:

1. **The root document sorts first** — the file declaring `index: root`, or
   failing that the entry point its folder convention names:

   | Directory | Root document by convention |
   |---|---|
   | `domain/` | none — its bounded contexts sort by name |
   | `.devbook/domain/<context>/` | `context.md` |
   | `tech/` | `technology-graph.md` |
   | `design/` | `README.md` |
   | `ai/` | `adoption-map.md` |
   | `arc42/` | none — declare `index: root` if the directory has one |

   A directory the convention covers but whose root document is missing is
   reported as a warning. `index: root` overrides the convention, and two of
   them in one directory is an error.

2. **If anything left carries a number, the directory is a numbered set** and
   sorts by that number ascending — arc42 chapters, ADRs, TDRs, `ai/` usage
   files. The number comes
   from the `number` field, or from a numbered filename when there is no field:
   `09-architecture-decisions.md`, `0007-no-retry-budget.md`, and
   `TDR-0007-no-retry-budget.md` all read as numbers. Numbering by filename is
   worth preferring, because it is the ordering a reader sees in a directory
   listing too. Two documents claiming one number is an error; anything
   unnumbered is filename-sorted after the numbered run.

3. **Otherwise the folder convention orders it**: that folder's prescribed files
   in the sequence its instructions file documents in its **Structure** block —
   `domain/`'s `domain` → `actors` → `skills` → `features` → `model` →
   `dependencies`, `design/`'s principles-then-tokens run, `tech/`'s `shared.md`
   first and `tooling.md` last — with anything else filename-sorted in between.

4. **A directory that is neither numbered nor covered by a convention sorts by
   filename.**

`index: exclude` drops a document from the outline entirely. It stays a node in
`graph.json`, because it is still real content that other chapters may
reference — it is just not something a viewer lists.

Nothing here lists a directory's contents from inside one of its documents, so
adding or removing a file needs no edit to any *other* file.

Reading order used to be declared in an `order` field on the file-level block,
listing the names of a directory's other entries. That field is **removed** from
the schema: a metadata block describes the thing it sits under, and a
directory's reading order is not a property of one document inside it. A block
that still carries `order` is a validation error — delete it, and use `number`
or `index: root` if the order it declared is not what the rules above produce.

The convention's own part of this lives in the `DIRECTORY_CONVENTION` table in
`.devbook/_tools/devbook-meta/outline.mjs`. Keep that table and the folders'
**Structure** blocks in step with each other.

## Derived metadata index

These metadata blocks are checked by `.devbook/_tools/devbook-meta/build.mjs`,
which builds the reference graph and the reading outline to do it. A reader
outside the repository's tools may ask the same tool to write them, with
`--write`, as derived indexes — one set per devbook folder plus a
repository-wide rollup:

```text
.devbook/_meta/graph.json          # reference graph, all adopted folders
.devbook/_meta/index.json          # reading outline, all adopted folders
.devbook/arc42/_meta/graph.json   # arc42/ only
.devbook/arc42/_meta/index.json
.devbook/domain/_meta/…
.devbook/tech/_meta/…
.devbook/design/_meta/…
.devbook/ai/_meta/…
```

Only folders the repository actually has produce a scope.

Run the check whenever a chapter or file is added, renamed, or re-linked:

```bash
node .devbook/_tools/devbook-meta/build.mjs --check
```

The indexes are derived output — never edited by hand, never written in a session,
and never committed. CI (`.github/workflows/devbook-meta.yml`) fails when a reference
does not resolve. See
the devbook-meta tooling README (`.devbook/_tools/devbook-meta/README.md`) for the output shape.
