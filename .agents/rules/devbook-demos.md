---
name: devbook-demos
description: What a click demo is, where it lives, what it is named after, and how the demo and playthrough fields and its walkthroughs link it to chapters and journeys.
---

# Demos

**A demo is the one HTML file a context holds.** It is the agreed, clickable
picture of what a person sees, and it is not a chapter: it carries no `meta`
block, has no reading position, and names no page but the journey part a
linked walkthrough's `part` plays and the journey a playthrough's `journey`
plays. Its name says what it belongs to:

| Name | Belongs to |
|---|---|
| `demo.html` | The context itself, counted with `context.md`. One per context with a user interface. |
| `<page>.demo.html` | `<page>.md`, beside it. |
| Any other `*.demo.html` | The chapters whose `demo` field names it, per "The fields" below. |

A page-named demo pairs the way an invariants subpage does: it exists only
beside its page, and a split moves it with the chapter — splitting `## Checkout`
out of `features.md` moves the checkout screens from `features.demo.html` to
`features.checkout.demo.html` in the same change. There is no product-level
demo; screens that cross contexts belong to the demo of the context the walk ends in.

A demo under `domain/` carries exactly one variant: the agreed one, with every
alternative a prototype tried trimmed out before it lands. Its hard-coded data
is at real density — as many rows, as long a name, as deep a history as the
product shows — because a screen agreed over three tidy rows is not the screen
people will use.

The file is one HTML document built on the repository's demo template,
`.devbook/design/demo-template.html`: every style, script, and image inline and
nothing fetched, the template's managed region kept byte for byte, and no
`<script>` outside it except `demo-model` and `demo-meta`. It aims at 500 KB and may exceed it.
Only `/prototype` writes one. It lands as a copy of a prototype trimmed to the
agreed variant, by whichever route its author picks: directly, in a `flow-spec`
pull request whose description records the verdict — the question and its
answer — or, where the change folder is adopted, as a demo delta of a change,
per `devbook-changes.md`, with the verdict in the proposal's `Why`. Both routes
are equal, and neither is owed the other. Once landed it is never edited in
place: a revision starts from a new prototype of the current demo. The one exception
is the managed region: `demo-template.mjs --refresh` rewrites it in every demo
from the template, and touches nothing else in the file. The region stands outside
the page's fingerprint, so a refresh lifts no approval.

## The fields

- **demo** (optional) — list of the places in a demo that show what this
  chapter or file claims, each `<path>#<id>`: the repository path of a
  `*.demo.html` and the id of a screen, a state, or a walkthrough its
  `demo-model` lists, or the bare `<path>` for the demo as a whole:

  ```text
  demo: [.devbook/domain/ordering/features.demo.html#checkout, .devbook/domain/ordering/features.demo.html#checkout-declined]
  ```

  Available on any chapter in any folder, and on the file-level blocks of a
  change's `proposal.md` and `solution.md`, per `devbook-changes.md`. A
  walkthrough is **free** or **linked**:

  - A **free** walkthrough carries its own `text` per step. A requirement names
    one per inline Given/When/Then scenario, beside its `tests`: the walkthrough
    shows the case, the test proves it, and its id is that scenario's slug.
  - A **linked** walkthrough shares its journey with a journey's part. It
    keeps its own `id` and adds `part: "<scenarios file>#<part>"`, the link,
    written from the demo's folder or as a repository path, and
    `signature: "<8 hex>"`, the journey signature its text was copied at. Each step
    adds `step`, the 1-based index of the part step it shows — ascending, and
    a part step may be left out — and keeps
    `screen`, `anchor`, `role`, `flags`, and `text` — an embedded copy of that
    step's English text, so the demo plays with nothing fetched. Its screens'
    copy still follows `domain.md`'s language. A `signature` that is not the
    journey's current one makes it stale until its text is re-copied.
  - A **playthrough** plays a whole journey end to end. It keeps its own `id`
    and adds `journey: "<scenarios file>#<journey>"`, written as `part` is, and
    the journey's `signature`. Each step adds `part`, the anchor of the part it
    shows, and `step`, that part step's 1-based index, in the journey's order —
    a part step may be left out, a whole part is warned — and embeds that step's
    text as a linked walkthrough does. A walkthrough carries `part` or
    `journey`, never both.
  - A requirement whose `#### Scenario:` is a `Proved by:` line gets its
    walkthroughs derived, the way its `e2e` test is: every walkthrough in any
    `*.demo.html` under `domain/` whose `part` names that part. A hand-written
    walkthrough entry on such a requirement is redundant (warning); only an
    inline case's walkthrough is written by hand.

  The shape is the authoring reference opening the demo template. Quote an
  address whose `flags` lists more than one key, since a comma otherwise ends
  the entry. Links run from Markdown to the demo; the one link out of a demo
  is a linked walkthrough's `part`, which names the journey part it
  plays. Beyond it a demo names no chapter, and its own metadata script,
  `<script type="application/json" id="demo-meta">`, holds `question` — the one
  question it was prototyped to answer — and nothing else: no stage, status,
  verdict, or page, because where the file sits already says which it is. Omit the field
  entirely when no demo shows the chapter.
- **playthrough** (optional, `domain/` `feature` and `sub-feature` chapters
  only) — list of the playthroughs the feature's page shows, each
  `<path>#walkthrough/<id>`: a demo's repository path and the id of a
  playthrough its `demo-model` lists, whole — no step and no query:

  ```text
  playthrough: [.devbook/domain/ordering/features.demo.html#walkthrough/retry-a-declined-card]
  ```

  The journey it plays names the feature in its `related` (warning
  otherwise). A tool that shows the page offers the first entry, and the
  demo is folded into the chapter's fingerprint as a `demo` entry's is. When
  it plays is the host's — spec-manager, Backlog — through devbook's
  `devbook.demo.address@1` contract; how it looks is the repository's demo
  template's. Omit the field when no playthrough walks the feature.
