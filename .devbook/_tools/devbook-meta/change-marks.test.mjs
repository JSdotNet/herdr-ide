// change-marks.test.mjs — `--base <ref>` beside `--results`: each trace row's
// `change` against the merge base, the removed rule chapters, the Change column
// and order in `trace.md`, and a run without `--base` left exactly as before.
//
// Run: node plugins/devbook/tools/devbook-meta/change-marks.test.mjs
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildGraph } from "./graph.mjs";
import { buildTrace, traceDocument, traceMarkdown } from "./trace.mjs";
import { markChanges, ownText } from "./change-marks.mjs";
import { readTests, testTarget } from "./test-spans.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (value) => JSON.stringify(value, null, 2);
const BUILD = path.join(path.dirname(fileURLToPath(import.meta.url)), "build.mjs");

const REQUIREMENTS = ".devbook/domain/ordering/requirements.md";
const INVARIANTS = ".devbook/domain/ordering/domain.invariants.md";
const anchor = (title) => title.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/ /g, "-");
const req = (title) => `${REQUIREMENTS}#requirement-${anchor(title)}`;
const inv = (title) => `${INVARIANTS}#invariant-${anchor(title)}`;

const requirement = (title, tests, scenario, then = "it is done") =>
    `### Requirement: ${title}\n\n${fence(`type: requirement\ntests: ${tests}\n`)}\n` +
    `The system SHALL do it.\n\n#### Scenario: ${scenario}\n\n- **When** it happens\n- **Then** ${then}\n\n`;
const requirements = (...bodies) => `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n${bodies.join("")}`;
const invariants = (tests) =>
    `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
    `### Invariant: An order cannot be confirmed twice\n\n${fence(`type: invariant\ntests: ${tests}\n`)}\n` +
    "An order is confirmed once (`order-already-confirmed`).\n\nEnforced at: Confirm()\n";

const ACK = "A confirmed order is acknowledged";
const REFUND = "A cancelled order is refunded";
const SHIP = "A paid order ships";
const DROP = "A stale cart is dropped";
const NEW = "A gift order hides the price";
const ONCE = "An order cannot be confirmed twice";
const KEEP = "A quote expires";
const keep = () => requirement(KEEP, "seam:dotnet:Ordering.Tests.QuoteTests.expire_a_quote", "Wait a week");

const BASE = {
    [REQUIREMENTS]: requirements(
        keep(),
        requirement(ACK, "seam:dotnet:Ordering.Tests.AckTests.confirm_an_order", "Confirm an order"),
        requirement(REFUND, "seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel", "Cancel a paid order"),
        requirement(SHIP, "seam:dotnet:Ordering.Tests.ShipTests.ship_when_paid", "Pay an order"),
        requirement(DROP, "seam:dotnet:Ordering.Tests.CartTests.drop_stale_cart", "Leave a cart")
    ),
    [INVARIANTS]: invariants("unit:dotnet:Ordering.Domain.Tests.ConfirmTests"),
    "tests/Ordering.Tests/RefundTests.cs": "class RefundTests { void refund_on_cancel() {} }\n",
    "tests/Ordering.Domain.Tests/ConfirmTests.cs": "class ConfirmTests { void confirm_once() {} }\n",
};

const manifest = { version: 1, branch: "feature/x", commit: "3f9c2e1", ranAt: "2026-12-21T10:00:00Z", depth: "full", items: [] };

const git = (root, ...args) => {
    const run = spawnSync("git", ["-c", "core.autocrlf=false", "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd: root, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
    return run.stdout;
};
const put = async (root, files) => {
    for (const [rel, body] of Object.entries(files)) {
        await mkdir(path.join(root, path.dirname(rel)), { recursive: true });
        await writeFile(path.join(root, rel), body, "utf8");
    }
};
const build = (root, ...args) => spawnSync(process.execPath, [BUILD, "--check", "--root", root, ...args], { encoding: "utf8" });

const root = await mkdtemp(path.join(tmpdir(), "devbook-marks-"));
try {
    git(root, "init", "-q", "-b", "main");
    await put(root, { ...BASE, "manifest.json": JSON.stringify(manifest), ".gitignore": "manifest.json\ntrace.*\n" });
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "base");
    git(root, "switch", "-q", "-c", "feature/x");

    // Committed on the branch: SHIP's scenario changes its Then.
    await put(root, {
        [REQUIREMENTS]: requirements(
            keep(),
        keep(),
            requirement(ACK, "seam:dotnet:Ordering.Tests.AckTests.confirm_an_order", "Confirm an order"),
            requirement(REFUND, "seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel", "Cancel a paid order"),
            requirement(SHIP, "seam:dotnet:Ordering.Tests.ShipTests.ship_when_paid", "Pay an order", "it ships the same day"),
            requirement(DROP, "seam:dotnet:Ordering.Tests.CartTests.drop_stale_cart", "Leave a cart")
        ),
    });
    git(root, "commit", "-q", "-am", "ship sooner");

    // Uncommitted: DROP is removed, NEW is added, ACK's link moves to another
    // test with the text unchanged, RefundTests.cs is edited, and an untracked
    // file holds the invariant's test class.
    await put(root, {
        [REQUIREMENTS]: requirements(
            keep(),
        keep(),
            requirement(ACK, "seam:dotnet:Ordering.Tests.AckTests.acknowledge_an_order", "Confirm an order"),
            requirement(REFUND, "seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel", "Cancel a paid order"),
            requirement(SHIP, "seam:dotnet:Ordering.Tests.ShipTests.ship_when_paid", "Pay an order", "it ships the same day"),
            requirement(NEW, "seam:dotnet:Ordering.Tests.GiftTests.hide_the_price", "Send a gift")
        ),
        "tests/Ordering.Tests/RefundTests.cs": "class RefundTests { void refund_on_cancel() { /* faster */ } }\n",
        "tests/Ordering.Domain.Tests/ConfirmTestsExtra.cs": "partial class ConfirmTests { void confirm_twice_throws() {} }\n",
    });

    // ── Without --base ─────────────────────────────────────────────────────
    const plain = build(root, "--results", "manifest.json");
    const plainJson = JSON.parse(await readFile(path.join(root, "trace.json"), "utf8"));
    const plainMd = await readFile(path.join(root, "trace.md"), "utf8");
    const expected = buildTrace(await buildGraph(root), manifest);
    check(plain.status !== 2, "--results alone still runs", plain.stdout + plain.stderr);
    check(dump(plainJson) === dump(traceDocument(expected, manifest)) && !("base" in plainJson) && !("removed" in plainJson) && plainJson.rows.every((r) => !("change" in r)), "without --base trace.json carries no base, removed, or change", dump(plainJson));
    check(plainMd === traceMarkdown(expected, manifest) && plainMd.includes("| Chapter | Kind | Expected | Linked | Result | Proof | Flag |"), "without --base trace.md keeps its seven columns", plainMd);
    check(plainJson.version === 1, "the trace version stays 1");

    // ── With --base ────────────────────────────────────────────────────────
    const run = build(root, "--results", "manifest.json", "--base", "main");
    const json = JSON.parse(await readFile(path.join(root, "trace.json"), "utf8"));
    const md = await readFile(path.join(root, "trace.md"), "utf8");
    const change = (id) => json.rows.find((r) => r.chapter === id)?.change;
    check(run.stdout.includes("wrote   trace.md, trace.json"), "--base writes the trace", run.stdout + run.stderr);
    check(json.version === 1 && json.base?.ref === "main" && /^[0-9a-f]{40}$/.test(json.base?.commit ?? ""), "trace.json names the base ref and its merge-base commit", dump(json.base));
    check(change(req(NEW)) === "added", "a requirement the base lacks is added", dump(json.rows));
    check(change(req(SHIP)) === "changed", "a requirement whose scenario changed, committed on the branch, is changed", dump(json.rows));
    check(change(req(ACK)) === "test", "a requirement whose tests link alone changed is test", dump(json.rows));
    check(change(req(REFUND)) === "test", "a requirement whose named test sits in a changed file is test", dump(json.rows));
    check(change(inv(ONCE)) === "test", "an invariant whose test class an untracked file holds is test", dump(json.rows));
    check(change(req(KEEP)) === null && json.rows.every((r) => "change" in r), "every row carries a change, null when untouched", dump(json.rows));
    check(dump(json.removed) === dump([{ chapter: req(DROP), kind: "requirement" }]), "the removed requirement is listed apart, with no row", dump(json.removed));
    check(!json.rows.some((r) => r.chapter === req(DROP)), "a removed requirement has no row");
    check(md.includes("| Chapter | Change | Kind | Expected | Linked | Result | Proof | Flag |"), "trace.md has a Change column", md);
    const tableRows = md.split("\n").filter((line) => line.startsWith("| `"));
    const firstUnmarked = tableRows.findIndex((line) => line.split("|")[2].trim() === "—");
    check(firstUnmarked > 0 && tableRows.slice(firstUnmarked).every((line) => line.split("|")[2].trim() === "—"), "the marked rows come first in trace.md", md);
    check(md.includes(`- \`${req(DROP)}\` (requirement)`), "trace.md names the removed requirement", md);

    // ── Unmarked: a commit that touches nothing ────────────────────────────
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "all");
    const head = build(root, "--results", "manifest.json", "--base", "HEAD");
    const same = JSON.parse(await readFile(path.join(root, "trace.json"), "utf8"));
    check(head.stdout.includes("wrote") && same.rows.every((r) => r.change === null) && same.removed.length === 0, "against HEAD with a clean tree nothing is marked or removed", dump(same));

    // ── Refusals ───────────────────────────────────────────────────────────
    const alone = build(root, "--base", "main");
    check(alone.status === 2 && alone.stderr.includes("valid only beside --results"), "--base without --results is refused", alone.stdout + alone.stderr);
    const bare = build(root, "--results", "manifest.json", "--base");
    check(bare.status === 2 && bare.stderr.includes("needs a git ref"), "--base without a ref is refused", bare.stdout + bare.stderr);
    const bad = build(root, "--results", "manifest.json", "--base", "no-such-ref");
    check(bad.status === 1 && bad.stdout.includes("--base no-such-ref names no merge base"), "an unknown ref fails the check", bad.stdout + bad.stderr);
} finally {
    await rm(root, { recursive: true, force: true });
}

