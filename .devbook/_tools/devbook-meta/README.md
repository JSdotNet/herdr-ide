# Devbook metadata tooling

Checks the `meta` blocks embedded in the devbook folders under `.devbook/` —
`architecture/`, `domain/`, `tech/`, `design/`, and `ai/`, at `.devbook/architecture/` and so
on — and, with `--write`, derives four machine-readable indexes from them:

- **`graph.json`** — the reference graph between chapters and files.
- **`index.json`** — the ordered reading outline of each area.
- **`naming.json`** — the term register: `domain/`'s ubiquitous language as a
  list, each term with its definition, its other names, and where it is worked out.
- **`scenarios.json`** — the scenario register: every `type: scenario` page in
  `domain/` with its parts, screenshot labels, setup fields, and the requirement
  cases that point at each part.

Markdown stays canonical; these indexes are **derived output** — never edit
them by hand, and never commit them.

## Usage

The checker writes nothing unless asked:

```bash
# Validate every reference and meta block, write nothing — the default; CI runs this
node .devbook/_tools/devbook-meta/build.mjs --check

# Every demo's managed region against .devbook/design/demo-template.html; build.mjs --check runs this
node .devbook/_tools/devbook-meta/demo-template.mjs --check

# Every devbook link a code comment carries after "See"; build.mjs --check runs this
node .devbook/_tools/devbook-meta/code-links.mjs

# Every rule, wrapper, and tool a plugin installed, against its stamp; build.mjs --check runs this
node .devbook/_tools/devbook-meta/delivered.mjs

# Rewrite every demo's region from the template, after the template changed
node .devbook/_tools/devbook-meta/demo-template.mjs --refresh

# The decisions, chapters, and journeys that name these paths or terms, best match first; checks nothing
node .devbook/_tools/devbook-meta/build.mjs --select "src/Orders/Checkout.cs, guest checkout"

# Write the derived indexes, for a reader outside the marketplace; never in a session
node .devbook/_tools/devbook-meta/build.mjs --write

# One scope only
node .devbook/_tools/devbook-meta/build.mjs --write --scope tech

# Also join every chapter's tests with one run's evidence manifest: trace.md and trace.json beside it
node .devbook/_tools/devbook-meta/build.mjs --check --results .evidence/manifest.json

# And mark each row the change added or touched against the merge base of HEAD and main
node .devbook/_tools/devbook-meta/build.mjs --check --results .evidence/manifest.json --base origin/main

# What breaks the plan format in one plan of work, or its reading as JSON
node .devbook/_tools/devbook-meta/plan.mjs plan.md
node .devbook/_tools/devbook-meta/plan.mjs plan.md --json

# Point at a repository other than the working directory
node .devbook/_tools/devbook-meta/build.mjs --root ../other-repo

# The sync units, or the groups they join into, as JSON
node .devbook/_tools/devbook-meta/units.mjs
node .devbook/_tools/devbook-meta/units.mjs --groups --json
```

The repository root defaults to the working directory. Only devbook folders
that actually exist under `.devbook/` produce a scope, so a repository that
adopts just `domain/` and `architecture/` never grows `_meta/` folders for the rest.
`--scope` takes `tech`, `tech/`, or `.devbook/tech` for the same scope. The
generator exits `2` when no devbook folder is present at all or when `--scope` names one
the repository has not adopted, and a root-level
`tech/` is reported as an error and never indexed — the only layout is
`.devbook/`.

### Selecting chapters

`--select` is how a session finds the decisions and chapters a task needs: `--print` emits the whole graph,
which is megabytes on a real corpus. It takes paths and terms separated by commas and prints
text, about 16 KB at most, with a count of what was left out:

- First `decisions:`, one entry per decision record: its number and title, its standing choice
  shortened, its path, and what matched. The choice is the prose that opens its `## Decision`. When
  that paragraph ends in a colon or is only a bold label of up to four words, the items of the list
  after it follow, sharing the length. A
  section that opens with a heading, or with a table or diagram and its caption, gives its subheadings instead, else its
  first prose. Without either, the choice is the text under the title. A table row is never the
  choice. Decisions take a quarter of the size at most.
- A path finds a decision through the C4 model. The longest `code` folder that holds the path
  gives a building block or a context, whose `c4` elements lead to the records that name them,
  or an element of the workspace that names the folder itself. Two folders of the same length
  both count.
  A record whose `c4` names the element comes first, then one whose `c4-touches` does, then one
  that names an element inside or around it, together with the records only the text names. Within
  a rank the text decides.
- Then `selected:`, one entry per other chapter that names a term: its address, type, and first sentence, the terms it
  names, and its `related`, `depends-on`, `feature-flag`, and `setting` links. A rare term
  counts for more than a common one, a heading for more than the text.
- A path that no chapter or record names falls back to its nearest parent folder one does, and a phrase to the
  chapters holding all of its words. The entry says which.
- The journeys the terms name by address, part, or label, or whose part proves a chapter shown,
  with their profile and the parts referenced.
- The terms no chapter names and no decision matched.

It exits `0` with nothing selected and reports no problem in the corpus: checking is
`--check`'s. `--scope` limits the chapters to one folder, and with them the journeys only a chapter
brings in. It never limits the decisions.

A decision's history says what no longer holds, so `--select` leaves `.devbook/architecture/adr/history/`
out. `--scope architecture/adr/history` searches that folder and nothing else beside the decisions.

### When to run it

**Not in a session.** Regenerating the indexes in the same pull request that edits a
chapter is what makes them conflict on merge: two branches that each touch one chapter both
rewrite the same JSON, and the only way to resolve it is to re-run the generator. So nothing
in this marketplace passes `--write` and no index is committed. `--write` and `--print` are
for a reader outside it that wants the documents.

`.github/workflows/devbook-meta.yml` **fails** on a broken reference or a `meta` block that
violates the schema — those are errors in the authored Markdown and they do not fix
themselves.

## Outputs

Four artifacts per adopted scope, each co-located with what it describes:

| Path | Scope |
|---|---|
| `.devbook/_meta/graph.json`, `.devbook/_meta/index.json`, `.devbook/_meta/naming.json`, `.devbook/_meta/scenarios.json` | repository-wide rollup across all adopted devbook folders |
| `.devbook/architecture/_meta/*.json` | `architecture/` only |
| `.devbook/domain/_meta/*.json` | `domain/` only |
| `.devbook/tech/_meta/*.json` | `tech/` only |
| `.devbook/design/_meta/*.json` | `design/` only |
| `.devbook/ai/_meta/*.json` | `ai/` only |

A scoped graph contains every node in its folder, plus any node **outside** it
that an in-scope node references. Those boundary nodes are flagged
`outOfScope: true` so a viewer can draw them as stubs instead of pretending
they belong to the scope. Inbound references from other folders are not
followed, so a scoped graph stays about its own folder.

