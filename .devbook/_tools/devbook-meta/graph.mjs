// graph.mjs — derives the cross-folder reference graph from the `meta` blocks
// embedded in .devbook/arc42/, domain/, tech/, design/, and ai/.
//
// Markdown stays canonical; this produces the *derived* index. Output shape is
// Cytoscape.js `elements` JSON, which most graph libraries consume natively or
// map from trivially.
//
// Consumed by the `build.mjs` CLI and by any viewer that imports it, so
// the CLI output and a live view can never disagree.

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    parseDocument,
    domainFileName,
    folderKindForPath,
    resolveType,
    validateDocument,
    slugify,
    documentNumber,
    recordFolder,
    isExtensionField,
    proseLinks,
    changePathParts,
    isUnitRoot,
    parseFeed,
    proofIssues,
    provedByCases,
    scenarioNameIssues,
    RATING_FIELD,
    RULE_FIELD,
    SLO_FIELD,
    DEVBOOK_FOLDER_NAMES,
    DEVBOOK_ROOT,
    CHANGES_ROOT,
} from "./metadata.mjs";
import { changeFiles, checkDelta } from "./delta.mjs";
import { demoProblems, linkedWalkthroughs, requirementScenarios } from "./demo.mjs";
import { scenarioProblems, testingLevelOf } from "./scenario.mjs";
import { proseIssues, prosePolicyOf } from "./prose-budget.mjs";
import { c4Graph } from "./c4-graph.mjs";

/**
 * Every devbook folder this convention recognizes, as the repository path it
 * lives at: `.devbook/arc42`, `.devbook/domain`, and so on. A repository adopts
 * any subset. A scope is one of these, or the repository rollup.
 */
export const DEVBOOK_FOLDERS = DEVBOOK_FOLDER_NAMES.map((name) => `${DEVBOOK_ROOT}/${name}`);

export { DEVBOOK_FOLDER_NAMES, DEVBOOK_ROOT, CHANGES_ROOT };

// The chapter that lists every debt record, per devbook-arc42.md.
const DEBT_CHAPTER = `${DEVBOOK_ROOT}/arc42/11-risks-and-technical-debt.md`;

