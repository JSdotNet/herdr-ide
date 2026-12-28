// Asserts the four sub-rules that say *where* a field may sit, rather than what
// it may say. Each one is invisible to every other check in the pipeline: the
// value parses, the reference resolves, the graph builds — and the block is
// still wrong, because the rule it breaks is about placement.
//
// Run: `node field-scope.test.mjs`
import { validateDocument, slugify } from "./metadata.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};

const fence = (body) => "```meta\n" + body + "```\n";
// A retired `annotation` fence, which the check now reports.
const note = (body) => "```annotation\n" + body + "```\n";
const find = (issues, severity, needle) =>
    issues.find((i) => i.severity === severity && i.message.includes(needle));
const dump = (issues) => JSON.stringify(issues, null, 2);

// --- .domain field scope ------------------------------------------------

// `depends-on`, `feature-flag`, and `setting` are the delivery order and the
// switches of a capability. A `domain.md` chapter has none of them: it
// describes standing structure, and its relationships belong in `model.md` or
// `related`.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/domain.md",
        `# Ordering\n\n${fence("type: domain\n")}\n## Order\n\n` +
            `${fence("type: aggregate\ndepends-on: [.domain/ordering/features.md#refunds]\nfeature-flag: .domain/ordering/context.md#orders\nsetting: .domain/ordering/context.md#orders-visible\n")}\n` +
            `Prose.\n`
    );

    check(
        Boolean(find(issues, "error", '`depends-on` on a chapter of type "aggregate"')),
        "`depends-on` on an aggregate is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`feature-flag` on a chapter of type "aggregate"')),
        "`feature-flag` on an aggregate is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`setting` on a chapter of type "aggregate"')),
        "`setting` on an aggregate is an error",
        dump(issues)
    );
}

// The same three fields on the chapters that own them, which must stay silent —
// a scope check that fires on the legal case is worse than none.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/features.md",
        `# Ordering Features\n\n${fence("type: features\n")}\n## Refunds\n\n` +
            `${fence("type: feature\ndepends-on: [.domain/ordering/features.md#orders]\nfeature-flag: .domain/ordering/context.md#refunds\nsetting: .domain/ordering/context.md#refund-notices\n")}\n` +
            `Prose.\n\n### Partial refund\n\n` +
            `${fence("type: sub-feature\nfeature-flag: [.domain/ordering/context.md#refunds, .domain/ordering/context.md#partial-refunds]\n")}\nProse.\n`
    );

    check(
        !find(issues, "error", "scopes the field to"),
        "the three fields on a feature and a sub-feature are silent",
        dump(issues)
    );
    check(
        !find(issues, "error", "is not a `<path>#<slug>` reference"),
        "a reference-shaped `feature-flag` and `setting` are silent",
        dump(issues)
    );
}

// A bare application key is the shape `feature-flag` had before contract 11.
// It is reported by name, so a repository that skipped the migration is told
// which one to run rather than shown a reference that "does not resolve".
{
    const issues = validateDocument(
        ".devbook/domain/ordering/features.md",
        `# Ordering Features\n\n${fence("type: features\n")}\n## Refunds\n\n` +
            `${fence("type: feature\nfeature-flag: refunds\n")}\n` +
            `Prose.\n`
    );

    check(
        Boolean(find(issues, "error", "run the `011-context-md` migration")),
        "a bare key in `feature-flag` is an error naming the migration",
        dump(issues)
    );
}

// `key`, `default`, and `scope` describe the switch, so they sit on the
// `feature-flag` and `setting` chapters in `context.md` and nowhere else; a
// switch without a `key` has nothing for the code to resolve to; `scope` names
// who changes a setting at runtime, which a release-time flag has no answer
// for; and a flag's `default` is `on` or `off`.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/context.md",
        `# Ordering\n\n${fence("index: root\ntype: context\n")}\nBoundary.\n\n## Refunds\n\n` +
            `${fence("type: feature-flag\nkey: refunds\ndefault: off\n")}\nProse.\n\n## Refund notices\n\n` +
            `${fence("type: setting\nkey: notifications.refund\nscope: user\ndefault: on\n")}\nProse.\n\n## Express refunds\n\n` +
            `${fence("type: feature-flag\nscope: user\ndefault: enabled\n")}\nProse.\n\n## Refund limit\n\n` +
            `${fence("type: setting\nkey: refunds.limit\nscope: everyone\n")}\nProse.\n\n## Cashier\n\n` +
            `${fence("type: user\nrole: Cashier\nkey: cashier\n")}\nProse.\n`
    );

    check(
        !find(issues, "error", "## Refunds (") && !find(issues, "error", "## Refund notices ("),
        "a well-formed flag and setting are silent",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", "`feature-flag` chapter without a single `key`")),
        "a flag without `key` is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`scope` on a chapter of type "feature-flag"')),
        "`scope` on a flag is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`default` "enabled" on a feature flag')),
        "a flag `default` outside on/off is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`scope` "everyone"')),
        "a setting `scope` outside user/tenant/system is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`key` on a chapter of type "user"')),
        "`key` on an actor is an error",
        dump(issues)
    );
    check(
        !find(issues, "error", '`role` on a chapter of type "user"'),
        "an actor chapter is legal in `context.md`",
        dump(issues)
    );
}