## Files

| File | Role |
|---|---|
| `metadata.mjs` | Parses the `meta` blocks — the single implementation of the schema defined by the `devbook-chapter-metadata` instructions. Imported by `graph.mjs`. Exports the architecture folder's name, path prefix, and rule file, which no other module spells out. |
| `graph.mjs` | Graph construction, scope discovery, and scope projection. Imported by the CLI, so the check and the written indexes are one parser. |
| `outline.mjs` | Outline generation: root-document resolution (`index: root`, else the `DIRECTORY_CONVENTION` table), numbered ordering, and the per-file lede and diagram count a list view needs. |
| `naming.mjs` | Derives `naming.json` from the graph `buildGraph` already holds — its nodes and the chapter ledes it keeps beside them — so the register costs no second read of the corpus. |
| `select.mjs` | Answers `--select`: the decisions, chapters, and journeys a task's paths and terms name, within a size a session can read. |
| `scenarios-index.mjs` | Derives `scenarios.json` from the register `buildGraph` keeps beside its nodes, which `scenario.mjs`'s pass builds while it checks the pages — so the register costs no second read of the corpus, and `graph.json` keeps its shape. |
| `build.mjs` | CLI wrapper: writes all four artifacts per scope, deletes the retired `annotations.json` where an earlier release left one, runs `demo-template.mjs`'s, `code-links.mjs`'s, and `delivered.mjs`'s checks, prints stats, exits non-zero on errors. |
| `trace.mjs` | The trace table behind `build.mjs --results <manifest>`: validates the manifest with `evidence-manifest.mjs`, joins it with every chapter's `tests`, and writes `trace.md` and `trace.json` beside the manifest. See [The trace table](#the-trace-table). |
| `change-marks.mjs` | The marks behind `--base <ref>`: the paths the working tree changed against the merge base of `HEAD` and `<ref>`, untracked ones included, and each trace row's `change` and the removed rule chapters read from them. It calls git and no test runner. See [Change marks](#change-marks). |
| `test-spans.mjs` | What a `tests` entry names — file, class, method, or title — and the lines that test takes up in a file, read from its declaration once comments and literals are out of the way, and which class a C# class inherits from, so `change-marks.mjs` can tell a change inside the test from one beside it. |
| `chapter-hash.mjs` | CLI over `metadata.mjs`'s `chapterFingerprint`: prints the content fingerprint of an addressed chapter, with every demo the block belongs to folded in — `<page>.demo.html` into `<page>.md`'s file block, the context's `demo.html` into `context.md`'s, and any demo a block's `demo` field names into that block — each without its managed region, so `demo-template.mjs --refresh` moves no fingerprint. A host records a decision against it, so the value recorded and the value checked come from one function. Run it from the repository root. The value is `devbook.chapter.fingerprint@1`, stated in `../../resources/chapter-fingerprint.md` for a host to recompute; `metadata.mjs` exports the text each value digests — `chapterText`, `chapterFingerprintText` — beside the value. |
| `chapter-fingerprint.vector.json` | The shared vector every implementation of the fingerprint is tested against: block cases, each with its canonical text and value. `chapter-fingerprint.test.mjs` runs it in-process and through `chapter-hash.mjs`, with `node --test chapter-fingerprint.test.mjs`. |
| `plan.mjs` | Reads a plan of work and reports what breaks the plan format, `devbook.plan@1` per `resources/plan.md`: the entries on their two levels, the metadata line of each, which entries wait on which, the `Read first:` line, and the sub-items. A token the format does not know is ignored and never reported. `--json` prints the reading; without it each problem is one line, and the exit code is `1` when there is any. It reads the file it is given and nothing else, and `build.mjs` does not run it. |
| `plan.vector.json` | The shared cases every reader of the plan format is tested against, valid and invalid: a text, the entries it reads as, and the problems by line and code. `plan.test.mjs` runs them in-process and the CLI beside them, with `node --test plan.test.mjs`. |
| `demo.mjs` | The click demos. Lints each `*.demo.html` against the HTML contract in `devbook-demos.md`, pairs a page-named demo with its page, and resolves every `demo` address on a chapter against the demo's `demo-model`, per `resources/demo-address.md`. The graph build calls `demoProblems` once the corpus is read, and `linkedWalkthroughs` after the scenario pass: it resolves each linked walkthrough's `part` against the journey register, checks each `step` against the part, its `signature` against the journey's — computed with `../scenarios/signature.mjs`, loaded only when a demo links one — and its embedded `text` against the part step, and returns the links each `Proved by:` requirement's `demo` entries are derived from, beside its derived `tests`. It checks each playthrough the same way against the whole journey its `journey` names — every step's `part` and `step`, the journey's order, the text, the signature, and a part no step shows — and resolves every `playthrough` field on a feature to a playthrough whose journey names the feature. |
| `scenario.mjs` | The journeys' corpus-wide rules. Registers every `##` typed `scenario` in a scenarios file by its address; resolves `actor`, `flags`, and `settings` to an actor, a `feature-flag`, and a `setting` chapter — by repository path, or from the scenarios file's bounded context — and `profile` and every portal `start` or `actor` names against `.devbook/scenarios/profiles.json` when it exists; reports a `scenario:<context>/<scenarios file>#<label>` image naming no scenarios file, or no `shot:` label in it; resolves each `Proved by: <scenarios file>#<part>` from the requirement's folder to a part, refusing one that names a journey, derives the requirement's `e2e` entry from the spec that names the journey, as the coverage check finds it — `e2e:playwright:<spec>#<part>` from a spec whose header line is `// scenario: <address>`, `e2e:dotnet:<namespace>.<class>` from an xUnit class marked `[Journey("<address>", "<signature>")]`, which runs every part in one test — reports each part no case names as unclaimed, reports a `Proved by:` into another bounded context's journey — a warning below `policy["testing.level"]` 2, an error from it, as every proof finding — and lists at `info`, once per requirement none of whose cases points at a part, its first inline case in a bounded context that already has a journey, as the happy path a candidate to move into one; edge cases stay inline. The per-file rules — the anchors unique in a file among them — are `metadata.mjs`'s. The graph build calls `scenarioProblems` once the corpus is read, and keeps the register it returns beside the nodes for `scenarios-index.mjs`. |
| `demo-template.mjs` | Every demo's managed region against the repository's template at `.devbook/design/demo-template.html`. The region's begin marker carries `sha256:` over the text between the markers, CRLF read as LF, so a region whose text hashes to its own marker is a release of the template as it shipped and no list of past versions is kept. `--check` reports such a region on an earlier version than the template's as stale, a warning, and one whose text matches no version, its own marker's included, as hand-edited, an error. `--refresh` re-stamps the template's marker when an edit left it behind, then rewrites every demo's region from it, in the demo's line endings, leaving the demo's own parts byte for byte. `build.mjs` runs the check. |
| `delivered.mjs` | The lock on what a plugin installed. Hashes every stamped rule, host wrapper, and `.devbook/_tools/` copy, of any component, against `.devbook/config.json`, and fails an edited or missing one. `--hash <path>` prints a file's or a folder's hash as a stamp records it. |
| `code-links.mjs` | The devbook links in code comments. Reads the comments — line, block, and Python docstrings, per extension, string literals skipped — of every file `git ls-files` lists outside `.devbook/` and Markdown, and resolves each `.devbook/…md#anchor` and `ADR NNNN` introduced by *See* (`See`, `@see`, `<see href=…>`, to the end of its sentence): the file must exist, the anchor must be one its headings render, and the ADR number must name a file under `.devbook/architecture/adr/`, where that folder exists. A bare path mention is data and not read. `build.mjs` runs it. |
| `paths.mjs` | `resolveInside(root, given)`: resolves a path against the repository root and throws, with code `EOUTSIDE`, when it lands outside it. Every read of a path from an argument, a chapter, a spec header, or a scanned tree goes through it. `../scenarios/parse.mjs` carries the same function. |
| `c4.mjs` | Reads the architecture folder's Structurizr DSL workspace — the subset the C4 model decision supports, `!include` of a relative file under the workspace's `c4/` folder, `!element` reopening a system or container declared before it at the top of the model, a `properties` block on a system, container, or component, whose `code` value lists the element's folders and whose other keys are ignored, and an `image` view on a component whose `mermaid` source is a relative `.mmd` file under `c4/generated/` included — into elements with hierarchical identifiers — an unnamed element gets `~<slug>`, which no reference can name — relationships, views, deployment environments, and problems. A dynamic step must rest on a relationship, implied from the elements inside its ends or run in reverse as a response. Anything outside the subset is a problem with its file and line, never dropped. `parseWorkspace(text, { include, source })` reads text, checking an image view's source path by its shape alone without a `source` resolver; `readWorkspace(path, { root })` reads a file, its includes, and each image view's generated source from disk, attaching the source's text to the view; `node c4.mjs <workspace.dsl>` prints the reading as JSON. A workspace that does not start with `!identifiers hierarchical` is a problem, though a later one is still honoured. |
| `c4-graph.mjs` | Puts the C4 model into the graph. When `.devbook/architecture/workspace.dsl` exists it reads it with `c4.mjs`, adds an `element` node per element and a `view` node per view, and `contains` and `relationship` edges between elements. Every `![…](c4:<key>)` outside a fence or code span is an `embeds` edge from its section to the view, and every `c4` and `c4-touches` entry an edge of that name to the element. Errors: every problem the reader reports — an unknown or duplicate identifier, an unresolved include, a dynamic step no relationship backs among them — an element without a one-line description, an embed or field naming nothing the workspace defines, a view embedded more than once, a view embedded in a chapter its kind does not belong to — an `image` view only in a building block's `## Structure` — a `code` entry that is a file, a chapter's or an element's, and an element's `code` entry that is no repository-relative folder. Warnings: a view no chapter embeds, a `code` folder that does not exist. It returns the elements' folders beside the nodes, so `graph.json` does not hold them; `select.mjs` is their one reader. The graph build calls `c4Graph` once the corpus is read. |
| `c4-fitness.mjs` | C4 relation fitness, called by `c4Graph`. A relationship in a file under `c4/generated/` is a code reference, one in a hand-written file a drawn relation. A code reference between two different hand-written elements with no drawn relation from an element holding its source to one holding its destination, a drawn relation between two code-covered elements with no code reference at or below it, and an entry of `.devbook/architecture/c4/relation-exceptions.json` that excuses nothing are findings: warnings below `policy.testing.level` 3 in `.devbook/config.json` (default 1), errors from 3. A malformed exceptions file, or an exception naming no element, is always an error. |
| `prose-budget.mjs` | The three-level spec's prose checks over `domain/`, called by the graph build: a `feature` lead or `sub-feature` over its word budget, fenced blocks and headings excluded; feature prose naming a code span, file name, `adr/` or `tdr/` path, or endpoint, or using a promise word; a `requirement` of more than one sentence or with a SHALL sentence over budget; a `#### Scenario:` over budget, or a Given, When, or Then step joining two clauses. Budgets are `policy["prose.feature-lead"]`, `prose.sub-feature`, `prose.shall`, and `prose.scenario` (120, 60, 40, 45); every finding warns at `policy["prose.level"]` 1, the default, and fails at 2, read from the committed `.devbook/config.json`. `standingChoiceIssues` warns on an `architecture/adr/` record whose standing choice runs over 100 words, at every level. `prose-budget.test.mjs` covers each check, the policy, and the severity; `standing-choice.test.mjs` covers the last. |
| `units.mjs` | Lists the sync units — an aggregate with what it owns and the rules that name it, a domain service, a feature, a switch, a `user` or `technical` actor, a building block, a design component, one shared-types unit per context — each with its chapters. `--groups` joins units a requirement naming two aggregates and no feature ties together, and sets aside a group past `--max-group-chapters` (default 40); `--json` prints it for a sweep. Which units a sweep levels, and which way, is Backlog's; the tool carries no direction. Orphans — an event naming no raiser, a term with two homes, a requirement naming nothing — are listed beside. The rules are "Sync units" in `devbook-chapter-metadata.md`. Reads the graph and writes nothing. |
| `*.test.mjs` | Self-contained checks, one per rule that was worth pinning: run one with `node <file>`, all of them with `node --test "*.test.mjs"`. Each prints `PASS`/`FAIL` per case and exits non-zero on the first failure, so no framework is installed to read them. `behaviour-files.test.mjs` covers the `requirements.md` and invariants-subpage types, the subpage naming and placement checks, the coverage warnings, and the typed `related` pairing; `design-requirements.test.mjs` covers `design/`'s `requirement` type and its `e2e` level; `proof-level.test.mjs` covers the level of proof the graph build holds each rule chapter to and the severity `policy["testing.level"]` gives it; `scenario-name.test.mjs` covers which `tests` entries carry a test title and the name drift reported when it names no case; `trace.test.mjs` covers the trace's rows, columns, and flags, the level each flag blocks from, and the files `--results` writes; `change-marks.test.mjs` covers each `change` value `--base` gives a row, the removed list, and a run without `--base` left as it was; `rule-and-quality.test.mjs` covers a `rule` id's uniqueness and a quality scenario's `count`, `bench`, and `slo`; `naming.test.mjs` pins the term register's shape and what it counts as a term; `scenarios-index.test.mjs` pins the scenario register's shape over the graph output; `prose-links.test.mjs` covers the prose-link warnings; `demo.test.mjs` covers every demo rule, the `demo-meta` rule, and the fingerprint that folds a demo into its page. `c4-fitness.test.mjs` covers relation fitness both ways, its exceptions, and its severity by level. `c4-graph.test.mjs` covers the C4 fields, the debt ladder, and every error and warning the graph build reports about the workspace and its embeds. |

