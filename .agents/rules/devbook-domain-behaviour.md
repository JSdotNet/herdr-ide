---
name: devbook-domain-behaviour
description: Authoring rules for a bounded context's requirements.md and its invariants subpages — requirements, scenario cases, invariants, where each is enforced, and what proves it — with the template of each.
---

# Requirements and invariants

Beside `devbook-domain.md`, for `requirements.md`, `domain.invariants.md`, and their split files.
The `tests` format is `devbook-chapter-tests.md`'s, a journey `devbook-journeys.md`'s.

## What belongs where

**Invariants are a subpage of their domain page.** `domain.invariants.md` holds
the rules of the aggregates and domain services on `domain.md`, and
`domain.order.invariants.md` those of the aggregate on a split `domain.order.md`.
The name is the pairing: a reader who opens a domain page finds its rules one
file over, and splitting an aggregate out of `domain.md` moves its invariants
chapter to the new page's subpage in the same change. A subpage exists only
beside its page and only when that page's aggregates have rules; it is never
split on its own. Requirements keep their own file, because they pair with a
feature and a feature does not live on a domain page.

The two words are not a house style. A **requirement** is what the product
promises someone outside it, and the word is OpenSpec's, kept along with its
`### Requirement:` / `#### Scenario:` file layout so a tool that reads OpenSpec
reads these files. An **invariant** is what a type guarantees no matter who
calls it, and the word is DDD's, because that is the question the model is
asked and the aggregate is the thing that answers it. The distinction is not
about importance: it is about who is held to the rule, and it decides where the
rule sits and what proves it.

**The level of proof follows the file.** A requirement's `tests` are `seam`,
`integration`, or `e2e` — it is a promise to someone outside, so what proves it
reaches the product through a surface that someone uses: `seam` drives the use
case through its public surface with its ports faked, `integration` crosses real
infrastructure, as a policy reached by a scheduler, a callback, or another
context does, and `e2e` drives the product the way that someone drives it. A
requirement with a `Proved by:` case also owes its journey's `e2e` entry. An
invariant's `tests` are `unit`: it is what the type guarantees, and a test that
has to start the product to reach it is not asserting the guarantee. A rule
chapter with no `tests` link, or whose links disagree with its file, is reported
as a warning while `policy["testing.level"]` is below 2 and as an error from 2,
so a repository tightens the rule when it is ready to keep it.

**A domain service's rules split by who is held to them.** A service that
reacts — a policy, a process manager — makes a promise about what happens when
something occurs, and that promise is a **requirement** of whatever it acts on:
it goes in `requirements.md` under the feature the reaction belongs to. The
rules the service enforces itself, the ones it will not let a caller break, are
**invariants** and get a `## <ServiceName>` chapter in the invariants subpage of
its domain page, like an aggregate's.

A rule keeps the claim; the reason it exists lives where the reason was
decided. When a rule exists because of an architecture choice — orders are
accepted while shipping is down because the messaging record chose to queue
them — its `related` names that `arc42/adr/` record and the chapter writes no
why sentence of its own, because a paraphrase goes stale when the record
changes and the record does not know it is quoted. The record links the rule
back, per `devbook-arc42.md`.

## File responsibilities