// `rule` names the code rule that enforces one invariant, so it belongs to
// `type: invariant` alone: on a requirement it is an error, and outside
// `domain/` no folder knows the field, so it is reported as unrecognized.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/requirements.md",
        `# Requirements\n\n${fence("type: requirements\n")}\n## Refunds\n\n` +
            `${fence("type: requirements\nrelated: [.devbook/domain/ordering/features.md#refunds]\n")}\n` +
            `### Requirement: A refund is confirmed\n\n${fence("type: requirement\nrule: ordering.refund.confirmed\n")}\nProse.\n`
    );

    check(
        Boolean(find(issues, "error", '`rule` on a chapter of type "requirement"')),
        "`rule` on a requirement is an error",
        dump(issues)
    );
}
{
    const issues = validateDocument(
        ".devbook/architecture/08-crosscutting-concepts.md",
        `# Crosscutting Concepts\n\n${fence("date: 2026-12-04\n")}\n## Rules\n\n` +
            `${fence("rule: work.task.status-lifecycle\n")}\nProse.\n`
    );

    check(
        Boolean(find(issues, "warning", "unrecognized field `rule` for the architecture folder")),
        "`rule` outside `domain/` is reported",
        dump(issues)
    );
}

// `role` is the authorization role an actor holds — the fourth beat of a
// `user` chapter made addressable — so it belongs to the three actor kinds in
// `actors.md` and to nothing else: a role on a feature would restate an
// authorization rule where the domain rule says it must never be written.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/actors.md",
        `# Ordering\n\n${fence("type: actors\n")}\n## Consultant\n\n` +
            `${fence("type: user\nrole: [Consultant, TeamLead]\n")}\nProse.\n\n## Bank\n\n` +
            `${fence("type: organisation\n")}\nProse.\n\n## Month Close\n\n` +
            `${fence("type: technical\nrole: System\n")}\nProse.\n`
    );

    check(
        !find(issues, "error", "scopes the field to"),
        "`role` on a user and a technical actor is silent",
        dump(issues)
    );
}
{
    const issues = validateDocument(
        ".devbook/domain/ordering/features.md",
        `# Ordering Features\n\n${fence("type: features\nrole: Consultant\n")}\n## Refunds\n\n` +
            `${fence("type: feature\nrole: Consultant\n")}\nProse.\n`
    );

    check(
        Boolean(find(issues, "error", "`role` on the file-level block")),
        "`role` on the file-level block is an error",
        dump(issues)
    );
    check(
        Boolean(find(issues, "error", '`role` on a chapter of type "feature"')),
        "`role` on a feature is an error",
        dump(issues)
    );
}

// A term that is already an aggregate, service, event, or field carries its
// aliases on that chapter rather than earning a duplicate `term` chapter, so
// `aliases` is legal on any chapter — only the file-level block is out.
{
    const issues = validateDocument(
        ".devbook/domain/ordering/domain.md",
        `# Ordering\n\n${fence("type: domain\naliases: [Orders]\n")}\n## Order\n\n` +
            `${fence("type: aggregate\naliases: [OrderRoot, order_id]\n")}\nProse.\n`
    );

    check(
        Boolean(find(issues, "error", "`aliases` on the file-level block")),
        "`aliases` on the file-level block is an error",
        dump(issues)
    );
    check(
        !find(issues, "error", "chapter of type"),
        "`aliases` on an aggregate chapter is silent",
        dump(issues)
    );
}

// How a context ships left the chapter in contract 39: it is the C4 element
// `context.md` names in `c4`. A `deployment` left behind, on `context.md` or
// anywhere else, is an error naming the migration that moves it.
for (const [where, rel, md] of [
    ["`context.md`'s file-level block", ".devbook/domain/ordering/context.md", `# Ordering\n\n${fence("type: context\nindex: root\ndeployment: service\n")}\nProse.\n`],
    ["an aggregate", ".devbook/domain/ordering/domain.md", `# Domain\n\n${fence("type: domain\n")}\n## Order\n\n${fence("type: aggregate\ndeployment: module\n")}\nProse.\n`],
]) {
    const issues = validateDocument(rel, md);
    check(
        Boolean(find(issues, "error", "039-context-map-joins-c4")) && !find(issues, "error", "file-level block, where"),
        `\`deployment\` on ${where} is an error naming the migration, and only that`,
        dump(issues)
    );
}
{
    const issues = validateDocument(
        ".devbook/domain/ordering/context.md",
        `# Ordering\n\n${fence("type: context\nindex: root\nc4: [shop.ordering]\n")}\nProse.\n`
    );
    check(!issues.some((i) => i.severity === "error"), "`c4` on `context.md`'s file-level block is silent", dump(issues));
}