This folder is self-contained — copy it into a repository as
`.devbook/_tools/devbook-meta/` and it runs with no other files installed.

## The trace table

`--results <manifest>` joins every chapter's `tests` with one run's evidence manifest — the
`manifest.json` `evidence-manifest.schema.json` fixes — and writes the result beside it, as
`trace.md` and `trace.json`. It reads the manifest only, never a runner's own format, and the
whole graph whatever `--scope` says. An unreadable or invalid manifest is an error and writes
nothing.

One row per rule chapter, per chapter that links a test, and per chapter an item claims. A
journey has no row of its own: a `journey` item carries one outcome for the whole walk, and it
lands on every requirement whose `Proved by:` names one of its parts.

| Column | Holds |
| --- | --- |
| Chapter | The chapter's address, `<path>#<slug>` |
| Kind | Its `type`; `quality` for a chapter 10 scenario with a `count` or `bench` link or a `perf` item |
| Expected | The levels its file implies — a requirement `seam`, `integration`, `e2e`; an invariant `unit`; a design requirement `e2e`; a quality scenario `count`, `bench` |
| Linked | The levels its `tests` reach, derived `e2e` entries included |
| Result | `failed` when any `test`, `perf`, or journey item failed, else `skipped` when one skipped, else `passed`; empty with no item. A requirement reads the `journey` items of the journeys its `Proved by:` cases name; a `red-run` counts for nothing |
| Proof | The weakest `verdict` of its `proof` items — a `rule:<id>` claim lands on the invariant whose `rule` names it — or `not run` for an invariant with a `rule` when other proof items exist; empty when the manifest has none |
| Flag | Every flag below that applies |

