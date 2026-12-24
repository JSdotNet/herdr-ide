---
name: devbook-chapter-tests
description: How a chapter links the tests that prove it — the tests field's levels, runners, and selectors, which chapter types imply a level, and what the check reports.
---

# Linking test cases

Beside `devbook-chapter-metadata.md`, before writing a `tests` entry in any folder.

- **tests** (optional) — list of the test cases that assert what this chapter
  or file claims, each written as a `<level>:<runner>:<selector>` test
  identifier:

  ```text
  tests: [unit:dotnet:Ordering.Domain.Tests.OrderTests, e2e:playwright:tests/checkout.spec.ts#Guest checkout completes]
  ```

  Entries are test identifiers, **not** `<path>#<heading-slug>` chapter
  references — like `aliases` they stay node attributes and produce no graph
  edges. Available in every folder, at chapter and file level, except on a
  journey, where it is refused: the journey is the test. Omit the field
  entirely when nothing is linked.

A chapter states what something does; a test asserts it. `tests` records that
pairing, so a chapter can say what backs it up, a reader can see whether a
capability is covered end to end, and a viewer can offer to run the thing.

### Why a test link and not a code link

This schema deliberately has **no field linking a chapter to a source file** —
see "Counterpart resolution" in the devbook plugin's `assets/code-sync-protocol.md` — never
materialized into a repository — shared by
`capture-specs`, `apply-change`, and `verify-change`. A path in a metadata block rots on the first refactor
and gives no signal when it does, so a chapter and its implementation are paired
through naming instead. The one exception is `code` on a `context.md` or a
building block: a folder outlives the files in it, the chapter is already the one
that documents its element's code, and a listed folder that no longer exists is
reported as drift.

A test link is admissible for exactly the reason a code link is not: **it is
executable**. An entry that stops resolving fails a run, out loud, in the same CI
that runs the suite. That only holds if the entry is something a runner can be
handed — which is why the format is a runner selector and not a file and a
line.

So an entry means *this test asserts what this chapter claims*. It does not mean
"this is roughly the area of code involved". A test that merely touches the same
subsystem is not a link; leave it out.

### Entry format

Three parts, coarse to fine:

```text
<level>:<runner>:<selector>
```

Only the first two colons delimit. A selector routinely contains colons of its
own — a pytest node id, a `file:line` — so everything after the runner
belongs to the runner.

**level** — how far the test reaches:

| Level | Reach |
|---|---|
| `unit` | Pins a rule inside one unit, in memory. |
| `seam` | Drives a use case or a component through its public surface, its ports faked, in process. |
| `integration` | Crosses a real boundary: a store, a queue, an HTTP surface, another service. |
| `e2e` | Drives the product the way a user does. |

A quality scenario — a chapter of arc42 chapter 10, below its title — may also
name two levels no other chapter may, because what proves it is a measurement,
not a reach:

| Level | Measures |
|---|---|
| `count` | How many of something one operation costs: queries, calls, allocations, against a budget. |
| `bench` | How long one operation takes, against a budget. |

`count` or `bench` on any other chapter is an error. A quality scenario may name
the behaviour levels too, and carries no expected level: one with no `tests` is
not reported.

The level is authored rather than inferred from the runner, because one runner
routinely hosts all four — `dotnet` runs unit tests and API integration tests
alike — and "is this covered end to end?" is the question a reader of the
chapter actually has.

**Two chapter types imply their level, and only two.** A `domain/` rule chapter
sits in the file that says what kind of claim it makes, so the level its `tests`
should reach is already decided:

| Type | Level | Why |
|---|---|---|
| `requirement` | `seam`, `integration`, or `e2e`; with a `Proved by:` case, also its journey's `e2e` | It promises something to someone outside the model, so what proves it reaches the product through a surface that someone uses. A `Proved by:` case names the journey that proves it, and the `e2e` entry is derived from that journey's spec. |
| `invariant` | `unit` | It is what the type guarantees no matter who calls it, and a test that has to start the product to reach it is asserting something else. |

A chapter of either type with no `tests` link, or whose `tests` reach no entry
at the expected level, is reported — the link may be missing or at the wrong
level, or the rule may be in the wrong file. How hard is the repository's
choice: `policy["testing.level"]` in `.devbook/config.json`, 1 to 4, makes each
a warning below 2 and an error from 2. The default is 1, so a repository that
has not chosen is only warned. Every other type carries no expectation at all.

**runner** and **selector** — which tool runs it, and how that tool addresses
it:

| Runner | Selector | The command it maps to |
|---|---|---|
| `dotnet` | Fully-qualified test class or method name | `dotnet test --filter "FullyQualifiedName~<selector>"` |
| `playwright` | `<spec path>`, optionally `#<test title>` | `npx playwright test <spec> [-g "<title>"]` |
| `vitest` | `<spec path>`, optionally `#<test name>` | `npx vitest run <spec> [-t "<name>"]` |
| `jest` | `<spec path>`, optionally `#<test name>` | `npx jest <spec> [-t "<name>"]` |
| `pytest` | A pytest node id, `<path>::<Class>::<test>` | `pytest "<selector>"` |
| `k6` | `<script path>` | `k6 run <script>` |

Selectors are runner-native, because a runner-native selector is exactly what a
person pastes into a terminal. Where a runner needs a file *and* a title, the two
are joined with `#` — the same separator this schema already uses between a
path and a heading.

Prefer the form that does not name a file, where the runner offers one: a
`dotnet` fully-qualified name survives a file move, a spec path does not. Point
at the narrowest test that actually asserts the chapter, and prefer one class or
one spec over a long list of methods — an entry should be something you would
run.

A runner outside that table is not an error: the level and the selector still say
what covers the chapter. What it loses is the run command, so the generator
reports it as a warning. Teaching the tooling a new runner means adding its
command to `TEST_RUNNERS` in `.devbook/_tools/devbook-meta/metadata.mjs`.

### Rules

- Entries **cannot contain a comma** — that is what separates the bracket
  list. Where a test title contains one, address the test by a form that has
  none: a fully-qualified name, a whole spec file, or a shorter unambiguous
  title.
- A chapter with no `tests` is not a chapter that is untested; it is one that has
  not been linked. Outside the two typed levels the absence carries no claim,
  and `tests` is never a coverage metric.
- A file-level `tests` field covers the document as a whole — the suite for a
  bounded context, the acceptance suite for a feature. Chapter entries are
  the per-chapter detail. Neither implies the other, and neither has to contain
  the other.
- Delete an entry in the same change that deletes or renames the test it names. A
  run that finds nothing is the signal; a dead entry left behind is a link that
  lies until someone runs it.
- Never write an entry for a skipped, disabled, or commented-out test. A disabled
  test asserts nothing, and linking it makes a chapter look covered when it is
  not.
- Name a requirement's test after the case it proves. An entry that ends in a
  test title — a spec's `#<title>`, a `dotnet` method written in snake_case, a
  pytest function without `test_` — must name one of the requirement's
  `#### Scenario:` titles, as written or in snake_case; `Confirm_an_order`
  proves `#### Scenario: Confirm an order`. Anything else is reported as name
  drift, a warning below `policy["testing.level"]` 3 and an error from 3. An
  entry naming only a file or a class carries no title, and is not compared.

The two typed levels are the exception: a `requirement` or an `invariant` with
no `tests` is reported as naming no proof, at the severity the testing level
sets. A `requirement` is also reported for having no `#### Scenario:` — a promise
with no case that exercises it is one nobody can tell has been broken — always
as a warning. A requirement that no longer holds
is removed by a change's `REMOVED` delta, not kept with a warning on it. An
`invariant` carries no scenario and is never reported for lacking one.

A delivered feature, and a domain aggregate whose invariants are pinned,
therefore read:

```markdown
## Guest Checkout

\`\`\`meta
type: feature
tests: [integration:dotnet:Ordering.Api.Tests.GuestCheckoutTests, e2e:playwright:tests/e2e/checkout.spec.ts#Guest checkout completes]
\`\`\`
```

```markdown
## Order

\`\`\`meta
type: aggregate
tests: unit:dotnet:Ordering.Domain.Tests.OrderTests
\`\`\`
```

One of that aggregate's rules, in `domain.invariants.md`, names the test for that one
rule rather than the suite:

```markdown
### Invariant: An order cannot be confirmed twice

\`\`\`meta
type: invariant
rule: ordering.order.confirm-once
tests: unit:dotnet:Ordering.Domain.Tests.OrderTests.CannotConfirmAnAlreadyConfirmedOrder
\`\`\`
```

### Running a linked test

`testCommand("<level>:<runner>:<selector>")`, exported from
`.devbook/_tools/devbook-meta/metadata.mjs`, returns
`{ level, runner, selector, command }` — `command` being an argv array meant
to run from the repository root — or `null` when the entry is malformed or
names a runner with no mapping. It executes nothing, so it is the seam a "run
this test" affordance sits on: the command a viewer offers and the command this
convention documents are the same one.

A repository whose runner needs a different working directory, a project path, or
a config flag wraps that argv. The reference identifies the test; how this
repository invokes its runners is a property of the repository, not of the
chapter.
