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
import { ownText, testNames } from "./change-marks.mjs";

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
    check(dump(testNames("seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel")) === dump({ file: null, name: "refund_on_cancel" }), "a dotnet method selector names its method");
    check(dump(testNames("unit:dotnet:Ordering.Domain.Tests.ConfirmTests")) === dump({ file: null, name: "ConfirmTests" }), "a dotnet class selector names its class");
    check(dump(testNames("e2e:playwright:tests/order.spec.ts#Confirm an order")) === dump({ file: "tests/order.spec.ts", name: "Confirm an order" }), "a spec selector names its file and its title");
    check(testNames("not a link") === null, "a malformed entry names nothing");
}

if (failed) {
    console.log(`\n${failed} check(s) failed.`);
    process.exit(1);
}
console.log("\nAll change-mark checks passed.");