Each flag fails the check from the `policy["testing.level"]` the test-evidence decision gives
it and warns below; the trace prints a blocking one in bold.

| Flag | Raised when | Blocks from |
| --- | --- | --- |
| no test linked | A rule chapter has no `tests` and no `Proved by:` case | 2 |
| wrong level | Its links reach none of the expected levels, or a `Proved by:` requirement has no `e2e` | 2 |
| linked test missing | A link it lists has no result, while the manifest holds the kind that answers it — `test` for an authored link, `perf` for a quality scenario's, `journey` for a derived `e2e`. An item's `link` says which entry it answers; an item without one answers for the whole chapter | 2 |
| skipped, failed | The result | 2 |
| name drift | An authored link's test title names none of its `#### Scenario:` cases | 3 |
| no run | A journey its `Proved by:` cases name has no `journey` item in the manifest and no `run.json` committed in its run folder; left to linked test missing when that already covers it | 3 |
| stale run | That run's `signature` — the `run.json` the `journey` item names, else the committed one — is missing or differs from the journey's signature today | 3 |
| vacuous, miswired, inconclusive | The proof | 4 |

The check already reports no test linked, wrong level, and name drift from the chapter alone,
so the trace counts only the rest. A kind of item the manifest holds none of leaves its column
empty and flags nothing missing: a procedure the repository has not adopted is reported once, at
`info`, and never fails. An item claiming no chapter, journey, or `rule` is a warning. A run
whose `run.json` cannot be read, or a journey signed without `../scenarios/` beside this
folder, is never called stale.

### Change marks

`--base <ref>`, valid only beside `--results`, compares the working tree — uncommitted and
untracked files included — with the merge base of `HEAD` and `<ref>`, and gives every row a
`change`:

| Change | When |
| --- | --- |
| `added` | The chapter does not exist at the base |
| `changed` | Its text outside its `meta` block differs; a requirement's `#### Scenario:` cases are its text, a nested chapter with its own block is not |
| `test` | The text is the same, but its authored `tests` links differ, or a line changed outside `.devbook/` lies inside a test one of them names |
| null | None of these |

What a selector names decides where its test is looked for:

| Runner | Where the test is |
| --- | --- |
| `dotnet` | The class, or the method inside its class, in a `.cs`, `.fs`, or `.vb` file that declares the selector's namespace or none |
| `playwright`, `vitest`, `jest` | The test with that title in the named file, else the ones whose title holds it; the whole file without a title |
| `pytest` | The class or function in the named file, or the whole file without one |
| `k6`, `node` | The named file |
| Any other, with a path | The titled part of the named file, or the whole file |
| Any other, without one | Any file that holds the selector's last two names |

A test runs from its attributes to the end of its body, so an edit to the body counts though no
changed line holds the test's name, and an edit to another test in the same class does not. A
line removed from the test counts too. A test added or removed directly above another, with no
blank line between, does not mark the other. A change to code the test only calls, a shared fixture
included, is not a change to the test. A selector that joins a `describe` title and a test title
into one finds no test here, so link the test's own title.

A `dotnet` selector may name a C# class that inherits the method. The nearest base class or
record that declares it then holds the test, wherever its file is. A nearer method takes its place
only when it overrides it or has the same parameter types, compared as written: an overload or an
explicit interface implementation does not, so each overload is looked up on its own.

A base name is resolved through the namespaces around the class and its file's `using`s. When
neither settles it, as with a `global using` in another file, the name counts only if the
repository has one class of that name. When several files declare the same full name, the parts
of a `partial` class are read as one, even from two projects. Of separate classes the one in the
nearest folder counts, and none does when two are equally near. Unchanged files are read only when
the change touched a method of the linked name. Five things are not covered:

- F# and Visual Basic classes
- A default method of an interface
- A base class outside the repository, whose lines no change here touches. When a class
  here has the same name and is the only one, it is taken for that base
- A selector that names the derived class and no method: it takes that class's own lines alone
- Overloads of a method whose type parameter a derived class fills in, `T` as `int`: they are
  matched by their number of parameters, so one may be marked, or missed, for another

`trace.json` then carries `base` (`ref`, `commit`) and `removed`: each requirement or
invariant the base has and the working tree does not, with its kind and no proof owed.
`trace.md` puts the marked rows first under a Change column and lists the removed chapters
below the table. Without `--base` both files are exactly as above, and the trace version stays 1.
A ref with no merge base is an error and writes nothing.

## Output shape: `graph.json`

The required envelope, followed by
Cytoscape.js `elements` JSON — consumable directly by Cytoscape and trivially
mappable to D3, vis.js, or Sigma.