// The repo-visible contract: one number covering the metadata schema a
// repository authors and the derived artifacts a consumer reads. It moves only
// when something repo-visible changes shape, which is why a plugin release
// usually leaves it alone — and why the migration ledger keys off it.
//
// Version 11 adds `context.md` to `domain/` as a bounded context's root
// document, with `feature-flag` and `setting` chapters, and changes the shape
// of a feature's `feature-flag` field from a bare application key to a
// reference to one of those chapters — so it produces a `gated-by` edge now,
// beside the new `setting` field and its `configured-by` edge. A repository whose contexts have no
// `context.md`, or whose features still carry bare keys, stops validating, so
// `migrations/011-context-md/` writes the file and rewrites the keys.
// Version 10 removes `naming` from the `domain/` file types and with it the
// optional `naming.md`: a term that is a chapter carries its `aliases` on that
// chapter, and the rest are `term` chapters under `domain.md`'s
// `## Ubiquitous Language` grouping. A repository still carrying the file
// stops validating, so `migrations/010-terms-live-in-domain-md/` folds it in.
// Versions 8 and 9 were shipped by pre-1.0.0 migrations that no longer exist.
// Version 7 is additive over 6: the nested `.devbook/` layout is recognized
// alongside the flat dot-folders, and `bounded-context` joins the `.domain`
// chapter types so a context-map section can be addressed. Nothing that
// validated under 6 stops validating, so there is no migration folder.
// Version 6 removes `.backlog` from the recognized folders and with it the
// `implements` reference field, and adds two things on top of 5: the shared
// `approved` rung with its `approved-by`/`approved-at` record, and the opaque
// `ext` namespace an L1 plugin persists its own state in. Only the removal was
// breaking; its migration predates 1.0.0 and no longer ships. Version 5 was
// additive over 4: `status` may now be resolved from the folder's resting value
// rather than read off the block, and both artifacts gained an optional
// `statusDeclared: false` marking the entries where that happened. Version 4
// was additive over 3, adding the `tests` field carrying the
// `<level>:<runner>:<selector>` test identifiers a chapter or file declares.
// Version 13 adds three things and takes one away. It adds the optional
// `approved-hash` fingerprint, the `accepted` rung with
// `accepted-by`/`accepted-at`/`accepted-hash` above `approved`, and a
// `.domain` bounded context's freedom to carry a page the convention does not
// name, whose file-level `type` is its own filename. It removes both decision
// rungs, and their six record fields, from every folder but `.domain`: the
// question they answer is asked of the model, and a rung on a chapter that
// rates a technology put two unrelated statements in one field. That removal
// is breaking — a chapter outside `.domain` holding `status: approved` stops
// validating — so `migrations/013-decision-rungs-are-domains/` takes the
// record off, and says which `.tech`/`.ai` chapters need a rating no script
// can recover.
// Version 12 changes no chapter shape: it retires the checkout layer of the
// stack-config overlay and the `.gitignore` block devbook materialized for it,
// so the stamp's `materialized` no longer carries `.gitignore#devbook`.
// Version 14 gives a `.domain` bounded context `requirements.md` and
// `invariants.md`, and with them four chapter types — `requirements` and
// `invariants` for the per-feature and per-aggregate grouping chapters,
// `requirement` and `invariant` for one rule — plus the two file types. A
// `requirements`/`invariants` chapter's `related` is held to a
// `feature`/`sub-feature` or `aggregate`/`domain-service` chapter, the way a
// switch reference already is. Every part of it is an added value with a safe
// default: nothing written under 13 stops validating, the aggregate's
// `### Invariants` table is still a legal structural heading, and no state
// exists for a script to move — so there is no `migrations/014-*`. Converting
// a table into chapters is editorial work a repository does when it chooses to.
// Version 15 changes no chapter shape: it renames the skill ids a stack config
// binds — every `install` becomes `init` and `update`, `devbook:check` becomes
// `devbook:validate`, `devbook-config:setup` becomes `devbook-config:init` —
// and the `devbook-check` schedule. A config still naming an old id binds a
// skill that no longer exists, so `migrations/015-openspec-verbs/` rewrites
// the committed config and both overlay layers.
// Version 16 gives `.domain`'s `bounded-context` chapter an optional
// `deployment` — `service` or `module` — for how the context ships, and the
// context's own `context.md` the same field on its file-level block; where a
// chapter's `related` names that `context.md`, the two must agree. An added
// field with no default to assume, so nothing written under 15 stops
// validating and there is no `migrations/016-*`.
// Version 17 moves a context's invariants out of their own `invariants.md` and
// into a subpage of the domain page whose aggregates enforce them:
// `domain.invariants.md`, and `domain.<name>.invariants.md` beside a split
// `domain.<name>.md`. The old names still validate for one release, with a
// warning, and `migrations/017-invariants-under-domain/` moves the files and
// rewrites every reference into them — a moved path is broken in every
// repository until a script moves it.
// Version 18 takes the scenarios off invariants and retitles the behaviour
// files by kind. An `### Invariant:` is a claim, its rejection code, and its
// `Enforced at:` line, proved by the `unit` test in `tests`; only a
// requirement is warned for having no `#### Scenario:`, and a scenario an older
// invariant still carries is tolerated. `requirements.md` is titled
// `# Requirements` and an invariants subpage `# Invariants`, so a menu listing
// pages by title can tell them from the context's other pages; a
// `requirements.<name>.md` split takes its feature's name, so the entries
// under `requirements.md` differ. A file still
// titled by its context validates; `migrations/018-behaviour-titles/`
// retitles it, because reconcile never touches an authored file.
//
// Version 19 lets an invariants chapter pair with the `## Shared Value
// Objects` or `## Shared Enums` grouping, so a shared type's own rules sit
// beside it in `domain.invariants.md` instead of under an aggregate that
// happens to use it. It only widens what `related` may name: nothing written
// under 18 stops validating, and no migration is owed.
//
// Version 20 lets a repository declare its own `status` ladder per folder, file
// glob, and block level in `.devbook/statuses.json` (statuses.mjs). The resting
// value, the decision rungs, and a required rating stay devbook's; a folder or a
// block the file does not name takes the built-in ladder, so a repository with
// no file validates exactly as under 19 and no migration is owed.
//
// Version 21 removes the review triad — `review`, `reviewer`, `review-at`.
// A review in progress is the chapter's `status` rung plus its open
// annotation fences, and who owes the next move lives in the pull request
// or the tracker. A leftover field is reported by name, and
// `migrations/021-no-review-triad/` deletes it.
//
// Version 22 gives `.design` its one chapter type, `requirement`: a rule a
// component keeps or breaks, as a `### Requirement:` with `#### Scenario:`
// cases under the component's chapter, held to `e2e` by the coverage warning.
// Every other `.design` chapter stays untyped, so nothing written under 21
// stops validating, and no migration is owed.
//
// Version 23 adopts the change folder, `openspec/changes/`, as a folder kind:
// each change's `proposal.md` is a `type: change` file at `status: proposed`
// with a `category`, each file under its `devbook-delta/` is a delta checked by
// the merge in delta.mjs, `archive/` is never indexed, and `change` is legal on
// any chapter as the merge's provenance. A repository without the folder
// validates exactly as under 22, and no migration is owed.
//
// Version 24 gives a change's `proposal.md` the two decision rungs, `approved`
// and `accepted`, with the six record fields, for the whole change: its
// fingerprint covers the proposal and every delta, an open question anywhere
// in the change stands against a rung, and `delta.mjs --apply` merges only an
// accepted change over its current fingerprint. The merge writes no rung onto
// the chapters it lands in and lifts one it makes stale. `domain/`'s own rungs
// are unchanged, so nothing written under 23 stops validating, and no
// migration is owed.
//
// Version 25 gives `.domain`, `.arc42`, and `.design` an optional `sync` —
// `push`, `pull`, `sync`, `report`, or `off` — for which way a chapter and its
// code sync, set on a folder overview, a `context.md`, a context page, or a
// unit's root chapter, nearest wins, `report` when none does. It is refused on
// a chapter a unit owns and on `requirements*.md` and `*.invariants.md`, and a
// value no unit inherits is warned. A `domain-event` is warned when its
// `related` names no aggregate or domain service raising it. Absent means
// `report`, today's behaviour, so nothing written under 24 stops validating
// and no migration is owed.
//
// Version 26 learns the click demos: the optional `demo` field on any chapter
// and on a change's `proposal.md` and `solution.md`, each address resolved
// against the demo's `demo-model`, and a requirement's walkthrough held to one
// of its own scenarios. Every `*.demo.html` keeps the HTML contract — its
// screens and anchors listed in `demo-model` once, no script outside the
// template's managed region but `demo-model` and `demo-meta`, nothing fetched,
// one variant under domain/, and 500 KB as a warning — and a page-named demo
// sits beside its page. A demo is folded into the fingerprint of the blocks it
// belongs to, so editing one lifts their approval. A corpus with no demo and no
// `demo` field validates and fingerprints exactly as under 25, and no
// migration is owed.
//
// Version 27 changes no chapter: the procedures fold into devbook, so their
// stamp entry moves from `components.devbook-procedures` to
// `components.devbook` — `procedures.adopted` beside the folders' `adopted`,
// and every procedure file in devbook's `materialized`, hashes kept. It ships
// as `migrations/027-procedures-in-devbook/`, with the procedures' own
// `001`–`004` carried over under their shipped ids.
//
// Version 28 makes a `user` and a `technical` actor chapter a sync unit's
// root, for the `actor` converter kind: `sync` is legal on them, and a value
// on `actors.md` is inherited by its users and technical actors. An
// `organisation` roots no unit, so `sync` on one is still refused and an
// `actors.md` of organisations only is still warned. Additive: a corpus
// written under 27 validates unchanged, and no migration is owed.
//
// Version 29 leaves a demo's managed region out of every fingerprint, so
// `demo-template.mjs --refresh` lifts no approval, and reads `demo-model` only
// in the shape the template's authoring reference states. A corpus with no
// demo fingerprints as under 28. A page approved over a demo under 28 reads as
// changed once and is approved again; demos are days old and no migration is
// owed for a value the approval gate rewrites.
//
// Version 30 learns the scenario page: a `.domain` file typed `scenario`, in a
// bounded context at any depth, whose `##` parts owe no block and stay
// addressable, whose `status` is absent, `draft`, or `proposed`, which carries
// no `tests`, and whose stem is unique across the corpus. The six setup fields
// — `start`, `actor`, `data`, `profile`, `flags`, `settings` — are legal there
// alone and resolve against the chapters and `.devbook/scenarios/profiles.json`;
// a step opens with a bold Given, When, Then or And; a `shot:` or `scenario:`
// image is no diagram, and a `scenario:` reference must name a page. A
// requirement's `#### Scenario:` may hold one `Proved by: <page>.md#<part>`
// line instead of its own steps, which must name a part and derives the
// requirement's `e2e` entry; a part no case points at is reported. The type
// anywhere else is an error, and a setup field anywhere else — an
// unrecognized-field warning under 29 — is one too: neither has a meaning a
// corpus could have relied on, so it is an added value with a safe default and
// no migration is owed.
//
// Version 31 takes the change folder out of the graph: a proposal and its
// deltas are still checked — the proposal's lint, rungs, and fingerprint, each
// delta through `checkDelta` — but none is a node, so a delta may name a
// chapter only its own change adds. A devbook chapter's `related`,
// `depends-on`, or prose link into `openspec/changes/` is an error: a change
// points at the devbook, never the reverse. No chapter shape moves, and no
// migration is owed.
//
// Version 32 moves the journey into a file of its context: `scenarios.md`, or
// a split `scenarios.<name>.md`, holds one journey per `##` chapter typed
// `scenario`, carrying the setup fields, and its `###` headings are the
// parts. A journey is addressed `<scenarios file>#<journey>`, so any number
// of features and requirements point at it through `related`; every journey
// and part anchor is unique in its file, `Proved by:` names `<scenarios
// file>#<part>` resolved from the requirement's folder, `scenario:` images
// name the file from `.devbook/domain/`, and the stem register is gone. A
// journey's runs live beside its file, in `<file without .md>/<journey>/`. A
// whole file typed `scenario` is an error; `032-scenarios-md` folds each one
// into its context's `scenarios.md` and moves its references, runs, and spec
// header with it.
//
// Version 33 reads the C4 model. `.devbook/arc42/workspace.dsl`, when it
// exists, is read by c4.mjs into `element` and `view` nodes with `contains`
// and `relationship` edges, and a section embedding `![…](c4:<key>)` gets an
// `embeds` edge to the view. Four fields join: `c4` and `c4-touches` on any
// arc42/ or domain/ block, each entry an element of the workspace and an edge
// of its name; `code` on a building block's top-level block, the folders that
// hold its code; and `severity` on a debt record's top-level block. A debt
// record's `status` takes its own ladder — identified, planned, in-progress,
// resolved, resting at `identified` — and a folder rung there is a warning. The
// errors are a workspace that does not read clean, an element without a
// one-line description, an embed or a field naming nothing the workspace
// defines, a view embedded twice or in a chapter its kind does not belong to;
// a view no chapter embeds and a debt record without `severity` are warnings.
// A corpus with no workspace and none of the fields validates as under 32, so
// no migration is owed.
//
// Version 34 lets a `.tech` chapter be typed `plugin`, `skill`, or `agent`,
// the `.ai` words meaning the same thing: a technology that is a Claude Code
// plugin, skill, or agent. Each is an added value, so a corpus written under
// 33 validates unchanged and no migration is owed.
//
// Version 35 places an `.ai` chapter on the seven-stage delivery path —
// decide, specify, code, verify, integrate, release, operate — or on the
// thread, upkeep, or harness layer beneath it, with `substage`, `feeds`,
// `evidence`, and a **Moves up when** bullet on a trial or candidate chapter.
// The DevOps loop's eight stage words are errors, so it ships
// `035-delivery-path-stages`, which maps each onto the path and adds none of
// the new fields: placing a chapter on a layer is the repository's to do.
//
// Version 36 lets a demo play a journey end to end. A walkthrough in
// `demo-model` may be a playthrough: `journey` names a whole journey, its
// `signature` the journey's, and each step `part` and `step` the part step it
// shows, in the journey's order, with that step's text embedded. A `feature`
// or `sub-feature` chapter names the playthrough its page shows with
// `playthrough`, a list of `<demo>#walkthrough/<id>`, each a playthrough whole,
// carried on the node for the host that shows the page and folded into its
// fingerprint. A playthrough that skips a part, or whose journey does not name
// the feature, is warned. Both are added fields with a safe default, so a
// corpus written under 35 validates unchanged and no migration is owed.
//
// 37 retires `domain/`'s flow page: `flow.md` and every `flow.<name>.md`. A
// diagram opens the chapter of what it draws, and a file typed `flow` is an
// error. `037-flows-in-their-chapters` moves each section into its chapter.
//
// 38 takes workflow state off the chapter: a branch's devbook is true of its
// code, a merged chapter is in force, and the tool that runs a workflow keeps
// the state of a change proposal, a decision record, and a debt record through
// `devbook.decision@1`. `status` outside `tech/` and `ai/`, the two decision
// rungs and their six record fields, `sync`, `issue`, `effort`, `roadmap`, and
// `change` are errors naming `038-workflow-state-leaves-the-chapter`, which
// deletes them; a `tech/` or `ai/` rating is `rating`, which the same migration
// renames. `.devbook/statuses.json` is no longer read. A node carries `rating`
// where it has one and no `status` or `statusDeclared`, and the summary counts
// `nodesByRating`. The `annotation` fence retires with it: a review note is a
// comment thread in that tool, a fence left in a chapter is an error the same
// migration deletes, a node carries no `openNotes`, and `annotations.json` is
// no longer written.
//
// 39 drops `domain/`'s context map for the C4 workspace. `context-map.md`,
// its `bounded-context` sections, and the `deployment` field are retired: a
// context's relationships and how it ships are elements and relationships of
// `.devbook/arc42/workspace.dsl`, the DDD pattern in a relationship's
// description and the subdomain class in a tag, and each `context.md` names its
// element in `c4`. A `context-map` file, a `bounded-context` chapter, and a
// `deployment` field are errors naming `039-context-map-joins-c4`, which moves
// them, and the pairing check between the map and `context.md` is gone.
//
// 40 changes no chapter: devbook ships no C4 generator, and each generated
// level is a repository procedure — `c4-containers`, `c4-components`,
// `c4-code` — in `procedures.adopted`. `040-c4-procedures` writes the recipe
// and adopts the procedure for every level a repository already generated.
//
// 41 lets a `type: invariant` chapter name the code rule that enforces it in
// `rule`, one id `<context>.<aggregate>.<rule>`, carried on the node. The
// field is reported on any other chapter and on a file-level block. An added
// field with a safe default: a corpus written under 40 validates unchanged and
// no migration is owed.
//
// 42 adds the `seam` test level and holds each rule chapter to its level of
// proof once the derived `e2e` entries are in: a requirement `seam`,
// `integration`, or `e2e`, and its journey's `e2e` when a case has `Proved by:`;
// an invariant `unit`; a design requirement `e2e`. A rule chapter with no
// `tests` is now reported too. Each finding warns below
// `policy["testing.level"]` 2 in `.devbook/config.json` and fails from 2. An
// added level and a default of 1: a corpus written under 41 still passes, and
// no migration is owed.
//
// 43 checks a requirement's test names against its cases: a `tests` entry that
// ends in a test title — a spec's `#<title>`, a snake_case .NET method, a
// pytest function — must name one of the requirement's `#### Scenario:` titles,
// as written or in snake_case. Drift warns below `policy["testing.level"]` 3
// and fails from 3. A check added at a default that only warns: no migration.
//
// 44 adds two optional proof links. A quality scenario — a chapter of arc42
// chapter 10 — may name `tests` at the `count` or `bench` level, which no other
// chapter may, and an `slo` naming the production alert that watches it, carried
// on the node. A `rule` id names one invariant across the corpus; two naming the
// same id are an error. Added levels and a field with a safe default: a corpus
// written under 43 validates unchanged unless two invariants already share a
// rule id, which a person resolves, so no migration is owed.
//
// 45 numbers every decision and debt record: a file under `arc42/adr/` or
// `arc42/tdr/` other than the index is `NNNN-<slug>.md`, its number unique in
// the folder, and carries no `number` field. A record named otherwise, the
// field, and a number two records share are errors; `042-numbered-records`
// numbers the set and rewrites every link to it.
//
// 46 makes an `arc42/` building block something the repository pulls in from
// outside it, never one of its own modules or bounded contexts, whose
// whitebox moves to the context's `context.md`. That page may carry `code`,
// and embeds a `container` or `component` view, a `dynamic` one under its
// `## Runtime`, and an `image` one under its `## Structure`. Both are added
// with a safe default; `046-blocks-are-external` moves what a repository
// wrote under the old meaning, one confirmed move at a time.
//
// 47 moves a run's local evidence to `.evidence/` at the repository root, the
// folder every evidence procedure writes and Spec Check, `pr-body`, and
// `publish-evidence` read. No chapter changes shape; `047-evidence-folder`
// rewrites each adopted procedure still as it landed.
//
// 48 changes no chapter shape: every component's `update` folds into its
// `init`, so `048-update-is-init` rewrites each `update` id a stack config or
// an overlay binds.
export const CONTRACT_VERSION = 48;