- **requirements.md** — What the context's features guarantee, one chapter per
  feature. Each `## <Feature>` chapter carries `type: requirements` and a
  `related` reference to the feature chapter in `features.md` or `skills.md`;
  the feature chapter points back the same way.
  - **`type: requirement`** — one `### Requirement: <name>` chapter per rule,
    holding exactly one SHALL sentence and nothing else, with one
    `#### Scenario: <name>` per case beneath it: Given, When, Then, one clause
    per line. A chapter with two SHALL sentences is two requirements, and
    neither can be accepted on its own. The check reports a requirement of more
    than one sentence, a SHALL sentence past `policy["prose.shall"]` words
    (default 40), a case past `policy["prose.scenario"]` (default 45), and a
    step that joins two clauses with a semicolon or a comma and a conjunction.
  - A case a journey proves holds one line instead of its own steps:
    `Proved by: <scenarios file>#<part>`, written from the requirement's folder
    — `scenarios.md#<part>` — or as a repository path. Only the requirement's
    happy path is such a case; its edge cases stay inline, proved at `seam`. A
    part proves cases in its own bounded context only: a pointer into another
    context's journey is a warning below `policy["testing.level"]` 2 and an
    error from it. Behaviour is written once, in the
    journey: a case with a `Proved by:` line and its own Given/When/Then is an
    error, and so is a pointer that names a journey rather than one of its
    parts. One case points at one part; one part may prove several
    requirements, and one requirement may point at parts of several journeys.
    The case heading names the case in the requirement's words, the part in the
    journey's words, and the two may differ.
  - A `Proved by:` case counts as a scenario for the coverage warning, and the
    requirement's `e2e` `tests` entry is derived from it and the spec that
    implements the journey, and its `demo` walkthroughs from the walkthroughs
    linked to the part, so neither is written by hand. A part no case points
    at is reported as unclaimed. Inline Given/When/Then stays valid for a
    requirement with no journey yet, and for every edge case. In a context that
    already has a journey, the check lists a requirement none of whose cases
    points at a part once, at `info`, at its first case: its happy path is a
    candidate to move into a part, never a warning.
  - `tests` on a requirement chapter are `seam`, `integration`, or `e2e`; one
    with a `Proved by:` case also carries the derived `e2e` entry, so a missing
    spec for its journey is reported against the requirement.

- **domain.invariants.md**, **domain.<name>.invariants.md** — What each
  aggregate on the domain page it is named after enforces, one chapter per
  aggregate. Each `## <AggregateName>` chapter carries `type: invariants` and a
  `related` reference to the aggregate chapter on that page; the aggregate
  chapter points back. A chapter whose aggregate is on another page is reported
  as a warning. A domain service that enforces rules of its own gets a chapter
  here too, pointing at its `domain-service` chapter, and so does each shared
  grouping whose types enforce rules of their own — a `## Shared Value Objects`
  or `## Shared Enums` chapter in `domain.invariants.md`, pointing at the
  grouping on `domain.md`, which points back.
  - **`type: invariant`** — one `### Invariant: <name>` chapter per rule: one
    sentence stating a claim that is either true or false, in the domain's own
    words, with the rejection code in parentheses where the type has one
    ``(`order-already-confirmed`)``; optionally one sentence of why, or none
    when `related` names the decision record that carries it; then an
    `Enforced at:` line naming where the guarantee is made — `constructor`, a
    named transition (`Confirm()`, `AddLine()`), `all mutations` where it
    genuinely holds across every one, or `open` for a rule nobody has settled.
  - An invariant has no `#### Scenario:`. The claim already is the case, and
    its proof is the `unit` test in `tests`, which names it; Given/When/Then
    belongs to requirements. A scenario an older chapter still carries is left
    alone and never required.
  - `tests` on an invariant chapter are `unit`.
  - `rule` names the code rule that enforces the invariant, by its id
    `<context>.<aggregate>.<rule>`, per "The `rule` field" below; omit it
    while no named rule does.
  - The rules an owned Entity or Value Object enforces are chapters here too,
    under the aggregate that owns it; `Enforced at:` names the type.
  - The rules a **shared** Value Object or Enum enforces sit under the
    `## Shared Value Objects` or `## Shared Enums` chapter of
    `domain.invariants.md`, never under an aggregate that uses the type and
    never copied under each; `Enforced at:` names the type.

## Rules

`requirements` and `invariants` are each in both sets, and mean the same
thing at both levels: the file holds a context's, a `##` chapter holds one
feature's or one aggregate's. Everywhere else the two levels have disjoint
vocabularies, so the repetition is worth naming — a `## <Feature>` chapter in
`requirements.md` is `type: requirements`, plural, and only the
`### Requirement:` chapters under it are `type: requirement`.