```jsonc
{
  "schemaVersion": 5,
  "generatedBy": ".devbook/_tools/devbook-meta/build.mjs",
  "scope": ".devbook/tech",
  "sources": [".devbook/tech"],
  "stats": { "nodes": 57, "edges": 120, "nodesByFolder": { }, "nodesByKind": { }, "nodesByRating": { } },
  "problems": [],
  "elements": {
    "nodes": [
      { "data": {
          "id": ".devbook/tech/desktop.md#winui-3",
          "label": "WinUI 3",
          "type": "chapter",
          "kind": "framework",
          "folder": "tech",
          "path": ".devbook/tech/desktop.md",
          "rating": "candidate",
          "depends-on": [".devbook/tech/desktop.md#windows-app-sdk"]
      } }
    ],
    "edges": [
      { "data": {
          "id": "depends-on:.devbook/tech/desktop.md#winui-3->.devbook/tech/desktop.md#windows-app-sdk",
          "source": ".devbook/tech/desktop.md#winui-3",
          "target": ".devbook/tech/desktop.md#windows-app-sdk",
          "type": "depends-on"
      } }
    ]
  }
}
```

Output is deterministic — no timestamp — so re-running it on unchanged Markdown
produces byte-identical files.

### `type` vs `kind` on a node

Two different questions, two different keys:

| Key | Answers | Values |
|---|---|---|
| `type` | What **role** does this node play in the document structure? | `file`, `chapter`, `heading`, `external`, `element`, `view` |
| `kind` | What **kind of thing** is it? | The authored `type` metadata field — `aggregate`, `feature`, `framework`, … |

The authored field is called `type` in Markdown but lands on the node as
`kind`, because `type` was already the structural discriminator and renaming it
would break every existing consumer. `tech/` nodes have always carried `kind`;
the unification means every folder that defines a value set now populates it —
`domain/`, `tech/`, and `ai/`. Nodes in `architecture/` and `design/`
carry no `kind`, because those folders deliberately define no value set.

### Node types

| Type | Meaning |
|---|---|
| `file` | A devbook document. `id` is the repo-relative path. |
| `chapter` | A heading that carries a `meta` block. `id` is `<path>#<heading-slug>`. |
| `heading` | A structural heading with no `meta` block, materialized only when something references it. |
| `external` | A reference target outside the devbook folders. |
| `element` | An element of the C4 model in `.devbook/architecture/workspace.dsl`. `id` is `c4:<identifier>`, `kind` the DSL keyword (`container`, `deploymentNode`, …), `path` and `line` where it is declared. |
| `view` | A view of the C4 model. `id` is `c4-view:<key>`, `kind` the view kind (`systemContext`, `dynamic`, …). |

Nodes carrying `outOfScope: true` sit outside the current scope and are
included only because an in-scope node references them.

A node carries no `openNotes` since contract 38: a review note is a comment
thread in the host, which a viewer asks through `devbook.decision@1`.

### File node labels

A `domain/` file is titled by what it holds — a base file by its kind, a split
file by its chapter, `context.md` by the context — and a file written before that
rule may still carry the context name. A file node's label is therefore composed
as `<title> (<kind>)`, and the suffix is dropped when the title already slugifies
to the kind:

| File | Title | `type` | Node label |
|---|---|---|---|
| `.devbook/domain/order-management/domain.md` | `Domain` | `domain` | `Domain` |
| `.devbook/domain/order-management/domain.order.md` | `Order` | `domain` | `Order (domain)` |
| `.devbook/domain/order-management/features.md` | `Order Management` | `features` | `Order Management (features)` |
| `.devbook/architecture/01-introduction-and-goals.md` | `01. Introduction and Goals` | none | `01. Introduction and Goals` |

Node `id` is the path and was always unique; the label is for display, and it names
the context only where the title does.

### Edge types

| Type | Source |
|---|---|
| `contains` | Document structure (file → chapter, chapter → sub-chapter). |
| `depends-on` | The `depends-on` metadata field. |
| `related` | The `related` metadata field. |
| `feeds` | `ai/`'s `feeds` field: from the chapter to the reference before each entry's colon, with the text after it as the edge's `label`. |
| `relationship` | A `->` relationship between two elements of the workspace, with its `description` and `technology`. `contains` also runs from an element to the elements declared inside it. |
| `embeds` | A `![…](c4:<key>)` image: from the section that holds it to the view. |
| `c4`, `c4-touches` | The `c4` and `c4-touches` metadata fields: from the chapter to each element it names. |

`aliases` (`domain/`), `alternatives` (`tech/`), `feature-flag` and `role` (`domain/`),
`stage`, `substage`, `layer`, and `evidence` (`ai/`), `code` (a building block), and `tests` (every folder) are plain-string
fields, not references, so they stay node attributes and produce no edges.
`feature-flag`, `role`, `stage`, `substage`, `layer`, and `tests` accept a scalar or a list but
are always emitted as a list, so a consumer never has to branch on shape.

A `tech/` or `ai/` node carries its `rating` as authored, and the summary counts
them in `nodesByRating`. No node carries a `status`, a decision record, `sync`,
`issue`, `effort`, `roadmap`, or `change`: workflow state is the host's, per
"Moved to tooling" in `devbook-chapter-metadata.md`, and the check reports each
as an error naming `038-workflow-state-leaves-the-chapter`.

Everything a block writes under `ext.<plugin>.<key>` is gathered into one `ext`
object on the node, keys and values verbatim. The generator validates none of it
and produces no edge from it — the namespace belongs to whichever plugin is
layered on top of devbook, so a consumer either owns those keys or leaves them
alone.

`date` rides along as the authored `YYYY-MM-DD` string. `number` is emitted as a
number on **file** nodes only, resolved from the `number` field or the filename,
so a TDR node knows it is TDR 7 without the consumer parsing paths. `index`
steers outline generation only and never reaches a node.

### Running a node's linked tests

A node's `tests` entries are `<level>:<runner>:<selector>` identifiers — see
the `devbook-chapter-tests` instructions for the
format and the vocabularies. `metadata.mjs` exports the mapping from an entry to
a command:

```js
import { testCommand } from "./metadata.mjs";

testCommand("e2e:playwright:tests/e2e/checkout.spec.ts#Guest checkout completes");
// → { level: "e2e", runner: "playwright",
//     selector: "tests/e2e/checkout.spec.ts#Guest checkout completes",
//     command: ["npx", "playwright", "test", "tests/e2e/checkout.spec.ts",
//               "-g", "Guest checkout completes"] }
```

`command` is an argv array meant to run from the repository root, and the
function executes nothing — it is the seam a "run this test" affordance sits on,
so a viewer's run button and this convention's documented command are the same
one. It returns `null` for a malformed entry, and for a runner outside
`TEST_RUNNERS`.

An entry the lint rejects is still emitted on the node.
`testCommand` returns `null` for it, so nothing can act on it by accident, and
keeping it means a chapter that declared four links does not silently render as
three. `parseTestReference` and `testRunners` are exported alongside, for a consumer
that wants the parts of one entry, or the known runners and the selector shape
each expects, without building a command.