// --- .ai `stage` is a chapter's, never a file's ---------------------------

// A file groups chapters and places none of them on the loop: the chapter says
// its own stages, and a file-level `stage` would place them by implication.
// The vocabulary and the placement rules themselves are ai-loop.test.mjs's.
{
    const issues = validateDocument(
        ".devbook/ai/03-build.md",
        `# Build\n\n${fence("rating: adopted\ntype: stage\nstage: verify\n")}\n## TDD with an agent\n\n` +
            `${fence("rating: trial\ntype: practice\nstage: verify\n")}\nProse.\n\n- **Moves up when** — a second person works this way.\n`
    );

    check(
        Boolean(find(issues, "error", "`stage` on the file-level block")),
        "`stage` on a file-level block is an error",
        dump(issues)
    );
    check(
        !find(issues, "error", "## TDD with an agent") && !find(issues, "warning", "## TDD with an agent"),
        "`stage` on the chapter, where it belongs, is silent",
        dump(issues)
    );
}

// --- the annotation fence is retired --------------------------------

// A review note is a comment thread in the host since contract 38, so a fence
// left in a chapter is reported, open or resolved, naming the migration.
{
    const question = "kind: question\nauthor: jobsc\ndate: 2026-09-02\nbody: Does this still hold?\n";
    const body = (inner) =>
        `# Ordering\n\n${fence("type: domain\n")}\n## Order\n\n${fence("type: aggregate\n")}\n${inner}\nProse.\n`;

    const active = validateDocument(".devbook/domain/ordering/domain.md", body(note(question)));
    check(
        active.length === 1 &&
            find(active, "error", "038-workflow-state-leaves-the-chapter") &&
            find(active, "error", "`annotation` fence at line 13"),
        "an annotation fence is an error naming the migration that deletes it",
        dump(active)
    );

    const quoted = validateDocument(".devbook/domain/ordering/domain.md", body("````text\n" + note(question) + "````\n"));
    check(quoted.length === 0, "an annotation fence quoted inside another fence is that fence's content", dump(quoted));
}

// --- journey field scope ---------------------------------------------

// A journey is the one block that carries the six setup fields, and the one
// block that may not carry `tests`: the journey is the test.
{
    const page = (meta) =>
        `# Scenarios\n\n${fence("type: scenarios\n")}\nLead.\n\n## Set up\n\n${fence("type: scenario\n" + meta)}\nLead.\n\n### Done\n\n- **Then** it is done\n`;
    const legal = validateDocument(
        ".devbook/domain/work/scenarios.md",
        page("aliases: [Backlog setup]\nstart: /backlog\nactor: actors.md#po\ndata: [empty]\nprofile: default\nflags: [context.md#a]\nsettings: [context.md#b=1]\n")
    );
    check(legal.length === 0, "aliases and the setup fields are legal on a journey", dump(legal));

    const tests = validateDocument(".devbook/domain/work/scenarios.md", page("tests: [e2e:playwright:x.spec.ts]\n"));
    check(Boolean(find(tests, "error", "`tests` on a journey")), "`tests` on a journey is an error", dump(tests));

    const fileLevel = validateDocument(".devbook/domain/work/scenarios.md", page("").replace("type: scenarios\n", "type: scenarios\naliases: [x]\n"));
    check(Boolean(find(fileLevel, "error", "`aliases` on the file-level block")), "a chapter-only field stays refused on the scenarios file's own block", dump(fileLevel));

    for (const field of ["start: /x", "actor: actors.md#po", "data: [empty]", "profile: default", "flags: [context.md#a]", "settings: [context.md#b=1]"]) {
        const key = field.split(":")[0];
        const elsewhere = validateDocument(
            ".devbook/domain/work/features.md",
            `# Features\n\n${fence("type: features\n")}\n## Board\n\n${fence("type: feature\n" + field + "\n")}\nProse.\n`
        );
        check(Boolean(find(elsewhere, "error", "`" + key + "`, a setup field")), `\`${key}\` off a journey is an error`, dump(elsewhere));
    }
}

// --- slugs outside ASCII ------------------------------------------------

// `\w` is ASCII-only, so the old class dropped the accented letter and the
// address a `related` field carried stopped resolving to the heading GitHub
// actually renders.
check(
    slugify("Café Ordering") === "café-ordering",
    "a non-ASCII letter survives the slug",
    slugify("Café Ordering")
);
check(
    slugify("Organizational & Process Constraints") === "organizational--process-constraints",
    "punctuation still strips without collapsing the run it leaves behind",
    slugify("Organizational & Process Constraints")
);

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