`### Requirement:`, `### Invariant:`, and `#### Scenario:` carry the kind in the heading because that heading shape is
OpenSpec's, and keeping it is the whole reason these two files exist in this
layout: a tool that reads OpenSpec finds the requirements in a devbook
repository without being taught anything. The cost is one prefix in three
heading kinds, paid once, and their anchors carry it —
`domain.invariants.md#invariant-an-order-cannot-be-confirmed-twice`. No other
`domain/` heading may take a prefix on the strength of this one; the
exception is bought by an external format, not by taste.

- One rule per chapter, in both files. A chapter holding three related rules
  cannot be checked, enforced, or accepted as one thing, and it is a chapter a
  brief has to split before it can quote it. A requirement states its one rule
  as a single SHALL sentence; an invariant as a single claim that is either
  true or false, in the domain's own language.
- `Enforced at:` is the line prose loses, and every invariant chapter carries
  one. An invariant is what the type guarantees no matter who calls it, and
  *where* it is guaranteed is what tells an `apply-change` pass whether a guard
  clause belongs in the constructor or in one transition. A rule whose
  enforcement point cannot be named is usually a caller's rule rather than an
  invariant — see `assets/code-sync-protocol.md`. A requirement carries no such
  line: it is a promise about the product, and where it is kept is the
  implementation's business.
- A rule that is **not yet settled** is an invariant chapter with `open` on its
  `Enforced at:` line and the open question itself raised as a `question` review
  note on its address, through `devbook.decision@1`. A requirement not yet
  settled is the same, its open question a `question` note. This is the hot spot of an Event
  Storming session kept in place rather than resolved by guessing, and it is
  where `assets/code-sync-protocol.md` means a rule to go when it says to record
  it as an open question instead of capturing it as fact.

  An `open` rule does not stop the aggregate being the current model — a model
  can be the current one and still carry a known unanswered question. It does
  stop that one rule being *built*: an `apply-change` pass names it as needing a
  decision instead of briefing an implementation of a rule nobody has agreed.
- A `#### Scenario:` is a case of its requirement and carries no metadata block: nothing
  addresses one, and a brief quotes the requirement with its scenarios. The check warns on each,
  as on every structural heading; the warning is expected.
- A requirement with no scenarios is reported as a coverage warning. A promise
  with no case that exercises it is a sentence nobody can tell has been broken,
  and one a brief cannot derive an acceptance check from. It is a warning and
  not an error because the rule is still worth recording before its cases are
  written — but a chapter left that way is not finished. A requirement that no
  longer holds is removed by a change's `REMOVED` delta, not kept with a
  warning on it. An invariant with no
  scenarios is complete: its claim and its rejection code are the check.
- `tests` entries are checked against the file they sit in: `unit` for an
  invariant, `seam`, `integration`, or `e2e` for a requirement, and the derived
  `e2e` for a requirement with a `Proved by:` case. A rule chapter with no
  `tests`, a requirement backed only by unit tests, or an invariant backed only
  by seam or end-to-end tests is reported — a warning below testing level 2, an
  error from 2, per `devbook-chapter-tests.md`.
- A requirement's test that ends in a title is named after one of its
  `#### Scenario:` cases, as written or in snake_case; name drift warns below
  testing level 3 and fails from 3, per `devbook-chapter-tests.md`.

- On a `requirement` or `invariant` chapter, `aliases` holds the codes the rule
  is cited by elsewhere — a requirement code from the document it was captured
  from, a ticket key — not surface names: a rule is not a word of the language.
  Rules split from one source row each keep its code, so the same code on
  several rules is expected. The term register leaves these chapters out, and
  `verify-change` looks for no identifier named after a code.

## The `rule` field