## Validation

`--check` exits `1` on any `problems` entry at `error` severity:

| Problem | Severity |
|---|---|
| A `related` / `depends-on` reference that resolves to nothing inside a devbook folder | error |
| Two headings in one file that slugify identically | error |
| A block missing `type` where its folder defines a value set for that level | error |
| A `type` value outside its folder's value set | error |
| A reference pointing outside the devbook folders | warning |
| A relative Markdown link in chapter prose whose file does not exist, or whose `#anchor` no heading in an indexed file renders — absolute URLs, code spans, fences, and the anchors of a file outside the indexed corpus are not checked | warning |
| An `architecture/tdr/` debt record that `11-risks-and-technical-debt.md` does not link | warning |
| An `architecture/adr/` record that states its choice in more than 100 words, counted between the title and the first section, or in `## Decision` where the record has one; fenced blocks and headings do not count | warning |
| A `type` set in a folder that defines no value set | warning |
| A literal `` `r`n `` / `\r\n` / `\n` escape sequence in body text | warning |
| `tech/` still using the old `kind` field name | warning |
| An `order` field, removed from the schema — reading order now comes from the folder convention | error |
| An `index` value other than `root` or `exclude` | error |
| Two documents in one directory declaring `index: root` | error |
| Two documents in one directory claiming the same `number` | error |
| A `number` that is not a single non-negative integer | error |
| A `date` that is not a `YYYY-MM-DD` calendar day | error |
| `index` or `number` on a chapter block rather than the file-level block | error |
| A `number` field disagreeing with the number in its own filename | warning |
| A `tests` entry not in `<level>:<runner>:<selector>` form | error |
| A `tests` entry whose level is outside `unit`, `seam`, `integration`, `e2e`, or `count` or `bench` outside a quality scenario of arc42 chapter 10 | error |
| An `slo` outside a quality scenario, or one that is a list or empty | error |
| A `rule` id two invariants name | error |
| A rule chapter with no `tests`, with `tests` at no level its file implies, or a `Proved by:` requirement with no derived `e2e` entry | warning; error from `policy["testing.level"]` 2 |
| A requirement's `tests` entry ending in a test title — a spec's `#<title>`, a snake_case `dotnet` method, a pytest function — that names none of its `#### Scenario:` cases, as written or in snake_case | warning; error from `policy["testing.level"]` 3 |
| A `tests` entry that is a `<path>#<slug>` chapter reference rather than a test identifier | error |
| A `tests` entry naming a runner the tooling has no command for | warning |
| A folder-specific field (`depends-on`, `aliases`, `feature-flag`, `role`, `version`, `alternatives`) on the file-level block | error |
| `domain/` `depends-on` or `feature-flag` on a chapter that is not a `feature` or `sub-feature`, or `role` on one that is not a `user`, `organisation`, or `technical` actor | error |
| A field moved to tooling — `status` outside `tech/` and `ai/`, an `approved-*` or `accepted-*` field, `sync`, `issue`, `effort`, `roadmap`, `change` — named with `038-workflow-state-leaves-the-chapter` | error |
| An `annotation` fence at the top level of a chapter, open or resolved — retired with contract 38 and named with `038-workflow-state-leaves-the-chapter` | error |
| `status` on a `tech/` or `ai/` block, renamed `rating` in contract 38 | error |
| A `context-map` file, a `bounded-context` chapter, or a `deployment` field — retired with contract 39 and named with `039-context-map-joins-c4` | error |
| A `tech/` or `ai/` block without `rating`, or with one outside `candidate`, `trial`, `adopted`, `hold`, `retired` | error |
| `ai/` `stage` entry outside the delivery path's seven — `decide`, `specify`, `code`, `verify`, `integrate`, `release`, `operate` | error |
| `ai/` `layer` entry outside `thread`, `upkeep`, `harness` | error |
| `ai/` chapter with neither `stage` nor `layer`, other than a `concept` applied throughout — a usage off the picture | warning |
| `ai/` `substage` entry not `<stage>/<kebab-word>`, or under a stage the chapter's `stage` does not list | error |
| `ai/` `feeds` entry without its `: <label>`, or whose reference does not resolve | error |
| `ai/` `evidence` outside `recorded`, `partial`, `fired`, `none` | error |
| `ai/` `trial` or `candidate` chapter without a `- **Moves up when** —` bullet, or any other chapter with one | warning |
| `ai/` `stage`, `substage`, `layer`, `feeds`, or `evidence` on a file-level block — a file groups chapters and places none of them | error |
| `ai/` `related` entry reaching into `tech/` — the tool a usage rests on goes in `depends-on`, which is what the picture's platforms row draws | warning |
| A directory missing the root document its folder convention names | warning |
| A page-named demo — `demo.html`, or `<page>.demo.html` for a page `domain/` prescribes — without its page beside it | error |
| A demo with no page beside it that no `demo` field names | error |
| A `demo` entry naming a file that does not exist or is no demo | error |
| A `demo` address whose screen, anchor, walkthrough, step, or panel key the demo's `demo-model` does not list | error |
| A requirement's free walkthrough address whose id matches no inline `#### Scenario:` slug under it | error |
| A hand-written walkthrough address on a requirement that is a linked walkthrough, or that sits beside a `Proved by:` case and matches no inline `#### Scenario:` slug — its walkthroughs are derived | warning |
| A linked walkthrough whose `part` names no scenarios file, or a part the file does not have | error |
| A linked walkthrough step whose `step` lies past the part's last step | error |
| A linked walkthrough whose `signature` is not its journey's current one — stale until its text is re-copied | warning |
| A linked walkthrough step whose embedded `text` is not the part step it names — drifted; a warning while the walkthrough is stale | error |
| A playthrough whose `journey` names no scenarios file or no journey in it; a step naming a part the journey lacks, a step past its part, or a step out of the journey's order | error |
| A playthrough whose `signature` is not its journey's current one, or that shows no step of one of the journey's parts | warning |
| A playthrough step whose embedded `text` is not the part step it names — drifted; a warning while the playthrough is stale | error |
| A `playthrough` entry that is not `<demo>#walkthrough/<id>`, whose walkthrough the demo does not list, or whose walkthrough plays no journey; the field on any chapter but a `feature` or `sub-feature` | error |
| A `playthrough` entry whose journey's `related` does not name the feature | warning |
| A demo linking a walkthrough to a part where the scenario tools are not installed beside devbook-meta, so its steps, signature, and text go unchecked | warning |
| A demo with no `demo-model`, or one that is not JSON | error |
| A `demo-model` the template cannot read: a key it does not read, a screen without `id`, a role, flag, setting, viewport, or variant without `key`, a walkthrough without `id` and `steps`, a step without `screen` or `text`, a linked walkthrough whose `part` is not `<scenarios file>.md#<part>` or that has no 8-hex `signature`, a linked step without an ascending 1-based `step`, a playthrough whose `journey` is not `<scenarios file>.md#<journey>` or whose step lacks `part` or a 1-based `step`, a walkthrough with both `part` and `journey`, or a `signature`, `step`, or `part` on a free walkthrough — the shape the template's authoring reference states | error |
| A screen id or `data-anchor` missing from `demo-model`, or repeated — an anchor is repeated within one screen — and a walkthrough step naming either | error |
| A `<script>` outside the template's managed region (`template:begin` to `template:end`) other than `demo-model` and `demo-meta` | error |
| Anything a demo fetches from the network: a remote `src`, `href`, `srcset`, CSS `url()` or `@import`, or a `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or `sendBeacon` call | error |
| A demo under `domain/`, or a change's copy landing there, with more than one variant | error |
| A demo over 500 KB | warning |
| A code comment's *See* link to a devbook file that does not exist, an anchor its headings do not render, or an ADR number with no record under `.devbook/architecture/adr/` | error |
| A demo with no managed region, or more than one | error |
| A demo whose region matches no template version — its text hashes to something other than its own begin marker's `hash` — because it was edited by hand | error |
| A demo whose region is an earlier template version than `.devbook/design/demo-template.html`'s | warning |
| A template whose begin marker does not carry its own region's hash | error |
| Demos with no template at `.devbook/design/demo-template.html`, so only hand edits are checked | warning |
| A `demo-meta` that is not JSON, has no `question`, or holds anything beside it | error |

### Literal escape sequences

A tool writing Markdown through a shell can emit an escape sequence instead of
the newline it stands for. The result is silent and out of proportion: a
`## Heading` glued onto the end of the previous line stops being a heading, so
the chapter vanishes from the outline, the graph, and every check that reasons
about headings — including all of the `type` validation above. Nothing else here
can see it, because by then the heading is prose.