// The oldest contract a reconcile still carries forward. A migration lives
// for the major version it ships in: a major release raises this to the
// contract the previous major last reached and drops every `migrations/`
// folder at or below it. A stamp below the floor is refused in phase 1 of
// the reconcile — upgrade through the previous major's last release first —
// so a folder that is gone can never be a hole in a ledger. 9 is where 1.0.0
// shipped, and nothing published sits below it.
export const MINIMUM_CONTRACT_VERSION = 9;

// What the derived artifacts stamp themselves with. The same number under the
// name a consumer of `graph.json` / `index.json` reads it by: the schema those
// files follow *is* the contract, so keeping two counters would only let them
// drift. A contract bump with no migration folder is normal and harmless —
// presence of a migration decides whether one runs, never the version number.
export const SCHEMA_VERSION = CONTRACT_VERSION;
export const REPO_SCOPE = ".";

// Where a repository that adopts the convention keeps this folder: under
// `.devbook/`, beside the stack config and the stamp, because the generator is
// plain Node and `.github/` is one host's folder. The fallback for
// `generatedBy`, and still the right answer whenever the generator is not
// inside the repository it is indexing — a plugin install, or `--root`.
export const GENERATOR = ".devbook/_tools/devbook-meta/build.mjs";

const GENERATOR_FILE = fileURLToPath(new URL("./build.mjs", import.meta.url));

/**
 * The repository's prose budgets and `policy["prose.level"]`, read from the
 * committed `.devbook/config.json` the way the testing level is. An absent or
 * unreadable file is every default.
 */
async function prosePolicyAt(repoRoot) {
    try {
        return prosePolicyOf(JSON.parse(await readFile(path.join(repoRoot, DEVBOOK_ROOT, "config.json"), "utf8")));
    } catch {
        return prosePolicyOf(null);
    }
}


/**
 * What a derived artifact stamps as `generatedBy`: a repo-relative path to the
 * generator, so anyone finding a `_meta/` file knows how to regenerate it.
 *
 * A repository that vendors this folder somewhere other than the conventional
 * location — the one that authors the convention, for instance — gets a path
 * that actually resolves. When the generator sits outside the repository the
 * only honest answer is the conventional location: an absolute path would break
 * determinism, and a `../..` climb out of the repository is not repo-relative.
 */
export function generatorPath(repoRoot) {
    const relative = path.relative(path.resolve(repoRoot), GENERATOR_FILE);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return GENERATOR;
    return relative.split(path.sep).join("/");
}