- **rule** (optional, `domain/` `type: invariant` chapters only) — the id of
  the code rule that enforces the invariant, one string
  `<context>.<aggregate>.<rule>`, each segment lowercase kebab-case:

  ```text
  rule: work.task.status-lifecycle
  ```

  The id is the key the chapter, the rule in code, and its proving test share,
  so drift between them is checkable from either end; it names code, not a
  chapter, so it draws no edge. By convention it is the chapter's own id: its
  context, its aggregate, and the invariant's anchor slug, so one name serves
  all three. It names one invariant in the whole corpus: two invariants with the
  same id are an error. The check also reports a malformed id, and the field on
  any other chapter or a file-level block. Omit it while no named rule enforces
  the invariant; its absence reports nothing. Devbook names no rules package:
  whatever gives a rule an id in code is the repository's choice.

## Templates

### requirements.md

```markdown
# Requirements

\`\`\`meta
type: requirements
\`\`\`

> What this context's features guarantee, one chapter per feature. Each
> requirement is one SHALL sentence of at most 40 words, `prose.shall`, with
> the scenarios that prove it, each at most 45 words, `prose.scenario`.

## <FeatureName>

\`\`\`meta
type: requirements
related: [.devbook/domain/<context>/features.md#<feature-heading-slug>]
\`\`\`

> The requirements of one feature. The feature chapter itself says what the
> capability is and why it exists; this says what it promises.

### Requirement: <what it promises, as a short name>

\`\`\`meta
type: requirement
tests: e2e:playwright:tests/e2e/<spec>.ts#<test title>
\`\`\`

The system SHALL <one promise, stated once>.

#### Scenario: <the case this covers>

- **Given** <the state the case starts in>
- **When** <the one thing that happens>
- **Then** <what is true afterwards>

### Requirement: <a promise a journey proves>

\`\`\`meta
type: requirement
\`\`\`

The system SHALL <one promise, stated once>.

#### Scenario: <the case, in the requirement's words>

Proved by: scenarios.md#<part-heading-slug>

### Requirement: <the next promise>

...

## <NextFeatureName>

...
```

A requirement proved by a journey writes no `tests` and no `demo` for its
`Proved by:` cases: its `e2e` entry and its walkthroughs are derived from the
line. Its inline Given/When/Then cases keep both written by hand.

### domain.invariants.md

The same template serves `domain.<name>.invariants.md`, with `related` pointing
at `domain.<name>.md`.

```markdown
# Invariants

\`\`\`meta
type: invariants
\`\`\`

> What each aggregate on `domain.md` enforces, one chapter per aggregate. Each
> invariant is one claim, where it is enforced, and the unit test that proves it.

## <AggregateName>

\`\`\`meta
type: invariants
related: [.devbook/domain/<context>/domain.md#<aggregate-heading-slug>]
\`\`\`

> The invariants of one aggregate, including those its owned entities and value
> objects enforce. The aggregate chapter itself says what the boundary is and
> why it exists; this says what it will not let a caller break.

### Invariant: <the rule, as a short name>

\`\`\`meta
type: invariant
tests: unit:dotnet:<Ordering.Domain.Tests.OrderTests.TheRule>
\`\`\`

<One rule, as a claim that is either true or false> (`<rejection-code>`).
<Optionally, one sentence of why.>

Enforced at: <constructor | <Transition>() | all mutations | open>

### Invariant: <the next rule>

...

## <NextAggregateName>

...

## Shared Value Objects

\`\`\`meta
type: invariants
related: [.devbook/domain/<context>/domain.md#shared-value-objects]
\`\`\`

> The invariants of the value objects more than one aggregate uses. Only
> `domain.invariants.md` carries this chapter, and `## Shared Enums` the same
> way, because the groupings live on `domain.md`.

### Invariant: <the rule, as a short name>

\`\`\`meta
type: invariant
tests: unit:dotnet:<Ordering.Domain.Tests.IbanTests.TheRule>
\`\`\`

<One rule of the shared type> (`<rejection-code>`).

Enforced at: constructor (<SharedValueObjectName>)
```

An invariant carries no scenario. Given/When/Then in the aggregate's event terms
restates a claim like "the start date is not after the end date" three times
over, and the unit test in `tests` already names the case. A requirement keeps
its scenarios, read in the product's terms — a state, an action, an outcome —
because it is a promise to someone outside the model and the scenario is how
the promise is checked.