// ── The pieces ─────────────────────────────────────────────────────────────

{
    const doc = requirements(requirement(ACK, "seam:dotnet:A.b_c", "Confirm"));
    const line = doc.split("\n").findIndex((l) => l.startsWith("### Requirement")) + 1;
    const moved = doc.replace("tests: seam:dotnet:A.b_c", "tests: seam:dotnet:A.d_e");
    check(ownText(doc, line) === ownText(moved, line), "the meta block is outside a chapter's text");
    check(ownText(doc, line) !== ownText(doc.replace("Confirm", "Reconfirm"), line), "a scenario case is part of its requirement's text");
    const parent = doc.split("\n").findIndex((l) => l.startsWith("## Checkout")) + 1;
    check(ownText(doc, parent) === ownText(doc.replace("The system SHALL do it.", "The system SHALL do more."), parent), "a nested chapter with its own block is outside its parent's text");
}
{
    const target = (entry) => dump(testTarget(entry));
    check(target("seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel") === dump({ runner: "dotnet", file: null, names: ["Ordering", "Tests", "RefundTests", "refund_on_cancel"], title: null }), "a dotnet selector names its segments and no file");
    check(target("seam:dotnet:Work.Tests.DayTests.Add") === dump({ runner: "dotnet", file: null, names: ["Work", "Tests", "DayTests", "Add"], title: null }), "a short dotnet method name is no file extension");
    check(target("e2e:playwright:tests/order.spec.ts#Confirm an order") === dump({ runner: "playwright", file: "tests/order.spec.ts", names: [], title: "Confirm an order" }), "a spec selector names its file and its title");
    check(target("seam:pytest:tests/test_day.py::TestDay::test_today[utc]") === dump({ runner: "pytest", file: "tests/test_day.py", names: ["TestDay", "test_today"], title: null }), "a pytest node id names its file, class, and function");
    check(testTarget("not a link") === null, "a malformed entry names nothing");
}

// ── C# strings a test may hold ─────────────────────────────────────────────
//
// Each statement stands alone in test A, with test B after it. Both keep their
// own lines, whatever quotes and brackets the statement holds.

const STATEMENTS = [
    ["a nested string", 'var s = $"{x.Replace("(", "")}";'],
    ["a nested string that holds a brace", 'var s = $"{x.Replace("}", "{")}";'],
    ["an interpolated string in a hole of another", 'var s = $"{$"{x.Replace("(", "")}("}(";'],
    ["escaped braces around a hole", 'var s = $"{{{x.Replace("(", "")}}} {{ (";'],
    ["an escaped quote in the text", 'var s = $"\\"( {x} \\"(";'],
    ["a char literal of a quote in a hole", "var s = $\"{x.Split('\"')}(\";"],
    ["a comment in a hole", 'var s = $"{x /* " ( */}(";'],
    ["a hole over two lines", 'var s = $"{x\n            .Replace("(", "")}(";'],
    ["an indexer and a lambda body in a hole", 'var s = $"{d["{"].Select(y => { return "("; })}(";'],
    ["a quote in the format of a hole", "var s = $\"{x:h'(}(\";"],
    ["a conditional in parentheses in a hole", 'var s = $"{(x ? "(" : "[")}(";'],
    ["a verbatim string with a nested string", 'var s = $@"{x.Replace("(", "")}\\";'],
    ["a verbatim string opened the other way round", 'var s = @$"{d["{"]}\\";'],
    ["a verbatim string with doubled quotes over two lines", 'var s = $@"""(\n""{x}"" (";'],
    ["a raw string with a nested raw string", 'var s = $"""{x.Replace("(", """(""")} " ( """;'],
    ["a raw string with two dollars", 'var s = $$"""{ ( {{x.Replace("(", "}}")}} }""";'],
    ["a raw string with a hole against a text brace", 'var s = $$"""{{{x.Replace("(", "")}}} (""";'],
    ["a raw string of four quotes over lines", 'var s = $""""\n            """ ( {x.Replace("(", "")}\n            """";'],
    ["a for loop in a hole over two lines", 'var s = $"{xs.Select(y => {\n            for (var i = 0; i < 2; i++) { } return y; })}(";'],
    ["a for loop in a hole of a verbatim string", 'var s = $@"{xs.Select(y => { for (var i = 0; i < 2; i++) { } return y; })}\n ( ";'],
    ["a for loop in a hole of a raw string over lines", 'var s = $"""\n            {xs.Select(y => { for (var i = 0; i < 2; i++) { } return y; })} (\n            """;'],
    ["a hole that never closes", 'var s = $"{x.Replace("(";'],
    ["a hole that closes the wrong bracket", 'var s = $"{x.Replace("(", ""]}";'],
    ["an interpolated string that never closes", 'var s = $"{x} (;'],
    ["a verbatim string with a hole that never closes", 'var s = $@"{x.Replace("(";'],
    ["a verbatim string whose hole runs into the next statement", 'var s = $@"{x;'],
    ["a raw string with a hole that never closes", 'var s = $"""{x.Replace("(";'],
    ["a raw string that never closes", 'var s = $"""{x} (;'],
    ["a plain string", 'var s = "{ \\"(";'],
    ["a plain verbatim string", 'var s = @"\\"; var t = @"""(";'],
    ["a plain raw string", 'var s = """{ " ( """;'],
];
for (const [name, statement] of STATEMENTS) {
    const file = (eol) => ("namespace Ns;\nclass T\n{\n    void A()\n    {\n        " + statement + "\n    }\n\n    void B()\n    {\n        Go(\"(\", $\"{x}\", $@\"{x}\", $\"\"\"{x}\"\"\");\n    }\n}\n").replace(/\n/g, eol);
    const end = 7 + statement.split("\n").length - 1;
    const want = JSON.stringify([[[4, end]], [[end + 2, end + 5]]]);
    for (const [ending, eol] of [["LF", "\n"], ["CRLF", "\r\n"]]) {
        const spansOf = readTests("T.cs", file(eol));
        const got = JSON.stringify(["A", "B"].map((test) => spansOf(testTarget("unit:dotnet:Ns.T." + test))));
        check(got === want, name + " keeps each test its own lines, " + ending, "want " + want + ", got " + got);
    }
}

