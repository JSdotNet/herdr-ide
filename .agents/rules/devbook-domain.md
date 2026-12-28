---
name: devbook-domain
description: Structure and authoring rules for the domain devbook folder, one folder per bounded context.
---

# Domain documentation (`domain/`)

`domain/` is the ubiquitous-language record of the domain model, organized by bounded context:
what the business means, and what must hold. It describes the agreed model, which may be
ahead of the code: a merged chapter the code does not implement yet is work to build. In a
repository that adopted the change lane, a model not yet built waits there instead. Load the relevant
context's chapters for domain work, and for implementation work that touches domain behaviour, an
aggregate boundary, or naming.

This file holds what every edit here needs. A host loads the part for the file it opens; read
the part yourself before you write such a file for the first time:

| File | Rule |
|---|---|
| `context.md`, `actors.md`, `dependencies.md` | `devbook-domain-context.md` |
| `domain.md`, `domain.<name>.md`, `model.md`, `model.<name>.md` | `devbook-domain-model.md` |
| `features.md`, `skills.md`, and their split files | `devbook-domain-features.md` |
| `requirements.md`, `requirements.<name>.md`, `domain.invariants.md`, `domain.<name>.invariants.md` | `devbook-domain-behaviour.md` |
| `scenarios.md` and its split files | `devbook-journeys.md` |
| `*.demo.html`, `demo.html` | `devbook-demos.md` |

## Structure

One kebab-case folder per bounded context, named as in ADRs and code, and nothing at the root
of `domain/`:

```
.devbook/domain/<context>/
  context.md            # the root document: boundary, flags, settings, whitebox
  domain.md             # the model: aggregates, services, events, terms
  domain.invariants.md  # what the types on domain.md guarantee, one rule per chapter
  actors.md             # optional, once context.md is too small for them
  features.md           # what a user can do, in business language
  skills.md             # instead of features.md, where the product is procedures
  requirements.md       # what the features promise, one SHALL sentence per chapter
  scenarios.md          # optional: the end-to-end journeys; runs in scenarios/<journey>/
  model.md              # the structure, as a class diagram
  dependencies.md       # optional, once context.md is too small for them
  demo.html, <page>.demo.html   # optional: the click demos
```

- Start a context with `context.md`, `domain.md`, `model.md`, `features.md` or `skills.md`,
  `requirements.md`, and `domain.invariants.md`.
- A context may add a page for what no listed file holds: kebab-case name, a file-level block
  whose `type` is the filename, a title that names its subject, `##` sections without blocks. It
  needs no declaration and reads after the listed files.
- Files read in the order above, a split file directly after the one it is named after and an
  invariants subpage directly after its page. Contexts read alphabetically.

**Behaviour lives in the behaviour files, not in prose.** The prose chapters keep why a thing
exists, who works with it, its boundary, its lifecycle, and its names. Every rule that is either
kept or broken is one chapter: a requirement, promised to someone outside, in `requirements.md`;
an invariant, guaranteed by a type, in the invariants subpage of the page its aggregate is on.
Each points at the prose chapter it belongs to through `related`, and that chapter points back.

**A diagram opens the chapter of what moves,** directly under its `meta` block; the prose after
it says only what the picture cannot. A chapter with two heads each with a bold line. There is
no flow page:

| The diagram draws | It opens |
|---|---|
| One aggregate's or entity's states | That chapter on its domain page |
| A process one capability runs, or a value it derives | The domain service that owns it, else the feature or skill |
| How the context's processes hand over, or a sequence of its components | `context.md`: after the boundary, or as a `dynamic` view in `## Runtime` |
| A path across contexts | `architecture/`'s runtime view, as a `dynamic` view |

A rule a transition enforces stays an invariant or a requirement, linked under the diagram. A
process no chapter owns is a modelling question, settled before the diagram is placed.

**A split file holds one chapter of the file it is named after.** `domain.md`, `features.md`,
`skills.md`, `requirements.md`, `scenarios.md`, and `model.md` split as `<file>.<name>.md` when
the file stops being readable or readers arrive for one chapter. The chapter moves, never
copies, and keeps its heading, block, and sub-chapters; the file keeps the `type` of the one it
came from. An aggregate split out of `domain.md` takes its invariants along, to
`domain.<name>.invariants.md`. A base file emptied by splits may go, except `domain.md`, which
keeps the shared groupings and the terms. `scenarios.<name>.md` alone may hold several chapters,
the journeys of one subject. `context.md` never splits. A rule or skill that names a
base file means its split files too.

## Types and titles

| Level | Values of `type` |
|---|---|
| Chapter | `aggregate`, `entity`, `value-object`, `enum`, `shared-value-objects`, `shared-enums`, `ubiquitous-language`, `domain-service`, `domain-event`, `feature`, `sub-feature`, `requirements`, `requirement`, `invariants`, `invariant`, `scenario`, `feature-flag`, `setting`, `user`, `organisation`, `technical`, `term` |
| File | `context`, `domain`, `actors`, `features`, `skills`, `requirements`, `invariants`, `scenarios`, `model`, `dependencies`, or an additional page's own filename |

- Every chapter of a listed type carries a block, and every file its file-level one, per
  `devbook-chapter-metadata.md`. A file's `type` matches its filename; a trailing `.invariants`
  makes it `invariants`.
- A heading is the name only. A title says what the page holds: `context.md` the context's name,
  every other base file its kind (`# Features`), every invariants subpage `# Invariants`, a
  split file its chapter (`features.checkout.md` is `# Checkout`), a scenarios split its subject. Write it in the folder's
  language. Retitle an older file when it is next edited, never by a sweep.
- Any chapter may carry `aliases`: plain strings the thing is also known by, such as a class
  name or a consumer's word. Never a reference, and never on the file-level block.