// Metadata fields that hold `<path>` / `<path>#<slug>` references, and the edge
// type each one produces. Non-reference list fields (`aliases`, `alternatives`,
// `role`, `roadmap`, `stage`) are deliberately absent — they stay node attributes.
//
// A `feature-flag` gates the feature — `gated-by`; a `setting` gates or shapes
// it, so the edge says `configured-by` and leaves which to the setting's own
// values. The target's kind is held to the field below, since a reference that
// resolves to the wrong kind of chapter parses like a right one.
const REFERENCE_FIELDS = {
    "depends-on": "depends-on",
    "feature-flag": "gated-by",
    setting: "configured-by",
    related: "related",
    // `.ai`'s hand-off: each entry is `<path>#<anchor>: <label>`, and only the
    // part before the colon is a reference — the label rides on the edge.
    feeds: "feeds",
};

/**
 * The references one field of a node holds, each with the label its edge
 * carries. Only `feeds` has labels; an entry `parseFeed` rejects is the lint's
 * to report and draws no edge.
 */
function fieldReferences(node, field) {
    const entries = asList(node[field]);
    if (field !== "feeds") return entries.map((ref) => ({ ref, label: null }));
    return entries.map(parseFeed).filter(Boolean);
}

// The chapter `kind` each switch field must resolve to.
const SWITCH_TARGET_KIND = { "feature-flag": "feature-flag", setting: "setting" };

// The prose chapter each behaviour chapter pairs with, by the behaviour
// chapter's own kind. `requirements.md` and `invariants.md` hold what a feature
// promises and what an aggregate enforces; the prose half holds why it exists,
// who works with it, where the boundary runs. `related` is the only thing
// joining the two, so a behaviour chapter that names none is a half nobody can
// reach from the other side — reported as an error, like a switch reference
// landing on the wrong kind.
//
// A domain service is in the `invariants` row because it enforces rules of its
// own; what it *reacts* to is a requirement of whatever reacts, and lands in
// the `requirements` row through that feature. The `## Shared Value Objects`
// and `## Shared Enums` groupings are there because they hold what belongs to
// no single aggregate, and the rules a shared type enforces belong to it too:
// pinned under one aggregate that uses the type they read as that aggregate's,
// and copied under each they are the duplicate the prose side forbids. The
// groupings live on `domain.md`, which never splits, so their rules land in
// `domain.invariants.md` and the placement check below needs nothing more.
// The check asks for one entry of the right kind and no more: a chapter may
// link onward to anything else.
const RELATED_TARGET_KINDS = {
    requirements: ["feature", "sub-feature"],
    invariants: ["aggregate", "domain-service", "shared-value-objects", "shared-enums"],
};

// The chapter kinds a `domain-event`'s `related` names as the one that raises it.
const RAISER_KINDS = ["aggregate", "domain-service"];

// The authored `type` field is emitted under the node key `kind`, because
// `type` on a node is already the structural discriminator
// (`file`/`chapter`/`heading`/`external`). `.tech` nodes have always carried
// `kind`; the field is simply populated for every folder now.
const ATTRIBUTE_FIELDS = [
    // `.tech` and `.ai`: where the chapter stands on the adoption ladder.
    RATING_FIELD,
    "version",
    "aliases",
    "alternatives",
    "key",
    "default",
    "scope",
    "date",
    // `.ai`: how much the chapter's rating rests on.
    "evidence",
    // The change folder's own: a proposal's category.
    "category",
    // What a debt record costs while it stands, on its top-level block.
    "severity",
    // The code rule an invariant names, by id: no chapter, so no edge.
    RULE_FIELD,
    // The production alert a quality scenario names: no chapter, so no edge.
    SLO_FIELD,
];

// Non-reference fields whose authored form may be a scalar or a bracket list,
// and which are always emitted as a list so a consumer reading graph.json never
// has to branch on shape. `aliases`/`alternatives` above stay verbatim.
//
// `tests` is here rather than in REFERENCE_FIELDS because a test identifier
// names something in a test project, not a chapter, so it produces no edge — the
// same reason `role` and `.ai`'s `stage` stay attributes — a `role`
// names something in the authorization configuration.
//
// `demo` is here for the same reason: it names a place in a click demo, which
// is HTML and no node. demo.mjs resolves each address against the demo itself.
// So is `playthrough`, which names a demo walkthrough playing a whole journey:
// a host that shows a feature's page reads it here to offer the playthrough.
//
// `code` names a building block's folders, which are no nodes; `c4` and
// `c4-touches` are carried as written too, beside the edges c4-graph.mjs draws
// from them to the workspace's elements.
const LIST_ATTRIBUTE_FIELDS = ["role", "stage", "substage", "layer", "tests", "demo", "playthrough", "code", "c4", "c4-touches"];

/** Recursively collect Markdown files under a folder, as repo-relative posix paths. */
async function collectMarkdown(repoRoot, relFolder) {
    const results = [];
    async function walk(current) {
        let entries;
        try {
            entries = await readdir(path.join(repoRoot, current), { withFileTypes: true });
        } catch {
            return; // folder not present yet
        }
        for (const entry of entries) {
            const child = `${current}/${entry.name}`;
            if (entry.isDirectory()) await walk(child);
            else if (entry.isFile() && entry.name.endsWith(".md")) results.push(child);
        }
    }
    await walk(relFolder);
    return results.sort();
}

function asList(value) {
    if (value === null || value === undefined) return [];
    return Array.isArray(value) ? value : [value];
}

function applyMeta(node, meta, folder) {
    if (!meta) return;
    const declaredType = resolveType(folder, meta);
    if (declaredType !== null) node.kind = declaredType;
    for (const field of ATTRIBUTE_FIELDS) {
        if (meta[field] !== undefined && meta[field] !== null) node[field] = meta[field];
    }
    for (const field of LIST_ATTRIBUTE_FIELDS) {
        const values = asList(meta[field]);
        if (values.length) node[field] = values;
    }
    for (const field of Object.keys(REFERENCE_FIELDS)) {
        const refs = asList(meta[field]);
        if (refs.length) node[field] = refs;
    }
    // Everything under `ext` belongs to a plugin layered on top of devbook and
    // is carried through verbatim: same keys, same values, gathered under one
    // node key so a consumer can hand the block to its owner without having to
    // know what is in it. No edge is produced, and no value is inspected.
    const ext = {};
    for (const [key, value] of Object.entries(meta)) {
        if (isExtensionField(key)) ext[key] = value;
    }
    if (Object.keys(ext).length) node.ext = ext;
}

/**
 * A chapter's lede: its first paragraph or blockquote, joined to one line with
 * its inline Markdown kept as written. Fences — the `meta` block, a
 * diagram — are stepped over, and the next heading ends the
 * search, so a chapter that opens straight into a sub-chapter has none.
 *
 * Read from the lines `buildGraph` already holds, so the term register gets
 * its descriptions without a second pass over the corpus.
 */