// ── Which test a change touched ────────────────────────────────────────────
//
// One repository, one requirement per case, every file changed at once: a case
// is marked by its own files alone, whatever words the others hold.

const cs = (namespace, name, ...members) => `namespace ${namespace};\n\npublic class ${name}\n{\n${members.join("\n")}}\n`;
const fact = (name, body = "Assert.True(true);") => `    [Fact]\n    public void ${name}()\n    {\n        ${body}\n    }\n`;
/** A class with a base list, and the usings of its file. */
const heir = (namespace, declared, members = [], usings = "") => `${usings}namespace ${namespace};\n\npublic class ${declared}\n{\n${members.join("\n")}}\n`;
const EDIT = "Assert.True(false);";
const CASES = [
    {
        name: "a word in a file of another language marks nothing",
        test: "seam:dotnet:Work.Tests.DayTests.Today",
        base: { "tests/DayTests.cs": cs("Work.Tests", "DayTests", fact("Today")), "herdr/plan.mjs": "export const label = 1;\n" },
        work: { "herdr/plan.mjs": "// class DayTests { void Today() {} }\nexport const label = \"Today\";\n" },
        want: null,
    },
    {
        name: "the method name in a file that is no test marks nothing",
        test: "seam:dotnet:Work.Tests.ClockTests.Moment",
        base: { "src/Clock.cs": cs("Work", "Clock", fact("Moment")) },
        work: { "src/Clock.cs": cs("Work", "Clock", fact("Moment", "Assert.True(false);")) },
        want: null,
    },
    {
        name: "a sibling test changed in the same class marks nothing",
        test: "seam:dotnet:Work.Tests.WeekTests.Current",
        base: { "tests/WeekTests.cs": cs("Work.Tests", "WeekTests", fact("Current"), fact("Next")) },
        work: { "tests/WeekTests.cs": cs("Work.Tests", "WeekTests", fact("Current"), fact("Next", "Current();")) },
        want: null,
    },
    {
        name: "a test added beside it marks nothing",
        test: "seam:dotnet:Work.Tests.MonthTests.Current",
        base: { "tests/MonthTests.cs": cs("Work.Tests", "MonthTests", fact("Current")) },
        work: { "tests/MonthTests.cs": cs("Work.Tests", "MonthTests", fact("Current"), fact("Added")) },
        want: null,
    },
    {
        name: "a test added directly above it without a blank line marks nothing",
        test: "seam:dotnet:Work.Tests.TightTests.Current",
        base: { "tests/TightTests.cs": cs("Work.Tests", "TightTests", fact("First") + fact("Current")) },
        work: { "tests/TightTests.cs": cs("Work.Tests", "TightTests", fact("First") + fact("Added", "Go();") + fact("Current")) },
        want: null,
    },
    {
        name: "an expression test added directly above it marks nothing",
        test: "seam:dotnet:Work.Tests.BriefTests.Current",
        base: { "tests/BriefTests.cs": cs("Work.Tests", "BriefTests", "    [Fact]\n    public void First() => Zero();\n    [Fact]\n    public void Current() => One();\n") },
        work: { "tests/BriefTests.cs": cs("Work.Tests", "BriefTests", "    [Fact]\n    public void First() => Zero();\n    [Fact]\n    public void Added() => Two();\n    [Fact]\n    public void Current() => One();\n") },
        want: null,
    },
    {
        name: "a test removed directly above it marks nothing",
        test: "seam:dotnet:Work.Tests.LeanTests.Current",
        base: { "tests/LeanTests.cs": cs("Work.Tests", "LeanTests", fact("First") + fact("Gone", "Go();") + fact("Current")) },
        work: { "tests/LeanTests.cs": cs("Work.Tests", "LeanTests", fact("First") + fact("Current")) },
        want: null,
    },
    {
        name: "a line repeated inside it marks its test",
        test: "seam:dotnet:Work.Tests.RepeatTests.Current",
        base: { "tests/RepeatTests.cs": cs("Work.Tests", "RepeatTests", fact("First") + fact("Current", "Go();")) },
        work: { "tests/RepeatTests.cs": cs("Work.Tests", "RepeatTests", fact("First") + fact("Current", "Go();\n        Go();")) },
        want: "test",
    },
    {
        name: "an attribute added to it below a test that carries the same one marks its test",
        test: "seam:dotnet:Work.Tests.SlowTests.Current",
        base: { "tests/SlowTests.cs": cs("Work.Tests", "SlowTests", "    [Slow]\n" + fact("First") + fact("Current")) },
        work: { "tests/SlowTests.cs": cs("Work.Tests", "SlowTests", "    [Slow]\n" + fact("First") + "    [Slow]\n" + fact("Current")) },
        want: "test",
    },
    {
        name: "a test added directly above it and an edit inside it mark its test",
        test: "seam:dotnet:Work.Tests.BothTests.Current",
        base: { "tests/BothTests.cs": cs("Work.Tests", "BothTests", fact("First") + fact("Current")) },
        work: { "tests/BothTests.cs": cs("Work.Tests", "BothTests", fact("First") + fact("Added", "Go();") + fact("Current", EDIT)) },
        want: "test",
    },
    {
        name: "the same class and method in another namespace marks nothing",
        test: "seam:dotnet:Work.Tests.YearTests.Current",
        base: { "tests/Billing/YearTests.cs": cs("Billing.Tests", "YearTests", fact("Current")) },
        work: { "tests/Billing/YearTests.cs": cs("Billing.Tests", "YearTests", fact("Current", "Assert.True(false);")) },
        want: null,
    },
    {
        name: "a body edit marks its test though no changed line holds the name",
        test: "seam:dotnet:Work.Tests.HourTests.Actual",
        base: { "tests/HourTests.cs": cs("Work.Tests", "HourTests", fact("Actual"), fact("Other")) },
        work: { "tests/HourTests.cs": cs("Work.Tests", "HourTests", fact("Actual", "Assert.Equal(1, 1);"), fact("Other")) },
        want: "test",
    },
    {
        name: "the doc comment of the next member is outside a test written as one expression",
        test: "seam:dotnet:Work.Tests.LambdaTests.Runs",
        base: { "tests/LambdaTests.cs": cs("Work.Tests", "LambdaTests", "    [Fact]\n    public void Runs() => With(() =>\n        {\n            Go();\n        });\n\n    /// <summary>One.</summary>", fact("Other")) },
        work: { "tests/LambdaTests.cs": cs("Work.Tests", "LambdaTests", "    [Fact]\n    public void Runs() => With(() =>\n        {\n            Go();\n        });\n\n    /// <summary>Two.</summary>", fact("Other")) },
        want: null,
    },
    {
        name: "a changed attribute marks its test",
        test: "seam:dotnet:Work.Tests.MinuteTests.Add",
        base: { "tests/MinuteTests.cs": cs("Work.Tests", "MinuteTests", fact("Add")) },
        work: { "tests/MinuteTests.cs": cs("Work.Tests", "MinuteTests", fact("Add").replace("[Fact]", "[Fact(Skip = \"later\")]")) },
        want: "test",
    },
    {
        name: "a deleted test marks the row that still links it",
        test: "seam:dotnet:Work.Tests.SecondTests.Gone",
        base: { "tests/SecondTests.cs": cs("Work.Tests", "SecondTests", fact("Gone"), fact("Kept")) },
        work: { "tests/SecondTests.cs": cs("Work.Tests", "SecondTests", fact("Kept")) },
        want: "test",
    },
    {
        name: "any change inside a class marks a class selector",
        test: "seam:dotnet:Work.Tests.EraTests",
        base: { "tests/EraTests.cs": cs("Work.Tests", "EraTests", fact("One")) },
        work: { "tests/EraTests.cs": cs("Work.Tests", "EraTests", fact("One", "Assert.Equal(2, 2);")) },
        want: "test",
    },
    {
        name: "another title changed in the named spec marks nothing",
        test: "e2e:playwright:tests/day.spec.ts#Open the day",
        base: { "tests/day.spec.ts": 'test("Open the day", async () => {\n  await open();\n});\n\ntest("Close the day", async () => {\n  await close();\n});\n' },
        work: { "tests/day.spec.ts": 'test("Open the day", async () => {\n  await open();\n});\n\ntest("Close the day", async () => {\n  await close(1);\n});\n' },
        want: null,
    },
    {
        name: "a body edit under the named title marks its row",
        test: "e2e:vitest:tests/week.spec.ts#Open the week",
        base: { "tests/week.spec.ts": 'test(\n  "Open the week",\n  async () => {\n    await open();\n  }\n);\n' },
        work: { "tests/week.spec.ts": 'test(\n  "Open the week",\n  async () => {\n    await open(1);\n  }\n);\n' },
        want: "test",
    },
    {
        name: "any change in a spec named without a title marks its row",
        test: "e2e:playwright:tests/month.spec.ts",
        base: { "tests/month.spec.ts": "one();\n" },
        work: { "tests/month.spec.ts": "two();\n" },
        want: "test",
    },
    {
        name: "a body edit marks a pytest function",
        test: "seam:pytest:tests/test_day.py::TestDay::test_today",
        base: { "tests/test_day.py": "class TestDay:\n    def test_today(self):\n        assert one()\n\n    def test_later(self):\n        assert one()\n" },
        work: { "tests/test_day.py": "class TestDay:\n    def test_today(self):\n        assert two()\n\n    def test_later(self):\n        assert one()\n" },
        want: "test",
    },
    {
        name: "a sibling pytest function marks nothing",
        test: "seam:pytest:tests/test_week.py::TestWeek::test_today",
        base: { "tests/test_week.py": "class TestWeek:\n    def test_today(self):\n        assert one()\n\n    def test_later(self):\n        assert one()\n" },
        work: { "tests/test_week.py": "class TestWeek:\n    def test_today(self):\n        assert one()\n\n    def test_later(self):\n        assert two()\n" },
        want: null,
    },
    {
        name: "a row of a wrapped pytest decorator marks its test",
        test: "seam:pytest:tests/test_rows.py::test_rows",
        base: { "tests/test_rows.py": "import pytest\n\n@pytest.mark.parametrize(\"a,b\", [\n    (1, 1),\n])\n# why these\n@pytest.mark.slow\ndef test_rows(a, b):\n    assert a\n" },
        work: { "tests/test_rows.py": "import pytest\n\n@pytest.mark.parametrize(\"a,b\", [\n    (1, 2),\n])\n# why these\n@pytest.mark.slow\ndef test_rows(a, b):\n    assert a\n" },
        want: "test",
    },
    {
        name: "a wrapped attribute above a comment marks its test",
        test: "seam:dotnet:Work.Tests.WrapTests.Adds",
        base: { "tests/WrapTests.cs": "namespace Work.Tests;\n\npublic class WrapTests\n{\n    [Theory]\n    [InlineData(\n        1,\n        \"a;b\")]\n    // why\n    [Trait(\"a\", \"b\")]\n    public void Adds(int n, string s)\n    {\n        Go();\n    }\n}\n" },
        work: { "tests/WrapTests.cs": "namespace Work.Tests;\n\npublic class WrapTests\n{\n    [Theory]\n    [InlineData(\n        2,\n        \"a;b\")]\n    // why\n    [Trait(\"a\", \"b\")]\n    public void Adds(int n, string s)\n    {\n        Go();\n    }\n}\n" },
        want: "test",
    },
    {
        name: "an assert after a dedented Python string marks its test",
        test: "seam:pytest:tests/test_text.py::test_text",
        base: { "tests/test_text.py": "def test_text():\n    text = \"\"\"\none\ntwo\n\"\"\"\n    assert text == 1\n" },
        work: { "tests/test_text.py": "def test_text():\n    text = \"\"\"\none\ntwo\n\"\"\"\n    assert text == 2\n" },
        want: "test",
    },
    {
        name: "an assert after a dedented template literal marks its test",
        test: "unit:vitest:tests/query.test.ts#Reads the query",
        base: { "tests/query.test.ts": "test('Reads the query', async () => {\n  const q = `\nquery {\n  a(id: ${id({ b: `x` })})\n}\n`;\n  expect(q).toBe(1);\n});\n\nother();\n" },
        work: { "tests/query.test.ts": "test('Reads the query', async () => {\n  const q = `\nquery {\n  a(id: ${id({ b: `x` })})\n}\n`;\n  expect(q).toBe(2);\n});\n\nother();\n" },
        want: "test",
    },
    {
        name: "an assert after a dedented verbatim string marks its test",
        test: "seam:dotnet:Work.Tests.JsonTests.Reads",
        base: { "tests/JsonTests.cs": "namespace Work.Tests;\n\npublic class JsonTests\n{\n    [Fact]\n    public void Reads()\n    {\n        var json = @\"\n{\n  \"\"a\"\": 1\n}\n\";\n        Assert.Equal(1, json.Length);\n    }\n}\n" },
        work: { "tests/JsonTests.cs": "namespace Work.Tests;\n\npublic class JsonTests\n{\n    [Fact]\n    public void Reads()\n    {\n        var json = @\"\n{\n  \"\"a\"\": 1\n}\n\";\n        Assert.Equal(2, json.Length);\n    }\n}\n" },
        want: "test",
    },
    {
        name: "a data row of it.each marks its titled test",
        test: "unit:vitest:tests/each.test.ts#Adds each row",
        base: { "tests/each.test.ts": "it.each([\n  [1, 1],\n  [3, 4],\n])('Adds each row', (a, b) => {\n  expect(a).toBe(b);\n});\n" },
        work: { "tests/each.test.ts": "it.each([\n  [1, 2],\n  [3, 4],\n])('Adds each row', (a, b) => {\n  expect(a).toBe(b);\n});\n" },
        want: "test",
    },
    {
        name: "a trailing timeout marks its titled test",
        test: "unit:vitest:tests/slow.test.ts#Waits long",
        base: { "tests/slow.test.ts": "test('Waits long', async () => {\n  await go(/https?:\\/\\//);\n}, 1000);\n\nother();\n" },
        work: { "tests/slow.test.ts": "test('Waits long', async () => {\n  await go(/https?:\\/\\//);\n}, 2000);\n\nother();\n" },
        want: "test",
    },
    {
        name: "the title in another test assertion marks nothing",
        test: "unit:vitest:tests/label.test.ts#Adds hours",
        base: { "tests/label.test.ts": "test('Adds hours', () => {\n  go();\n});\n\ntest('Labels', () => {\n  expect(label(1)).toBe('Adds hours');\n});\n" },
        work: { "tests/label.test.ts": "test('Adds hours', () => {\n  go();\n});\n\ntest('Labels', () => {\n  expect(label(2)).toBe('Adds hours');\n});\n" },
        want: null,
    },
    {
        name: "a longer title that starts the same marks nothing beside the exact one",
        test: "unit:vitest:tests/prefix.test.ts#Adds days",
        base: { "tests/prefix.test.ts": "test('Adds days', () => {\n  go();\n});\n\ntest('Adds days after a stop', () => {\n  go(1);\n});\n" },
        work: { "tests/prefix.test.ts": "test('Adds days', () => {\n  go();\n});\n\ntest('Adds days after a stop', () => {\n  go(2);\n});\n" },
        want: null,
    },
    {
        name: "the same method in a nested class marks nothing",
        test: "seam:dotnet:Work.Tests.OuterTests.Add",
        base: { "tests/OuterTests.cs": "namespace Work.Tests;\n\npublic class OuterTests\n{\n    [Fact]\n    public void Add() => Go();\n\n    public class Empty\n    {\n        [Fact]\n        public void Add() => Go(1);\n    }\n}\n" },
        work: { "tests/OuterTests.cs": "namespace Work.Tests;\n\npublic class OuterTests\n{\n    [Fact]\n    public void Add() => Go();\n\n    public class Empty\n    {\n        [Fact]\n        public void Add() => Go(2);\n    }\n}\n" },
        want: null,
    },
    {
        name: "a nested class of the same name under another class marks nothing",
        test: "seam:dotnet:Work.Tests.FirstTests.Validate.Add",
        base: { "tests/TwinTests.cs": "namespace Work.Tests\n{\n    public class FirstTests\n    {\n        public class Validate\n        {\n            public void Add() { Go(); }\n        }\n    }\n\n    public class LastTests\n    {\n        public class Validate\n        {\n            public void Add() { Go(1); }\n        }\n    }\n}\n" },
        work: { "tests/TwinTests.cs": "namespace Work.Tests\n{\n    public class FirstTests\n    {\n        public class Validate\n        {\n            public void Add() { Go(); }\n        }\n    }\n\n    public class LastTests\n    {\n        public class Validate\n        {\n            public void Add() { Go(2); }\n        }\n    }\n}\n" },
        want: null,
    },
    {
        name: "a sibling that calls the test in an expression body marks nothing",
        test: "seam:dotnet:Work.Tests.CallTests.Runs",
        base: { "tests/CallTests.cs": "namespace Work.Tests;\n\npublic class CallTests\n{\n    public void Runs() { Go(); }\n\n    public void Twice() =>\n        Runs(1);\n}\n" },
        work: { "tests/CallTests.cs": "namespace Work.Tests;\n\npublic class CallTests\n{\n    public void Runs() { Go(); }\n\n    public void Twice() =>\n        Runs(2);\n}\n" },
        want: null,
    },
    {
        name: "a sibling after JSX text with an apostrophe marks nothing",
        test: "unit:vitest:tests/panic.test.tsx#Shows the day",
        base: { "tests/panic.test.tsx": "test('Shows the day', () => {\n  render(<p>Don't panic, see https://example.com</p>);\n  render(<Day value={1} />); // first\n});\n\ntest('Shows the week', () => {\n  go(1);\n});\n" },
        work: { "tests/panic.test.tsx": "test('Shows the day', () => {\n  render(<p>Don't panic, see https://example.com</p>);\n  render(<Day value={1} />); // first\n});\n\ntest('Shows the week', () => {\n  go(2);\n});\n" },
        want: null,
    },
    {
        name: "a pytest function of a class marks nothing for the module function of its name",
        test: "seam:pytest:tests/test_add.py::test_add",
        base: { "tests/test_add.py": "def test_add():\n    assert one()\n\n\nclass TestB:\n    def test_add(self):\n        assert 1\n" },
        work: { "tests/test_add.py": "def test_add():\n    assert one()\n\n\nclass TestB:\n    def test_add(self):\n        assert 2\n" },
        want: null,
    },
    {
        name: "a pytest function of a nested class marks nothing for the outer one",
        test: "seam:pytest:tests/test_nest.py::TestA::test_add",
        base: { "tests/test_nest.py": "class TestA:\n    def test_add(self):\n        assert one()\n\n    class TestEmpty:\n        def test_add(self):\n            assert 1\n" },
        work: { "tests/test_nest.py": "class TestA:\n    def test_add(self):\n        assert one()\n\n    class TestEmpty:\n        def test_add(self):\n            assert 2\n" },
        want: null,
    },
    {
        name: "a runner this tool does not know matches the last two names together",
        test: "seam:gradle:work.DayTest.today",
        base: { "src/DayTest.java": "class DayTest { void today() {} }\n" },
        work: { "src/DayTest.java": "class DayTest { void today() { run(); } }\n" },
        want: "test",
    },
    {
        name: "one of the two names alone marks nothing for such a runner",
        test: "seam:gradle:work.EveTest.today",
        base: {},
        work: { "src/Note.java": "class Note { void today() {} }\n" },
        want: null,
    },

    // ── Inherited C# tests ─────────────────────────────────────────────────
    {
        name: "an inherited test changed in the same file marks its row",
        test: "seam:dotnet:Kin.One.DerivedOne.Today",
        base: { "kin/One.cs": cs("Kin.One", "BaseOne", fact("Today")) + "\npublic class DerivedOne : BaseOne\n{\n}\n" },
        work: { "kin/One.cs": cs("Kin.One", "BaseOne", fact("Today", EDIT)) + "\npublic class DerivedOne : BaseOne\n{\n}\n" },
        want: "test",
    },
    {
        name: "an inherited test changed in another changed file marks its row",
        test: "seam:dotnet:Kin.Two.DerivedTwo.Today",
        base: { "kin/TwoBase.cs": cs("Kin.Two", "BaseTwo", fact("Today")), "kin/Two.cs": heir("Kin.Two", "DerivedTwo : BaseTwo", [fact("Own")]) },
        work: { "kin/TwoBase.cs": cs("Kin.Two", "BaseTwo", fact("Today", EDIT)), "kin/Two.cs": heir("Kin.Two", "DerivedTwo : BaseTwo", [fact("Own", EDIT)]) },
        want: "test",
    },
    {
        name: "an inherited test marks its row while the derived class sits in an unchanged file",
        test: "seam:dotnet:Kin.Three.DerivedThree.Today",
        base: { "kin/ThreeBase.cs": cs("Kin.Three", "BaseThree", fact("Today")), "kin/Three.cs": heir("Kin.Three", "DerivedThree : BaseThree") },
        work: { "kin/ThreeBase.cs": cs("Kin.Three", "BaseThree", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a deleted inherited test marks the row that still links it",
        test: "seam:dotnet:Kin.Four.DerivedFour.Today",
        base: { "kin/FourBase.cs": cs("Kin.Four", "BaseFour", fact("Today"), fact("Kept")), "kin/Four.cs": heir("Kin.Four", "DerivedFour : BaseFour") },
        work: { "kin/FourBase.cs": cs("Kin.Four", "BaseFour", fact("Kept")) },
        want: "test",
    },
    {
        name: "a test two classes up is found through an unchanged class between",
        test: "seam:dotnet:Kin.Five.DerivedFive.Today",
        base: { "kin/FiveBase.cs": cs("Kin.Five", "BaseFive", fact("Today")), "kin/FiveMid.cs": heir("Kin.Five", "MidFive : BaseFive"), "kin/Five.cs": heir("Kin.Five", "DerivedFive : MidFive") },
        work: { "kin/FiveBase.cs": cs("Kin.Five", "BaseFive", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a generic base after a primary constructor and before a constraint is found",
        test: "seam:dotnet:Kin.Six.DerivedSix.Today",
        base: { "kin/SixBase.cs": heir("Kin.Shared", "BaseSix<TOne, TTwo> where TOne : class where TTwo : new()", [fact("Today")]), "kin/Six.cs": heir("Kin.Six", "DerivedSix<T>(Dictionary<string, (int, T)> rows, string mark = \":\")\n    : global::Kin.Shared.BaseSix<Dictionary<string, T>, int>(rows), IDisposable\n    where T : class") },
        work: { "kin/SixBase.cs": heir("Kin.Shared", "BaseSix<TOne, TTwo> where TOne : class where TTwo : new()", [fact("Today", EDIT)]) },
        want: "test",
    },
    {
        name: "a record inherits a test of the record its parameters go to",
        test: "seam:dotnet:Kin.Seven.DerivedSeven.Today",
        base: { "kin/Seven.cs": `namespace Kin.Seven;\n\npublic record BaseSeven(int N)\n{\n${fact("Today")}}\n\npublic record DerivedSeven(int N) : BaseSeven(N);\n` },
        work: { "kin/Seven.cs": `namespace Kin.Seven;\n\npublic record BaseSeven(int N)\n{\n${fact("Today", EDIT)}}\n\npublic record DerivedSeven(int N) : BaseSeven(N);\n` },
        want: "test",
    },
    {
        name: "a base named through a using is told from its namesake",
        test: "seam:dotnet:Kin.Eight.DerivedEight.Today",
        base: { "kin/EightA.cs": cs("Kin.Shared", "BaseEight", fact("Today")), "kin/EightB.cs": cs("Kin.Other", "BaseEight", fact("Today")), "kin/Eight.cs": heir("Kin.Eight", "DerivedEight : BaseEight", [], "using Kin.Shared;\n\n") },
        work: { "kin/EightA.cs": cs("Kin.Shared", "BaseEight", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a changed namesake of a base named through a using marks nothing",
        test: "seam:dotnet:Kin.Nine.DerivedNine.Today",
        base: { "kin/NineA.cs": cs("Kin.Shared", "BaseNine", fact("Today")), "kin/NineB.cs": cs("Kin.Other", "BaseNine", fact("Today")), "kin/Nine.cs": heir("Kin.Nine", "DerivedNine : BaseNine", [], "using Kin.Shared;\n\n") },
        work: { "kin/NineB.cs": cs("Kin.Other", "BaseNine", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a base named through an alias is found",
        test: "seam:dotnet:Kin.Ten.DerivedTen.Today",
        base: { "kin/TenA.cs": cs("Kin.Shared", "BaseTen", fact("Today")), "kin/TenB.cs": cs("Kin.Other", "BaseTen", fact("Today")), "kin/Ten.cs": heir("Kin.Ten", "DerivedTen : Root", [], "using Root = Kin.Shared.BaseTen;\n\n") },
        work: { "kin/TenA.cs": cs("Kin.Shared", "BaseTen", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a changed base of the outer namespace marks nothing when a nearer one has its name",
        test: "seam:dotnet:Kin.Near.Eleven.DerivedEleven.Today",
        base: { "kin/ElevenA.cs": cs("Kin", "BaseEleven", fact("Today")), "kin/ElevenB.cs": cs("Kin.Near", "BaseEleven", fact("Today")), "kin/Eleven.cs": heir("Kin.Near.Eleven", "DerivedEleven : BaseEleven") },
        work: { "kin/ElevenA.cs": cs("Kin", "BaseEleven", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a base nested in another class is found by its qualified name",
        test: "seam:dotnet:Kin.Twelve.DerivedTwelve.Today",
        base: { "kin/TwelveBase.cs": `namespace Kin.Twelve;\n\npublic class HostTwelve\n{\n    public class Root\n    {\n${fact("Today")}    }\n}\n`, "kin/Twelve.cs": heir("Kin.Twelve", "DerivedTwelve : HostTwelve.Root") },
        work: { "kin/TwelveBase.cs": `namespace Kin.Twelve;\n\npublic class HostTwelve\n{\n    public class Root\n    {\n${fact("Today", EDIT)}    }\n}\n` },
        want: "test",
    },
    {
        name: "a base no using names is found when one class alone has its name",
        test: "seam:dotnet:Kin.Thirteen.DerivedThirteen.Today",
        base: { "kin/ThirteenBase.cs": cs("Kin.Shared", "BaseThirteen", fact("Today")), "kin/Thirteen.cs": heir("Kin.Thirteen", "DerivedThirteen : BaseThirteen") },
        work: { "kin/ThirteenBase.cs": cs("Kin.Shared", "BaseThirteen", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a base no using names marks nothing when two classes have its name",
        test: "seam:dotnet:Kin.Fourteen.DerivedFourteen.Today",
        base: { "kin/FourteenA.cs": cs("Kin.Shared", "BaseFourteen", fact("Today")), "kin/FourteenB.cs": cs("Kin.Other", "BaseFourteen", fact("Today")), "kin/Fourteen.cs": heir("Kin.Fourteen", "DerivedFourteen : BaseFourteen") },
        work: { "kin/FourteenA.cs": cs("Kin.Shared", "BaseFourteen", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a changed base test marks nothing for a class that overrides it",
        test: "seam:dotnet:Kin.Fifteen.DerivedFifteen.Today",
        base: { "kin/FifteenBase.cs": cs("Kin.Fifteen", "BaseFifteen", fact("Today")), "kin/Fifteen.cs": heir("Kin.Fifteen", "DerivedFifteen : BaseFifteen", ["    public override void Today() => Go();\n"]) },
        work: { "kin/FifteenBase.cs": cs("Kin.Fifteen", "BaseFifteen", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a changed base test marks nothing when an unchanged partial part declares its own",
        test: "seam:dotnet:Kin.Sixteen.DerivedSixteen.Today",
        base: {
            "kin/SixteenBase.cs": cs("Kin.Sixteen", "BaseSixteen", fact("Today")),
            "kin/Sixteen.cs": "namespace Kin.Sixteen;\n\npublic partial class DerivedSixteen : BaseSixteen\n{\n}\n",
            "kin/Sixteen.Own.cs": "namespace Kin.Sixteen;\n\npublic partial class DerivedSixteen\n{\n    public new void Today() => Go();\n}\n",
        },
        work: { "kin/SixteenBase.cs": cs("Kin.Sixteen", "BaseSixteen", fact("Today", EDIT)), "kin/Sixteen.cs": "namespace Kin.Sixteen;\n\npublic partial class DerivedSixteen : BaseSixteen\n{\n    int n;\n}\n" },
        want: null,
    },
    {
        name: "a changed base test marks nothing when a nearer ancestor declares its own",
        test: "seam:dotnet:Kin.Seventeen.DerivedSeventeen.Today",
        base: { "kin/SeventeenBase.cs": cs("Kin.Seventeen", "BaseSeventeen", fact("Today")), "kin/SeventeenMid.cs": heir("Kin.Seventeen", "MidSeventeen : BaseSeventeen", ["    public override void Today() => Go();\n"]), "kin/Seventeen.cs": heir("Kin.Seventeen", "DerivedSeventeen : MidSeventeen") },
        work: { "kin/SeventeenBase.cs": cs("Kin.Seventeen", "BaseSeventeen", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a generic class of the same name is a nearer ancestor of its own",
        test: "seam:dotnet:Kin.Eighteen.DerivedEighteen.Today",
        base: { "kin/EighteenBase.cs": cs("Kin.Eighteen", "BaseEighteen", fact("Today")), "kin/EighteenMid.cs": heir("Kin.Eighteen", "BaseEighteen<T> : BaseEighteen", ["    public override void Today() => Go();\n"]), "kin/Eighteen.cs": heir("Kin.Eighteen", "DerivedEighteen : BaseEighteen<int>") },
        work: { "kin/EighteenBase.cs": cs("Kin.Eighteen", "BaseEighteen", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "another method changed in the base marks nothing for an inherited test",
        test: "seam:dotnet:Kin.Nineteen.DerivedNineteen.Today",
        base: { "kin/NineteenBase.cs": cs("Kin.Nineteen", "BaseNineteen", fact("Today"), fact("Later")), "kin/Nineteen.cs": heir("Kin.Nineteen", "DerivedNineteen : BaseNineteen") },
        work: { "kin/NineteenBase.cs": cs("Kin.Nineteen", "BaseNineteen", fact("Today"), fact("Later", EDIT)) },
        want: null,
    },
    {
        name: "a changed base list alone marks nothing",
        test: "seam:dotnet:Kin.Twenty.DerivedTwenty.Today",
        base: { "kin/TwentyBase.cs": cs("Kin.Twenty", "BaseTwenty", fact("Today")), "kin/TwentyNew.cs": cs("Kin.Twenty", "NewTwenty", fact("Today")), "kin/Twenty.cs": heir("Kin.Twenty", "DerivedTwenty : BaseTwenty") },
        work: { "kin/Twenty.cs": heir("Kin.Twenty", "DerivedTwenty : NewTwenty") },
        want: null,
    },
    {
        name: "a default method of an interface marks nothing",
        test: "seam:dotnet:Kin.Last.DerivedLast.Today",
        base: { "kin/LastBase.cs": `namespace Kin.Last;\n\npublic interface IRunLast\n{\n${fact("Today")}}\n`, "kin/Last.cs": heir("Kin.Last", "DerivedLast : IRunLast") },
        work: { "kin/LastBase.cs": `namespace Kin.Last;\n\npublic interface IRunLast\n{\n${fact("Today", EDIT)}}\n` },
        want: null,
    },
    {
        name: "a changed namesake in another folder marks nothing for the class beside its own base",
        test: "seam:dotnet:Kin.TwinA.Web.SmokeTwinA.Today",
        base: { "kin/twina/api/Base.cs": cs("Kin.TwinA", "BaseTwinA", fact("Today")), "kin/twina/web/Base.cs": cs("Kin.TwinA", "BaseTwinA", fact("Today")), "kin/twina/web/Smoke.cs": heir("Kin.TwinA.Web", "SmokeTwinA : BaseTwinA") },
        work: { "kin/twina/api/Base.cs": cs("Kin.TwinA", "BaseTwinA", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a changed base beside its heir marks the row when another folder has a namesake",
        test: "seam:dotnet:Kin.TwinB.Web.SmokeTwinB.Today",
        base: { "kin/twinb/api/Base.cs": cs("Kin.TwinB", "BaseTwinB", fact("Today")), "kin/twinb/web/support/Base.cs": cs("Kin.TwinB", "BaseTwinB", fact("Today")), "kin/twinb/web/Smoke.cs": heir("Kin.TwinB.Web", "SmokeTwinB : BaseTwinB", [], "using Kin.TwinB;\n\n") },
        work: { "kin/twinb/web/support/Base.cs": cs("Kin.TwinB", "BaseTwinB", fact("Today", EDIT)) },
        want: "test",
    },
    {
        name: "a changed namesake outside any namespace marks nothing for the class beside its own base",
        test: "seam:dotnet:SmokeTwinC.Today",
        base: { "kin/twinc/api/Base.cs": `public class BaseTwinC\n{\n${fact("Today")}}\n`, "kin/twinc/web/Base.cs": `public class BaseTwinC\n{\n${fact("Today")}}\n`, "kin/twinc/web/Smoke.cs": "public class SmokeTwinC : BaseTwinC { }\n" },
        work: { "kin/twinc/api/Base.cs": `public class BaseTwinC\n{\n${fact("Today", EDIT)}}\n` },
        want: null,
    },
    {
        name: "a changed base marks nothing when a namesake is as near to the heir",
        test: "seam:dotnet:Kin.TwinD.SmokeTwinD.Today",
        base: { "kin/twind/api/Base.cs": cs("Kin.TwinD", "BaseTwinD", fact("Today")), "kin/twind/web/Base.cs": cs("Kin.TwinD", "BaseTwinD", fact("Today")), "kin/twind/Smoke.cs": heir("Kin.TwinD", "SmokeTwinD : BaseTwinD") },
        work: { "kin/twind/api/Base.cs": cs("Kin.TwinD", "BaseTwinD", fact("Today", EDIT)) },
        want: null,
    },
    {
        name: "a test in the farther part of a partial base marks its row",
        test: "seam:dotnet:Kin.Parts.SmokeParts.Today",
        base: { "kin/parts/far/Base.cs": heir("Kin.Parts", "BaseParts", [fact("Today")]).replace("class", "partial class"), "kin/parts/near/Base.cs": heir("Kin.Parts", "BaseParts").replace("class", "partial class"), "kin/parts/near/Smoke.cs": heir("Kin.Parts", "SmokeParts : BaseParts") },
        work: { "kin/parts/far/Base.cs": heir("Kin.Parts", "BaseParts", [fact("Today", EDIT)]).replace("class", "partial class") },
        want: "test",
    },
    {
        name: "a base that a global using names is found from a file with a using of its own",
        test: "seam:dotnet:Kin.Vendor.DerivedVendor.Today",
        base: { "kin/VendorBase.cs": cs("Kin.Shared", "BaseVendor", fact("Today")), "kin/Vendor.cs": heir("Kin.Vendor", "DerivedVendor : BaseVendor", [], "using System;\n\n") },
        work: { "kin/VendorBase.cs": cs("Kin.Shared", "BaseVendor", fact("Today", EDIT)) },
        want: "test",
    },
    // What the heir declares beside the base's method, and whether that method still reaches it.
    ...[
        ["an overload", "Today()", "private void Today(int n) { }", "test"],
        ["an explicit interface implementation", "Today()", "void IRun<int>.Today() { }", "test"],
        ["a generic overload", "Today()", "public void Today<T>() { }", "test"],
        ["an overload by ref", "Today(int n)", "public void Today(ref int n) { }", "test"],
        ["an overload with one type argument changed", "Today(Dictionary<string, int> a, int b)", "public void Today(Dictionary<string, long> a, int b) { }", "test"],
        ["an override of another overload", "Today()", "public override void Today(int n) { }", "test"],
        ["the same parameters written otherwise", "Today(int n, Dictionary<string, (int, int)> rows, params string[] rest)", "public new void Today([Range(1, 2)] [Odd] int count = 3, System.Collections.Generic.Dictionary<string,(int,int)> r = null, string[] @all = null) { }", null],
        ["an override with the base's type parameter filled in", "Today(T n)", "public override void Today(int n) { }", null],
    ].flatMap(([what, declared, own, want], n) => {
        const space = `Kin.Sig${n}`;
        const root = (body) => heir(space, `BaseSig${n}<T>`, [`    [Theory]\n    public virtual void ${declared}\n    {\n        ${body}\n    }\n`]);
        const files = { [`kin/Sig${n}Base.cs`]: root("Go();"), [`kin/Sig${n}.cs`]: heir(space, `DerivedSig${n} : BaseSig${n}<int>`, [`    ${own}\n`]) };
        return [{ name: `a changed base test ${want ? "still marks" : "marks nothing for"} a class that declares ${what}`, test: `seam:dotnet:${space}.DerivedSig${n}.Today`, base: files, work: { [`kin/Sig${n}Base.cs`]: root(EDIT) }, want }];
    }),
    {
        name: "an override of one overload marks nothing for it and leaves the other inherited",
        test: "seam:dotnet:Kin.Pair.DerivedPair.Today",
        base: { "kin/PairBase.cs": cs("Kin.Pair", "BasePair", "    public virtual void Today(int n) { }\n", "    public virtual void Today(string s) { }\n"), "kin/Pair.cs": heir("Kin.Pair", "DerivedPair : BasePair", ["    public override void Today(int n) { }\n"]) },
        work: { "kin/PairBase.cs": cs("Kin.Pair", "BasePair", "    public virtual void Today(int n) { }\n", "    public virtual void Today(string s) { Go(); }\n") },
        want: "test",
    },
    {
        name: "an overload in the class between leaves the test above it inherited",
        test: "seam:dotnet:Kin.Mid.DerivedMid.Today",
        base: { "kin/MidBase.cs": cs("Kin.Mid", "BaseMid", fact("Today")), "kin/MidMid.cs": heir("Kin.Mid", "MidMid : BaseMid", ["    protected void Today(int n) { }\n"]), "kin/Mid.cs": heir("Kin.Mid", "DerivedMid : MidMid") },
        work: { "kin/MidBase.cs": cs("Kin.Mid", "BaseMid", fact("Today", EDIT)) },
        want: "test",
    },
    // The base and the class between each declare an overload, and the heir overrides one of them.
    ...[
        ["int n", "far", null],
        ["int n", "mid", "test"],
        ["string s", "far", "test"],
        ["string s", "mid", null],
    ].flatMap(([overridden, edited, want], n) => {
        const space = `Kin.Chain${n}`;
        const file = (name, declared, parameters, body) => ({ [`kin/chain${n}/${name}.cs`]: heir(space, declared, [`    [Theory]\n    public virtual void Today(${parameters})\n    {\n        ${body}\n    }\n`]) });
        const far = (body) => file("Far", `FarChain${n}`, "int n", body);
        const mid = (body) => file("Mid", `MidChain${n} : FarChain${n}`, "string s", body);
        const own = { [`kin/chain${n}/Own.cs`]: heir(space, `OwnChain${n} : MidChain${n}`, [`    public override void Today(${overridden}) { }\n`]) };
        const where = edited === "far" ? "the base" : "the class between";
        return [{ name: `an override of Today(${overridden}) ${want ? "leaves" : "hides"} the overload changed in ${where}`, test: `seam:dotnet:${space}.OwnChain${n}.Today`, base: { ...far("Go();"), ...mid("Go();"), ...own }, work: edited === "far" ? far(EDIT) : mid(EDIT), want }];
    }),
    {
        name: "an override with a type parameter filled in, in the class between, hides the base's test",
        test: "seam:dotnet:Kin.Filled.OwnFilled.Today",
        base: { "kin/FilledBase.cs": heir("Kin.Filled", "BaseFilled<T>", ["    public virtual void Today(T n) { Go(); }\n"]), "kin/FilledMid.cs": heir("Kin.Filled", "MidFilled : BaseFilled<int>", ["    public override void Today(int n) { }\n"]), "kin/Filled.cs": heir("Kin.Filled", "OwnFilled : MidFilled") },
        work: { "kin/FilledBase.cs": heir("Kin.Filled", "BaseFilled<T>", ["    public virtual void Today(T n) { Stop(); }\n"]) },
        want: null,
    },
    {
        name: "classes that inherit from each other end the search",
        test: "seam:dotnet:Kin.Ring.RingOne.Today",
        base: { "kin/Ring.cs": "namespace Kin.Ring;\n\npublic class RingOne : RingTwo { }\npublic class RingTwo : RingOne { }\n" },
        work: {},
        want: null,
    },
];

{
    const cases = await mkdtemp(path.join(tmpdir(), "devbook-spans-"));
    try {
        git(cases, "init", "-q", "-b", "main");
        await put(cases, {
            [REQUIREMENTS]: requirements(...CASES.map((one) => requirement(one.name, one.test, "It happens"))),
            "manifest.json": JSON.stringify(manifest),
            ".gitignore": "manifest.json\ntrace.*\n",
        });
        for (const one of CASES) await put(cases, one.base);
        git(cases, "add", "-A");
        git(cases, "commit", "-q", "-m", "base");
        for (const one of CASES) await put(cases, one.work);
        const run = build(cases, "--results", "manifest.json", "--base", "main");
        const { rows } = JSON.parse(await readFile(path.join(cases, "trace.json"), "utf8").catch(() => '{"rows":[]}'));
        check(run.stdout.includes("wrote"), "the trace of the cases is written", run.stdout + run.stderr);
        for (const one of CASES) {
            const row = rows.find((r) => r.chapter === req(one.name));
            check(row !== undefined && row.change === one.want, one.name, dump(row));
        }
    } finally {
        await rm(cases, { recursive: true, force: true });
    }
}

// ── Which unchanged files are read ─────────────────────────────────────────

{
    const before = { "Base.cs": cs("Ns", "Base", fact("Today"), fact("Later")), "Derived.cs": heir("Ns", "Derived : Base"), "Other.cs": cs("Ns", "Other", fact("Go")) };
    const marksFor = async (method, body) => {
        const after = { ...before, "Base.cs": cs("Ns", "Base", method === "Today" ? fact("Today", body) : fact("Today"), method === "Later" ? fact("Later", body) : fact("Later")) };
        const read = [];
        const line = after["Base.cs"].split("\n").findIndex((text) => text.includes(body)) + 1;
        const id = ".devbook/domain/a.md#requirement-a";
        const graph = { nodes: [{ type: "chapter", id, path: ".devbook/domain/a.md", slug: "requirement-a", tests: ["unit:dotnet:Ns.Derived.Today"] }] };
        const { marks } = await markChanges(graph, [{ chapter: id }], {
            changed: ["Base.cs"],
            baseText: async (rel) => before[rel] ?? null,
            workText: async (rel) => {
                if (rel !== "Base.cs") read.push(rel);
                return after[rel] ?? null;
            },
            changedLines: async () => ({ base: [[line, line]], work: [[line, line]] }),
            filesHolding: async (name) => Object.keys(after).filter((rel) => after[rel].includes(name)),
        });
        return dump([marks.get(id) ?? null, read]);
    };
    check((await marksFor("Today", EDIT)) === dump(["test", ["Derived.cs"]]), "an inherited test reads the unchanged files that hold its class", await marksFor("Today", EDIT));
    check((await marksFor("Later", EDIT)) === dump([null, []]), "no unchanged file is read when no changed method has the linked name", await marksFor("Later", EDIT));
}

if (failed) {
    console.log(`\n${failed} check(s) failed.`);
    process.exit(1);
}
console.log("\nAll change-mark checks passed.");
