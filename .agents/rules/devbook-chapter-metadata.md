---
name: devbook-chapter-metadata
description: Common per-chapter and per-file metadata convention for domain/, arc42/, tech/, design/, and ai/, so tooling can parse kinds, ratings, dependencies, and cross-references.
---

# Chapter and file metadata

Tools read `domain/`, `arc42/`, `tech/`, `design/`, and `ai/` as well as people do. So every
**chapter** in them carries a small `meta` (YAML) block directly under its heading, and every
**file** carries one directly under its top-level `#` heading.

This file holds what every edit needs. A host loads each part below when it opens a matching
file; read the part yourself before you write what it governs anywhere else:

| Before you write | Read |
|---|---|
| A `tests` entry | `devbook-chapter-tests.md` |
| `date`, `number`, `index`, `c4`, `c4-touches`, `code`, `slo`, `severity`, or `ext`, or a change to a folder's reading order | `devbook-chapter-fields.md` |
| A `demo` or `playthrough` entry, or a demo | `devbook-demos.md` |
| A journey | `devbook-journeys.md` |

## Which headings are chapters

- `domain/` — every `##` that has a type, and each sub-chapter that has a type of its own, per
  `devbook-domain.md`. Entities, value objects, and enums inside an aggregate each carry their
  own block.
- `arc42/<nn>-<name>.md` — the file's top-level chapter, and any `##` that is independently
  trackable.
- `tech/<layer>.md`, `ai/<nn>-<part>.md`, and `ai/concepts.md` — each `##`, one graph node per
  chapter.
- `design/<name>.md` — the top-level chapter and every `##`. A `###` carries a block only when
  it needs its own cross-references.

These sections are structural and carry **no** block of their own; never demote one to a bold
label: the `##` sections of `domain/`'s `model.md` and its split files, `dependencies.md`, and
any additional page; `context.md`'s `## Interfaces`, `## Structure`, `## Runtime`, and
`## Dependencies`; `## Rights` beside the actors; a requirement's `#### Scenario:` cases; those of `tech/technology-graph.md`, and of `ai/adoption-map.md`; and a journey's
`###` parts, which stay addressable as `<scenarios file>#<part>`.

## Chapter metadata block format

Place the block immediately after the heading, before any prose:

```markdown
## Order

\`\`\`meta
type: aggregate
\`\`\`

Prose for this chapter starts here.
```

- `type` is required in `domain/`, `tech/`, and `ai/`. `design/` types its requirement chapters
  only, and `arc42/` has no `type`: setting it there is a warning.
- `rating` is required on every block in `tech/` and `ai/`, and exists nowhere else.
- Every other field is written only when it has a value. Omit an empty list or a null.
- **The fence stays even when the block is empty,** as in `arc42/` and on most `design/`
  chapters. It is what makes the heading an addressable chapter: deleting it drops the chapter
  out of the graph and breaks every reference to it.

## Headings carry the name, `type` carries the kind

Write `## Order` with `type: aggregate`, never `## Aggregate: Order`: a reclassification is
then a one-line edit and no anchor moves. A heading that names a **grouping** keeps its text,
because that is its name: `## Shared Value Objects`. `### Requirement:`, `### Invariant:`, and
`#### Scenario:` keep their prefix in `domain/` and, for requirements, in `design/`: the shape
is OpenSpec's, and a tool that reads OpenSpec finds them by it.

## File-level metadata block

Place it immediately after the `#` heading, before any blockquote summary, prose, or first
chapter. It uses the same fields and the same omit-when-empty rule, and describes the document
as a whole: a file-level `rating` or `tests` is set independently of its chapters'.

- A file's relationships are expressed through `related` alone. These fields are
  chapter-scoped and never used at file level: `depends-on`, `aliases`, `feature-flag`,
  `setting`, `role`, `key`, `default`, `scope`, `rule`, `version`, `alternatives`, `stage`,
  `substage`, `layer`, `feeds`, `evidence`.
- An `arc42/` file is exactly one top-level chapter, so its one block serves as both. Never
  add a second.

### Where the folders live

The five folders live under one `.devbook/` parent and drop the dot: `.devbook/domain/`, never
`.devbook/.domain/`, which resolves to nothing, nor a root-level `.domain/`, which is an error.
A proposed change lives outside the parent, in `openspec/changes/<name>/`, per
`devbook-changes.md`; it is checked but is no part of the graph.

### Chapter and file references

A chapter's address is its repository path plus the GitHub-style slug of its heading,
`.devbook/domain/order-management/domain.md#order`; a file's is the bare path. Use these forms
in `related` and in every folder-specific reference field, such as `depends-on`.

A reference runs from a change to the devbook, never the reverse: a `related`, `depends-on`, or
prose link into `openspec/changes/` is an error. A delta may name a chapter its own change adds,
by the path it lands at.

### Fields

- **type** — what kind of thing this chapter or file *is*. Each folder's own rule defines its
  values, with a separate set for files where it has one.
- **rating** — the adoption rating of a technology, or of a way of working with one:
  `candidate`, `trial`, `adopted`, `hold`, or `retired`. The ladder is fixed. An unrated
  technology is not the same as a `candidate` one, so the rating is always stated.
  `devbook-tech.md` and `devbook-ai.md` say what each word means in their folder.
- **related** — list of references this chapter or file points to for context, without a hard
  dependency. The cross-folder tag, available everywhere.
- **tests** — list of the test cases that assert what this chapter or file claims, each
  `<level>:<runner>:<selector>`, such as `unit:dotnet:Ordering.Domain.Tests.OrderTests`. A test
  identifier, never a chapter reference. Refused on a journey, which is the test itself.
- **demo**, **playthrough** — the places in a click demo that show the chapter.

Folder-specific fields are defined in that folder's rule. Do not invent a field: add it to this
file, or to the folder's rule, first. A plugin on top of devbook keeps its state under
`ext.<plugin>.<key>` instead.

## Moved to tooling

A block describes content, never a workflow over it. A merged chapter is in force: no field
says it is a draft, approved, or on its way out. The host that runs the workflow keeps the state
of the three subjects that have one — a change proposal, a decision record under discussion,
and a debt record — and answers `devbook.decision@1`. A chapter that no longer holds is removed
by a change's `REMOVED` delta.

So these fields are errors, each naming the migration that deletes it: `status` (renamed
`rating` in `tech/` and `ai/`), the `approved-*` and `accepted-*` fields, `sync`, `issue`,
`effort`, `roadmap`, `change`, `review`, `reviewer`, `review-at`. Never move one into `ext` to
keep it. Where each went is in `devbook-chapter-fields.md`.

## When you edit

- Write the file-level block and the chapter block in the same change as the content.
- A renamed heading or a moved file changes its address: update every reference to the old one,
  in any relation field, in the same change.
- Remove a `tests` entry in the same change that removes or renames the test.
- Run the check, which fails on a reference that does not resolve:

```bash
node .devbook/_tools/devbook-meta/build.mjs --check
```