function chapterLede(lines, headingLine) {
    let fence = null;
    const paragraph = [];
    for (let i = headingLine; i < lines.length; i++) {
        const line = lines[i];
        const marker = /^\s*(`{3,}|~{3,})/.exec(line);
        if (fence) {
            if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
            continue;
        }
        if (marker) {
            if (paragraph.length) break;
            fence = marker[1];
            continue;
        }
        if (/^#{1,6}\s/.test(line)) break;
        if (line.trim() === "") {
            if (paragraph.length) break;
            continue;
        }
        paragraph.push(line.replace(/^\s*>\s?/, "").trim());
    }
    const lede = paragraph.join(" ").replace(/\s+/g, " ").trim();
    return lede || null;
}

/**
 * Compose a file node's display label.
 *
 * A `domain/` file is titled by what it holds, so a split file's title is its
 * chapter's name and an older file's may still be the context's. The file's
 * `type` says which kind of page it is, and is left off when the title already
 * says it ("Domain" + `domain`).
 */
function composeFileLabel(title, type) {
    if (!type || slugify(title) === type) return title;
    return `${title} (${type})`;
}

/** Every block in one file that carries a `demo` or a `playthrough` field, for `demoProblems`. */
function demoHoldersOf(relPath, raw, chapters) {
    const holders = [];
    const scenarios = requirementScenarios(relPath, raw);
    for (const chapter of chapters) {
        if (chapter.meta?.demo == null) continue;
        const id = chapter.level === 1 ? relPath : `${relPath}#${chapter.slug}`;
        const refs = Array.isArray(chapter.meta.demo) ? chapter.meta.demo : [chapter.meta.demo];
        const cases = scenarios.get(id);
        holders.push({ id, path: relPath, refs, scenarios: cases?.inline ?? null, provedBy: cases?.proved ?? null });
    }
    for (const chapter of chapters) {
        if (chapter.meta?.playthrough == null) continue;
        const id = chapter.level === 1 ? relPath : `${relPath}#${chapter.slug}`;
        const refs = Array.isArray(chapter.meta.playthrough) ? chapter.meta.playthrough : [chapter.meta.playthrough];
        holders.push({ id, path: relPath, field: "playthrough", refs, scenarios: null, provedBy: null });
    }
    return holders;
}

/** Whether a repo-relative path is in the change folder, `archive/` included. */
function inChangeFolder(relPath) {
    const normalized = path.posix.normalize(String(relPath).replace(/\\/g, "/"));
    return normalized === CHANGES_ROOT || normalized.startsWith(`${CHANGES_ROOT}/`);
}

/**
 * Build the graph from every devbook document.
 *
 * Nodes: one per file, one per heading that carries a `meta` block, plus any
 * structural heading that something actually references. Edges: `contains`
 * from the structural hierarchy, and one per `depends-on`/`related` entry.
 */
export async function buildGraph(repoRoot, folders = null) {
    const nodes = new Map();
    const edges = [];
    const problems = [];
    // Every heading anchor in the corpus, including structural headings with no
    // `meta` block. Those are still legal reference targets — e.g. a .domain
    // term pointing at a Value Object sub-chapter covered by its parent
    // aggregate's block — so they are materialized on demand.
    const headingIndex = new Map();
    // The node id of every block that roots a sync unit. Kept off the nodes:
    // a root follows from the path and the type. `units.mjs` reads it.
    const unitRoots = new Set();
    // The record holding each number in `adr/` and `tdr/`, so a second claim on
    // one is reported: a record is cited by its number. Contract 42.
    const recordNumbers = new Map();
    // Each chapter's lede, by node id. Kept off the nodes so graph.json does
    // not change shape; the term register is its one reader.
    const ledes = new Map();
    // Every anchor each indexed file renders, and every link its prose
    // carries — resolved once the whole corpus is read.
    const anchors = new Map();
    const links = [];
    // Every block carrying a `demo` field, resolved against the demos once the
    // corpus is read.
    const demoHolders = [];
    // Every document as read, for the scenario pass that needs the whole
    // corpus at once.
    const docs = [];

    const layout = folders ? null : await discoverLayout(repoRoot);
    const scanned = folders ?? layout.folders;
    for (const stray of layout?.stray ?? []) {
        problems.push({
            severity: "error",
            message:
                `${stray}/ sits at the repository root. Only the \`${DEVBOOK_ROOT}/\` layout is ` +
                `supported: move it to ${DEVBOOK_ROOT}/${stray.slice(1)}/ and repoint every reference. ` +
                `It is not indexed here.`,
        });
    }

    // A repository's own status ladders were read from `.devbook/statuses.json`
    // until contract 38. Workflow state is the tool's now, and so are its
    // ladders; a file left behind is reported once, so nobody edits it expecting
    // the check to read it.
    if (await stat(path.join(repoRoot, DEVBOOK_ROOT, "statuses.json")).then(() => true, () => false)) {
        problems.push({
            severity: "warning",
            path: `${DEVBOOK_ROOT}/statuses.json`,
            message: `${DEVBOOK_ROOT}/statuses.json is no longer read: a change proposal's, a decision record's, and a debt record's state, and their ladders, are kept by the tool that runs the workflow. Delete the file once each host has imported it.`,
        });
    }

    // The change folder is checked beside the folders whenever it exists, but
    // it is no part of the graph: a change points at the devbook, never the
    // reverse, and a delta may name a chapter only its own change adds. Its
    // proposals and deltas are linted here; nothing in them becomes a node.
    // Its `archive/` is history and is never read.
    for (const relPath of await changeFiles(repoRoot)) {
        const raw = await readFile(path.join(repoRoot, relPath), "utf8");
        const parts = changePathParts(relPath);
        // A delta is checked by the merge that would apply it: its header, its
        // shape, every chapter it names resolved in its target, and the merged
        // target through the schema lint. A proposal is linted as it stands.
        const fileIssues =
            parts.part === "delta" ? (await checkDelta(repoRoot, relPath, raw)).issues : validateDocument(relPath, raw);
        for (const issue of fileIssues) {
            problems.push({ severity: issue.severity, path: relPath, message: `${relPath} ${issue.message}` });
        }
        demoHolders.push(...demoHoldersOf(relPath, raw, parseDocument(raw).chapters));
    }

    const files = (await Promise.all(scanned.map((folder) => collectMarkdown(repoRoot, folder)))).flat();

    for (const relPath of files) {
        const folder = folderKindForPath(relPath);
        const raw = await readFile(path.join(repoRoot, relPath), "utf8");
        const { fileTitle, chapters } = parseDocument(raw);
        const lines = raw.split(/\r?\n/);
        anchors.set(relPath, fileAnchors(chapters));
        links.push(...proseLinks(raw).map((link) => ({ ...link, from: relPath })));

        const fileMeta = chapters.find((c) => c.level === 1)?.meta ?? null;
        docs.push({ relPath, raw, chapters, fileMeta });
        const fileNode = {
            id: relPath,
            label: composeFileLabel(
                fileTitle ?? path.basename(relPath, ".md"),
                resolveType(folder, fileMeta)
            ),
            type: "file",
            folder,
            path: relPath,
        };

        // An .arc42 file is exactly one top-level chapter, so its level-1 block
        // serves as the file-level block; other folders follow the same shape.
        applyMeta(fileNode, fileMeta, folder);
        if (isUnitRoot(relPath, "file", fileMeta, 1)) unitRoots.add(fileNode.id);
        // Set outside applyMeta because it also comes from the filename, which
        // no metadata field can supply.
        const number = documentNumber(relPath, fileMeta);
        if (number !== null) fileNode.number = number;
        const record = recordFolder(relPath, fileMeta);
        if (record && number !== null) {
            const holder = recordNumbers.get(`${record}:${number}`);
            if (holder) {
                problems.push({
                    severity: "error",
                    path: relPath,
                    message: `${relPath} claims number ${number}, which ${holder} already holds — a record is cited by its number, so each is unique in \`${record}/\` and never reused. Give this one the next free number. See devbook-arc42.md.`,
                });
            } else recordNumbers.set(`${record}:${number}`, relPath);
        }
        nodes.set(fileNode.id, fileNode);

        // The schema lint, over every block in the file at once. It is the only
        // implementation of the per-block rules — the ratings, the value
        // shapes, the unrecognized-field sweep, a heading carrying no `meta`
        // block at all — so the gate runs it here rather than leaving it to the
        // editor extension, which not every author has open. Each issue keeps
        // its own severity: a warning stays a warning, and only an error fails
        // the run.
        for (const issue of validateDocument(relPath, raw)) {
            problems.push({
                severity: issue.severity,
                path: relPath,
                message: `${relPath} ${issue.message}`,
            });
        }

        demoHolders.push(...demoHoldersOf(relPath, raw, chapters));

        // Track the nearest enclosing addressable heading per level so
        // sub-chapters attach to their parent rather than to the file.
        const ancestors = [{ level: 1, id: relPath }];

        for (const chapter of chapters) {
            if (chapter.level === 1) continue;
            while (ancestors.length && ancestors[ancestors.length - 1].level >= chapter.level) {
                ancestors.pop();
            }
            const parentId = ancestors.length ? ancestors[ancestors.length - 1].id : relPath;

            const id = `${relPath}#${chapter.slug}`;

            // An anchor is claimed by any heading, structural ones included, so
            // this runs before the fence guard below. The first heading keeps
            // it — that is the one GitHub leaves unsuffixed — and the later one
            // is dropped rather than overwriting it.
            //
            // Only a collision with a chapter on either side is reported. A
            // chapter that cannot be addressed is the error; two structural
            // headings sharing an anchor is the ordinary shape of a chapter
            // file (`#### Scenario: The order is already confirmed` under two
            // rules in one `requirements.md`, `### Payload` under every event),
            // and those are materialized on demand, never referenced by
            // accident.
            if (headingIndex.has(id)) {
                if (chapter.meta || nodes.has(id)) {
                    problems.push({
                        severity: "error",
                        path: relPath,
                        message: `Duplicate chapter anchor "${id}" — two headings slugify identically, so a reference to it is ambiguous. The first heading keeps the anchor; the one on line ${chapter.line} is dropped from the graph and cannot be addressed.`,
                    });
                }
                continue;
            }

            headingIndex.set(id, {
                id,
                label: chapter.text,
                type: "heading",
                folder,
                path: relPath,
                slug: chapter.slug,
                level: chapter.level,
                line: chapter.line,
                parent: parentId,
            });

            if (!chapter.meta) continue; // structural heading, not an addressable chapter

            const node = {
                id,
                label: chapter.text,
                type: "chapter",
                folder,
                path: relPath,
                slug: chapter.slug,
                level: chapter.level,
                line: chapter.line,
            };
            applyMeta(node, chapter.meta, folder);
            if (isUnitRoot(relPath, "chapter", chapter.meta, chapter.level)) unitRoots.add(id);
            nodes.set(id, node);
            const lede = chapterLede(lines, chapter.line);
            if (lede) ledes.set(id, lede);
            ancestors.push({ level: chapter.level, id });

            edges.push({
                id: `contains:${parentId}->${id}`,
                source: parentId,
                target: id,
                type: "contains",
            });
        }
    }

    // Journeys are checked across the corpus once every chapter exists: the
    // setup fields, `scenario:` images, and the `Proved by:` pointers — whose
    // part, where a spec implements its journey, derives the requirement's
    // `e2e` entry, so nobody writes it by hand.
    const scenarios = await scenarioProblems(repoRoot, docs, nodes);
    problems.push(...scenarios.problems);
    // A test named after a case keeps the case's name. Only the authored
    // entries are compared: a derived `e2e` entry ends in a journey part's
    // title, not a case's.
    const testingLevel = await testingLevelOf(repoRoot);
    const casesOf = new Map();
    for (const doc of docs) {
        for (const scenarioCase of provedByCases(doc.relPath, doc.raw)) {
            const list = casesOf.get(scenarioCase.requirement) ?? [];
            list.push(scenarioCase.heading.replace(/^\s*Scenario:\s*/i, ""));
            casesOf.set(scenarioCase.requirement, list);
        }
    }
    for (const [id, cases] of casesOf) {
        const node = nodes.get(id);
        if (!node) continue;
        for (const issue of scenarioNameIssues(node.tests, cases, { testingLevel })) {
            problems.push({ severity: issue.severity, path: node.path, message: `${id} ${issue.message}` });
        }
    }
    // A bounded context's spec reads at three short levels: each feature,
    // requirement, and case is held to its prose budget at the severity
    // `policy["prose.level"]` gives it.
    const prosePolicy = await prosePolicyAt(repoRoot);
    for (const doc of docs) {
        if (folderKindForPath(doc.relPath) !== "domain") continue;
        for (const issue of proseIssues(doc.relPath, doc.raw, prosePolicy, doc.chapters)) {
            problems.push({ severity: issue.severity, path: doc.relPath, message: `${doc.relPath}#${issue.anchor} ${issue.message}` });
        }
    }
    for (const [id, entries] of scenarios.derivedTests) {
        const node = nodes.get(id);
        if (!node) continue;
        node.tests = [...new Set([...(node.tests ?? []), ...entries])];
    }
    // With every derived entry in place, each rule chapter is held to the
    // level of proof its file implies; `policy["testing.level"]` decides
    // whether a gap warns or fails.
    const provedBy = new Set(
        scenarios.register.flatMap((journey) => journey.parts.flatMap((part) => part.provedBy.map((c) => c.requirement)))
    );
    for (const node of nodes.values()) {
        if (node.level === 1) continue;
        for (const issue of proofIssues(node.folder, node.kind, node.tests, { provedBy: provedBy.has(node.id), testingLevel })) {
            problems.push({ severity: issue.severity, path: node.path, message: `${node.id} ${issue.message}` });
        }
    }
    // A rule id is the key one invariant, one rule in code, and its proving
    // test share, so two invariants naming the same id make it name neither.
    const ruleOwners = new Map();
    for (const node of nodes.values()) {
        if (node.folder !== "domain" || typeof node[RULE_FIELD] !== "string") continue;
        ruleOwners.set(node[RULE_FIELD], [...(ruleOwners.get(node[RULE_FIELD]) ?? []), node]);
    }
    for (const [rule, owners] of ruleOwners) {
        if (owners.length < 2) continue;
        problems.push({
            severity: "error",
            path: owners[1].path,
            message: `\`rule\` ${rule} is named by ${owners.length} invariants — ${owners.map((node) => node.id).join(", ")}. A rule id names one invariant; give each its own.`,
        });
    }
    // Its `demo` walkthroughs are derived the same way, beside the `tests`:
    // every walkthrough a demo under domain/ links to the part a `Proved by:`
    // case names.
    const linked = await linkedWalkthroughs(repoRoot, scanned, scenarios.register);
    problems.push(...linked.problems);
    for (const journey of scenarios.register) {
        for (const part of journey.parts) {
            const entries = linked.links.filter((link) => link.part === part.id).map((link) => `${link.demo}#walkthrough/${link.id}`);
            if (!entries.length) continue;
            for (const { requirement } of part.provedBy) {
                const node = nodes.get(requirement);
                if (node) node.demo = [...new Set([...asList(node.demo), ...entries])];
            }
        }
    }
    // A feature's playthrough plays a journey that walks the feature: the
    // journey's `related` names it, per devbook-demos.md. One that does not
    // is shown on a page the journey never claims to walk through.
    const playedJourney = new Map(linked.plays.map((play) => [`${play.demo}#walkthrough/${play.id}`, play.journey]));
    for (const node of nodes.values()) {
        for (const entry of asList(node.playthrough)) {
            const journeyId = playedJourney.get(String(entry));
            const journey = journeyId && nodes.get(journeyId);
            if (!journey || asList(journey.related).includes(node.id)) continue;
            problems.push({
                severity: "warning",
                path: node.path,
                message: `${node.id} has \`playthrough\` "${entry}", which plays ${journeyId} — a journey whose \`related\` does not name this feature. Name the feature from the journey, or show a playthrough of a journey that walks it.`,
            });
        }
    }

    // Reference edges are resolved only after every node exists, so forward
    // references across files are valid.
    for (const node of nodes.values()) {
        for (const [field, edgeType] of Object.entries(REFERENCE_FIELDS)) {
            for (const { ref, label } of fieldReferences(node, field)) {
                const targetPath = ref.split("#")[0];
                // A change points at the devbook, never the reverse: what a
                // change holds is not agreed yet, and it moves to `archive/`
                // the day it lands.
                if (inChangeFolder(targetPath)) {
                    problems.push({
                        severity: "error",
                        path: node.path,
                        message: `${node.id} has \`${field}\` reference "${ref}" into ${CHANGES_ROOT}/ — a devbook chapter never references a change. Point at the devbook chapter the change lands in, once it has landed.`,
                    });
                    continue;
                }
                if (!nodes.has(ref)) {
                    // A structural heading is a legal target — materialize it
                    // (with its containment edge) the first time it is cited.
                    const heading = headingIndex.get(ref);
                    if (heading) {
                        const { parent, ...data } = heading;
                        nodes.set(ref, data);
                        edges.push({
                            id: `contains:${parent}->${ref}`,
                            source: parent,
                            target: ref,
                            type: "contains",
                        });
                    } else {
                        const insideDevbook = folderKindForPath(targetPath) !== null;
                        problems.push({
                            severity: insideDevbook ? "error" : "warning",
                            path: node.path,
                            message: insideDevbook
                                ? `${node.id} has \`${field}\` reference "${ref}" that does not resolve to any chapter, heading, or file.`
                                : `${node.id} has \`${field}\` reference "${ref}" pointing outside the devbook folders; recorded as an external node.`,
                        });
                        if (insideDevbook) continue; // don't invent a node for a typo
                        nodes.set(ref, {
                            id: ref,
                            label: ref,
                            type: "external",
                            folder: null,
                            path: targetPath,
                        });
                    }
                }
                const expectedKind = SWITCH_TARGET_KIND[field];
                const targetKind = nodes.get(ref)?.kind;
                if (expectedKind && targetKind !== expectedKind) {
                    problems.push({
                        severity: "error",
                        path: node.path,
                        message: `${node.id} has \`${field}\` reference "${ref}" that resolves to a ${targetKind ? `\`${targetKind}\` chapter` : "heading or file"}, not a \`${expectedKind}\` chapter — point it at the switch's own chapter in the context's \`context.md\`.`,
                    });
                }
                // tech/ points depends-on at tech/ alone; a relation to another folder is
                // `related`, per the tech rule.
                if (field === "depends-on" && node.folder === "tech" && folderKindForPath(targetPath) !== "tech") {
                    problems.push({
                        severity: "warning",
                        path: node.path,
                        message: `${node.id} has \`depends-on\` reference "${ref}" outside tech/; tech/ uses \`related\` for a chapter in another folder.`,
                    });
                }
                edges.push({
                    id: `${edgeType}:${node.id}->${ref}`,
                    source: node.id,
                    target: ref,
                    type: edgeType,
                    ...(label ? { label } : {}),
                });
            }
        }

        // The behaviour half of a chapter has to name the prose half it
        // belongs to. Only a `##` grouping chapter carries the pairing: the
        // file-level block shares the same `type` word but covers every
        // feature or aggregate in the context, so it has no one chapter to
        // point at, and a `requirement`/`invariant` is paired through the
        // grouping chapter that contains it.
        const pairKinds = node.type === "chapter" ? RELATED_TARGET_KINDS[node.kind] : null;
        if (pairKinds) {
            const paired = asList(node.related)
                .map((ref) => nodes.get(ref))
                .filter((target) => pairKinds.includes(target?.kind));
            if (!paired.length) {
                problems.push({
                    severity: "error",
                    path: node.path,
                    message: `${node.id} is a \`${node.kind}\` chapter whose \`related\` names no ${pairKinds
                        .map((kind) => `\`${kind}\``)
                        .join(" or ")} chapter — the behaviour half of a chapter points at the prose half it belongs to, and nothing else pairs the two.`,
                });
            } else if (node.kind === "invariants") {
                // An invariants subpage belongs to one domain page: the
                // aggregates it holds rules for are chapters of that page, so
                // splitting an aggregate out moves its rules with it.
                const { page } = domainFileName(node.path);
                const pagePath = page && path.posix.join(path.posix.dirname(node.path), page);
                if (pagePath && !paired.some((target) => target.path === pagePath)) {
                    problems.push({
                        severity: "warning",
                        path: node.path,
                        message: `${node.id} is in the invariants subpage of ${pagePath}, but pairs with ${paired
                            .map((target) => target.id)
                            .join(", ")} — an aggregate's invariants sit in the subpage of the page that holds the aggregate. Move the chapter there.`,
                    });
                }
            }
        }
    }

    // A domain event belongs to the aggregate root or domain service that
    // raises it, and `related` is the only place that says which: the Trigger
    // names the raiser in prose, which no tool groups by. Without it the event
    // is in no sync unit. A warning, so a corpus written before the field was
    // asked for keeps passing the check.
    for (const node of nodes.values()) {
        if (node.type !== "chapter" || node.folder !== "domain" || node.kind !== "domain-event") continue;
        const raised = asList(node.related).some((ref) => RAISER_KINDS.includes(nodes.get(ref)?.kind));
        if (raised) continue;
        problems.push({
            severity: "warning",
            path: node.path,
            message: `${node.id} is a \`domain-event\` chapter whose \`related\` names no ${RAISER_KINDS.map((kind) => `\`${kind}\``).join(" or ")} chapter — name the one that raises it, which is what places the event in that unit.`,
        });
    }

    // The C4 model: the workspace's elements and views as nodes, its
    // containment and relationships as edges, and the `embeds`, `c4`, and
    // `c4-touches` edges from the chapters, each checked against the rule.
    const c4 = await c4Graph(repoRoot, docs, nodes);
    for (const node of c4.nodes) nodes.set(node.id, node);
    edges.push(...c4.edges);
    problems.push(...c4.problems);

    problems.push(...(await brokenLinkIssues(repoRoot, links, anchors)));
    problems.push(...unlistedDebtIssues(docs, links));
    problems.push(...(await demoProblems(repoRoot, scanned, demoHolders)));

    // The scenario register rides beside the nodes, like the ledes, so
    // graph.json does not change shape; `scenarios-index.mjs` is its one reader.
    // What the trace table joins beside `tests`, kept off graph.json like the
    // register: each requirement's case titles, the journeys its `Proved by:`
    // cases name, the `e2e` entries derived from them, and the testing level.
    const journeysOf = new Map();
    for (const journey of scenarios.register) {
        for (const part of journey.parts) {
            for (const scenarioCase of part.provedBy) {
                journeysOf.set(scenarioCase.requirement, [...new Set([...(journeysOf.get(scenarioCase.requirement) ?? []), journey.id])]);
            }
        }
    }
    const trace = { testingLevel, cases: casesOf, journeys: journeysOf, derived: scenarios.derivedTests };

    return { nodes: [...nodes.values()], edges, problems, ledes, unitRoots, scenarios: scenarios.register, trace };
}

/**
 * The anchors GitHub renders for a file's headings: the first heading with a
 * slug keeps it bare, and each later one gets `-1`, `-2`, … in order. The
 * graph keeps only the first, since a reference has to be unambiguous; a
 * link written against GitHub's page may name either.
 */
export function fileAnchors(chapters) {
    const seen = new Map();
    const result = new Set();
    for (const { slug } of chapters) {
        const count = seen.get(slug) ?? 0;
        seen.set(slug, count + 1);
        result.add(count ? `${slug}-${count}` : slug);
    }
    return result;
}

/**
 * A prose link that does not resolve: a relative target with no file behind
 * it, or an anchor no heading in an indexed file renders. `related` and
 * `depends-on` are checked above; nothing else reads prose, which is how a
 * link to a deleted chapter outlives it.
 *
 * Warnings only — a chapter may link ahead to one not written yet — except a
 * link into the change folder, which is an error. An absolute
 * URL is never fetched, and a file outside the indexed corpus is checked for
 * existence alone: its anchors are not this tool's to know.
 */
async function brokenLinkIssues(repoRoot, links, anchors) {
    const issues = [];
    for (const { from, line, target } of links) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) continue;
        const { decoded, resolved, anchor } = resolveLink(from, target);
        const at = `${from}:${line}`;
        if (inChangeFolder(resolved)) {
            issues.push({
                severity: "error",
                path: from,
                message: `${at} links to "${target}" in ${CHANGES_ROOT}/ — a devbook chapter never references a change. Link the devbook chapter the change lands in, once it has landed.`,
            });
            continue;
        }
        if (decoded && !(await exists(path.join(repoRoot, resolved)))) {
            issues.push({
                severity: "warning",
                path: from,
                message: `${at} links to "${target}", but ${resolved} does not exist.`,
            });
            continue;
        }
        const rendered = anchors.get(resolved);
        if (!anchor || !rendered || rendered.has(anchor) || rendered.has(anchor.toLowerCase())) continue;
        issues.push({
            severity: "warning",
            path: from,
            message: `${at} links to "${target}", but no heading in ${resolved} renders the anchor "#${anchor}".`,
        });
    }
    return issues;
}

/**
 * A debt record chapter 11 does not link. The chapter's list is kept by hand,
 * and a record missing from it is debt nobody reading the chapter sees.
 *
 * Warnings only, so a repository whose list still sits in a `tdr/` index
 * keeps passing until it moves the list.
 */
function unlistedDebtIssues(docs, links) {
    const listed = new Set(
        links.filter(({ from }) => from === DEBT_CHAPTER).map(({ from, target }) => resolveLink(from, target).resolved)
    );
    return docs
        .filter(({ relPath, fileMeta }) => recordFolder(relPath, fileMeta) === "tdr" && !listed.has(relPath))
        .map(({ relPath }) => ({
            severity: "warning",
            path: relPath,
            message: `${relPath} is not listed in ${DEBT_CHAPTER} — add a row there that links the record, with the debt in one line and its severity. See devbook-arc42.md.`,
        }));
}

/** A relative or repository-rooted link target as a repository path and an anchor. */
function resolveLink(from, target) {
    const hash = target.indexOf("#");
    const decoded = safeDecode(hash === -1 ? target : target.slice(0, hash));
    const resolved = !decoded
        ? from
        : decoded.startsWith("/")
          ? path.posix.normalize(decoded.slice(1))
          : path.posix.join(path.posix.dirname(from), decoded);
    return { decoded, resolved, anchor: hash === -1 ? null : safeDecode(target.slice(hash + 1)) };
}

function safeDecode(text) {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

async function exists(absolutePath) {
    try {
        await stat(absolutePath);
        return true;
    } catch {
        return false;
    }
}

function summarize(nodes, edges) {
    const count = (items, key) =>
        items.reduce((acc, item) => {
            const value = item[key] ?? "none";
            acc[value] = (acc[value] ?? 0) + 1;
            return acc;
        }, {});
    return {
        nodes: nodes.length,
        edges: edges.length,
        nodesByFolder: count(nodes, "folder"),
        nodesByType: count(nodes, "type"),
        nodesByKind: count(nodes, "kind"),
        nodesByRating: count(nodes.filter((node) => node[RATING_FIELD] != null), RATING_FIELD),
        edgesByType: count(edges, "type"),
    };
}

/**
 * Project the full graph down to one scope.
 *
 * A scoped graph keeps every node inside the scope, plus any node outside it
 * that an in-scope node references — those boundary nodes are flagged
 * `outOfScope: true` so a viewer can render them as stubs rather than pretend
 * they are part of the scope. Edges are kept when both ends survive.
 *
 * `scope` is a devbook folder path (".tech") or "." for the whole repository.
 */
export function projectScope(graph, scope) {
    if (scope === REPO_SCOPE) {
        return { nodes: graph.nodes, edges: graph.edges, problems: graph.problems };
    }

    const prefix = `${scope}/`;
    const inScope = (node) => node.path === scope || node.path?.startsWith(prefix);

    const kept = new Map();
    for (const node of graph.nodes) {
        if (inScope(node)) kept.set(node.id, node);
    }

    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    const boundary = new Map();
    for (const edge of graph.edges) {
        const sourceIn = kept.has(edge.source);
        const targetIn = kept.has(edge.target);
        if (!sourceIn && !targetIn) continue;
        // Only outbound references pull a boundary node in; an unrelated
        // document merely pointing *at* this scope must not drag its whole
        // neighbourhood into the scoped graph.
        if (sourceIn && !targetIn) {
            const target = byId.get(edge.target);
            if (target) boundary.set(target.id, { ...target, outOfScope: true });
        }
    }

    const nodes = [...kept.values(), ...boundary.values()];
    const available = new Set(nodes.map((node) => node.id));
    const edges = graph.edges.filter(
        (edge) => available.has(edge.source) && available.has(edge.target) && kept.has(edge.source)
    );

    return {
        nodes,
        edges,
        problems: graph.problems.filter((problem) => !problem.path || inScope({ path: problem.path })),
    };
}

/**
 * Build the serializable index document for one scope, following the
 * `_meta/` layout.
 *
 * Pass a pre-built graph to project several scopes without re-reading disk.
 * `folders` is the set of devbook folders this repository actually adopts,
 * so the repo-wide `sources` never claims a folder that is not there.
 */
export async function buildGraphDocument(
    repoRoot,
    scope = REPO_SCOPE,
    prebuilt = null,
    folders = null
) {
    folders ??= (await discoverLayout(repoRoot)).folders;
    const graph = prebuilt ?? (await buildGraph(repoRoot, folders));
    const { nodes, edges, problems } = projectScope(graph, scope);
    return {
        // Bumped whenever the emitted shape changes, so consumers detect drift.
        schemaVersion: SCHEMA_VERSION,
        generatedBy: generatorPath(repoRoot),
        scope,
        sources: scope === REPO_SCOPE ? [...folders, ...(await hasChanges(repoRoot))] : [scope],
        // Deliberately no timestamp: the index is a deterministic function of
        // the Markdown, so re-running it produces a byte-identical file and CI
        // can diff it to detect a stale commit.
        stats: summarize(nodes, edges),
        problems,
        elements: {
            nodes: nodes.map((data) => ({ data })),
            edges: edges.map((data) => ({ data })),
        },
    };
}

/** Every scope this generator knows about: the repo-wide rollup plus one per folder. */
export const SCOPES = [REPO_SCOPE, ...DEVBOOK_FOLDERS];

/**
 * A scope as a caller may spell it — `tech`, `.tech`, `.devbook/tech`, or `.`
 * — resolved to the one spelling the generator uses, or null when it names no
 * scope. The short forms exist because a folder is called `.tech` in every
 * rule and every conversation, and `--scope .tech` should keep meaning it.
 */
export function resolveScope(value) {
    if (value == null || value === "") return null;
    const normalized = String(value).replace(/\\/g, "/").replace(/\/+$/, "");
    if (SCOPES.includes(normalized)) return normalized;
    const name = normalized.startsWith(".") ? normalized.slice(1) : normalized;
    const full = `${DEVBOOK_ROOT}/${name}`;
    return SCOPES.includes(full) ? full : null;
}

/**
 * The scopes a specific repository actually has, so a repo that adopts only
 * `.domain` and `.arc42` never gets `_meta/` folders for conventions it does
 * not use. Returns an empty array when no devbook folder is present.
 */
export async function discoverScopes(repoRoot) {
    const { folders } = await discoverLayout(repoRoot);
    return folders.length ? [REPO_SCOPE, ...folders] : [];
}

/**
 * Which devbook folders this repository actually has.
 *
 * `folders` holds the real repository paths under `.devbook/`. `stray` lists
 * any of the five spelled as a root-level dot-folder — the layout this
 * convention no longer supports (the chapter-schema decision). A stray folder is reported by the
 * graph build and never indexed, so a repository that has not moved yet learns
 * it from an error rather than from a quiet half-corpus.
 */
export async function discoverLayout(repoRoot) {
    const folders = [];
    const stray = [];
    for (const name of DEVBOOK_FOLDER_NAMES) {
        if (await isDirectory(path.join(repoRoot, DEVBOOK_ROOT, name))) {
            folders.push(`${DEVBOOK_ROOT}/${name}`);
        }
        if (await isDirectory(path.join(repoRoot, `.${name}`))) stray.push(`.${name}`);
    }
    // The change folder is adopted the same way, by existing.
    const changes = (await isDirectory(path.join(repoRoot, CHANGES_ROOT))) ? CHANGES_ROOT : null;
    return { folders, stray, changes };
}

/** The change folder as a rollup source, when the repository has one. */
async function hasChanges(repoRoot) {
    return (await isDirectory(path.join(repoRoot, CHANGES_ROOT))) ? [CHANGES_ROOT] : [];
}

async function isDirectory(absolutePath) {
    try {
        return (await stat(absolutePath)).isDirectory();
    } catch {
        return false; // Folder not adopted by this repository.
    }
}

/**
 * Repo-relative output path for a scope, per the derived-index convention: a
 * folder's beside its chapters, the rollup's under the parent itself.
 */
export function outputPathFor(scope) {
    return scope === REPO_SCOPE ? `${DEVBOOK_ROOT}/_meta/graph.json` : `${scope}/_meta/graph.json`;
}