So the generator scans body text for a literal `` `r`n ``, `\r\n`, or `\n` and
reports a warning. Fenced code blocks are skipped, as are backticked spans, so
documentation that discusses escape sequences does not trip it. `\t` is
deliberately not matched: it breaks no structure and collides with unformatted
Windows paths. `node escape-lint.test.mjs` covers the cases.

## Output shape: `index.json`

The same envelope, followed by `entries` — a nested, **ordered** tree of the
area's readable content. A viewer walks `entries` top to bottom instead of
sorting filenames.

```jsonc
{
  "schemaVersion": 5,
  "generatedBy": ".devbook/_tools/devbook-meta/build.mjs",
  "scope": ".devbook/domain",
  "sources": [".devbook/domain"],
  "problems": [],
  "entries": [
    { "type": "directory", "name": "ordering", "path": ".devbook/domain/ordering",
      "title": "Ordering",
      "children": [
        { "type": "file", "name": "domain.md", "path": ".devbook/domain/ordering/domain.md",
          "title": "Ordering", "kind": "domain",
          "summary": "Owns the lifecycle of a customer order.", "diagrams": 1,
          "root": true },
        { "type": "file", "name": "features.md", "path": ".devbook/domain/ordering/features.md",
          "title": "Ordering", "kind": "features" }
      ] }
  ]
}
```

A numbered area carries `number` on every entry it could resolve one for, and
`date` wherever the document declares one:

```jsonc
"entries": [
  { "type": "file", "name": "README.md", "path": ".devbook/architecture/adr/README.md",
    "title": "Architecture Decisions", "root": true },
  { "type": "file", "name": "0002-api.md", "path": ".devbook/architecture/adr/0002-api.md",
    "title": "API", "number": 2, "date": "2025-11-02" },
  { "type": "file", "name": "0007-storage.md", "path": ".devbook/architecture/adr/0007-storage.md",
    "title": "Storage", "number": 7, "date": "2026-03-04" },
  { "type": "file", "name": "0010-hosting.md", "path": ".devbook/architecture/adr/0010-hosting.md",
    "title": "Hosting", "number": 10, "date": "2026-07-19" }
]
```

`number` is resolved from the `number` field or the filename, whichever is
available, and a `directory` entry gets one from a numbered folder name. Both
`number` and `date` are omitted when there is nothing to report, like every
other optional entry field.

On a `file` entry, `kind` is the authored `type` field — what distinguishes six
identically-titled files of a bounded context. It is omitted for folders that
define no value set. On an `area` entry it is the devbook folder itself
(`domain`, `architecture`, …), which is that entry's equivalent answer to "what kind of
thing is this".

### `rating`

A `tech/` or `ai/` file entry carries the file block's `rating` as authored.
Every other entry carries none: a merged document is in force, and its workflow
state, where it has one, is the host's. `tech/` and `ai/` have no value to omit,
so a missing `rating` there is reported by `validateDocument` as an error — the
corpus is broken, not at rest; do not paper over it in a viewer.

### `tests` on a file entry

A `file` entry carries the document's **file-level** `tests` entries, always as a
list. It is there for the same reason `summary` is: a list view wants to badge
what covers each document — "2 tests", "no e2e" — without opening it.
Chapter-level entries are not rolled up into it; those live on their chapter's
node in `graph.json`, which is where a consumer goes for per-chapter detail.

### `summary` and `diagrams`

Two optional fields on a `file` entry, both omitted when they would be empty.
They exist so a viewer can render a devbook folder's **list view** — a lede
under each title, a "3 diagrams" badge beside a chapter — without opening a
single Markdown file. Without them a consumer has to parse the whole corpus to
draw a list, which is the exact cost the index was built to avoid. Both fall
out of the parse the generator already performs, so they cost nothing to emit.

**`summary`** — the document's lede. That is the blockquote the
`devbook-chapter-metadata` instructions place directly after the file-level
`meta` block; a document with no blockquote falls back to its first paragraph
of prose. Either way it is the text before the first `##`, reduced to plain
text (links and emphasis flattened to their content) and capped at 300
characters on a word boundary with an ellipsis. Omitted when the document opens
straight into a chapter.

**`diagrams`** — how many diagrams the document embeds, counting mermaid code
fences and Markdown image embeds across the whole file. Both are diagrams to a
reader, and the devbook folders use images for nothing else. A fence nested
inside a wider fence is content, not a diagram, and is not counted. Omitted when
the document embeds none.

Neither field is a reference, so neither produces a graph edge; they do not
appear in `graph.json` at all.

At the repository scope the top level is `type: "area"` — one entry per
devbook folder, in canonical area order.

Ordering never comes from one document listing its siblings. Per directory:

1. The **root document** sorts first — the file declaring `index: root`, else the
   entry point its folder convention names (`outline.mjs`'s
   `DIRECTORY_CONVENTION` table). A convention-covered directory missing its root
   document is a warning; two `index: root` in one directory is an error.
2. If anything left carries a **number** — from the `number` field, or parsed
   from a numbered filename such as `09-…`, `0007-…`, or `ADR-0007-…` — the
   directory sorts by that number ascending, so 10 follows 7. Unnumbered entries
   are filename-sorted after the numbered run.
3. Otherwise the folder convention's prescribed sequence applies, with anything
   else filename-sorted in between.
4. A directory that is neither numbered nor covered by a convention sorts by
   filename.

A document declaring `index: exclude` is left out of the outline but stays a node
in `graph.json` — it is still referenceable content, just not something a viewer
lists. So an area's `index.json` file count can be lower than its
`graph.json` file-node count. See the `devbook-chapter-fields` instructions.

`_`-prefixed folders (such as `_meta/` itself) are tooling, not content, and
are excluded from the outline.

## Output shape: `naming.json`

The ubiquitous language of every `domain/` context in the scope, as a list. The
graph's term nodes carry a label and nothing else, so a reader that wants to
show what a term *means* would otherwise parse Markdown; this is that list.

```jsonc
{
  // The register's own version, not the contract version graph.json and index.json
  // carry: a consumer outside this repository pins it. An added field leaves it
  // at 1; a removed or redefined one raises it.
  "schemaVersion": 1,
  "generatedBy": ".devbook/_tools/devbook-meta/build.mjs",
  "scope": ".",
  "sources": [".devbook/domain"],
  "stats": { "terms": 2, "aliases": 3 },
  "problems": [],
  // Sorted by name, case-insensitively.
  "terms": [
    {
      "name": "Checkout",
      // The chapter's lede: its first paragraph or blockquote, joined to one
      // line, inline Markdown kept. "" when the chapter has none.
      "description": "The step where a customer turns a basket into an `Order`.",
      // <path>#<anchor>, the same id as the chapter's node in graph.json.
      "id": ".devbook/domain/ordering/domain.md#checkout",
      "path": ".devbook/domain/ordering/domain.md",
      "anchor": "checkout",
      // Plain strings from the chapter's `aliases` field; [] when it has none.
      "aliases": ["Afrekenen"],
      // The chapter's `related` references, verbatim.
      "related": [".devbook/domain/ordering/domain.md#order"]
    }
  ]
}
```

A term is one of two things, both in `domain/`:

- a `term` chapter, which the domain rule places under `domain.md`'s
  `## Ubiquitous Language`;
- any other chapter carrying `aliases` — an aggregate, an entity, an event —
  listed under its own title, because a modelled concept is its own glossary
  entry.

A `requirement` or `invariant` chapter is never a term: its `aliases` are the
codes the rule is cited by, which rules split from one source row share, not
names of a concept.

`architecture/12-glossary.md` is not read: its "Also called" line is prose, not an
`aliases` field, and the register reads fields only. A folder with no terms
writes `{ "terms": [], "problems": [] }`, so every `_meta/` holds the same four
files.

`problems` uses the shape the other documents use, and holds two warnings:
a term with no lede, and a spelling — a name or an alias, compared
case-insensitively — that two terms claim. Neither fails `--check`.

## Output shape: `scenarios.json`

Every journey in the scope, as one register. A journey's `###` parts owe no
`meta` block, so they are no nodes in `graph.json`, and the `Proved by:` lines
pointing at them sit in requirement cases, not in a field: a reader that wants
the journeys would otherwise parse every scenarios file and every requirements
file. This is that list, from the scenario pass the check already runs.

```jsonc
{
  // The register's own version, like naming.json's: its readers — spec-manager
  // and Backlog — live outside this repository and pin it. An added field
  // leaves it alone; a removed or redefined one raises it. 2 lists journeys by
  // address, where 1 listed pages by stem.
  "schemaVersion": 2,
  "generatedBy": ".devbook/_tools/devbook-meta/build.mjs",
  "scope": ".",
  "sources": [".devbook/domain"],
  // `unclaimed` counts the parts no requirement case points at.
  "stats": { "journeys": 1, "parts": 2, "labels": 2, "unclaimed": 1 },
  // The graph's problems on the files the journeys sit in: a setup field that
  // does not resolve, an unclaimed part. A `Proved by:` into another context's
  // journey is reported on the requirements file, so it is not listed here.
  "problems": [],
  // Sorted by file, then in file order.
  "scenarios": [
    {
      // `<scenarios file>#<journey>`: the journey's identity for every tool.
      "id": ".devbook/domain/work/scenarios.md#set-up-and-fill-the-backlog",
      "path": ".devbook/domain/work/scenarios.md",
      // The journey's anchor, and the name of its run folder beside the file:
      // .devbook/domain/work/scenarios/set-up-and-fill-the-backlog/.
      "anchor": "set-up-and-fill-the-backlog",
      "title": "Set up and fill the backlog",
      // The six setup fields as written. `start` and `profile` are a string or
      // null; the other four are lists, [] when absent. References stay
      // relative, the way the journey wrote them.
      "setup": {
        "start": "/products/webshop/backlog",
        "actor": ["actors.md#product-owner"],
        "data": ["webshop-without-statuses"],
        "profile": "tenant-acme",
        "flags": ["context.md#new-board", "-context.md#legacy-filters"],
        "settings": ["context.md#backlog-max-columns=5"]
      },
      // Every `shot:<label>` in order, with the anchor of the part it sits
      // in — null above the first part.
      "labels": [
        { "label": "statuses-set-up", "part": "statuses-are-set-up" },
        { "label": "after-drag", "part": "an-item-is-moved" }
      ],
      // One per `###`, in order.
      "parts": [
        {
          "title": "Statuses are set up",
          "anchor": "statuses-are-set-up",
          // <path>#<anchor>: what `related` and `Proved by:` address.
          "id": ".devbook/domain/work/scenarios.md#statuses-are-set-up",
          "labels": ["statuses-set-up"],
          // Every requirement case whose `Proved by:` names this part, by the
          // requirement chapter's id and the case's name without `Scenario:`.
          "provedBy": [
            {
              "requirement": ".devbook/domain/work/requirements.md#requirement-columns-follow-the-status-order",
              "case": "Statuses are set up"
            }
          ]
        },
        {
          "title": "An item is moved",
          "anchor": "an-item-is-moved",
          "id": ".devbook/domain/work/scenarios.md#an-item-is-moved",
          "labels": ["after-drag"],
          "provedBy": []
        }
      ]
    }
  ]
}
```

Run state is not here: a run is a file in the journey's run folder, written by the
suite, and a reader compares its signature with the journey's. A folder with no
journey writes `{ "scenarios": [], "problems": [] }`, so every `_meta/` holds the
same four files.
