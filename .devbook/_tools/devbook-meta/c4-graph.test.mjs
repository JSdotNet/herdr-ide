// c4-graph.test.mjs — the C4 model in the graph and the check, contract 33.
//
// The per-block rules are validateDocument's: `c4` and `c4-touches` on
// architecture/ and domain/ blocks, `code` on a building block's top-level block,
// `severity` on a debt record's. The corpus rules are the
// graph build's, through c4-graph.mjs: the workspace's elements, views,
// containment, and relationships as nodes and edges; `embeds`, `c4`, and
// `c4-touches` edges; and every error and the warning `devbook-architecture.md` asks
// of a workspace and the chapters that show it.
//
// Run: node plugins/devbook/tools/devbook-meta/c4-graph.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { documentDigest, validateDocument } from "./metadata.mjs";
import { buildGraph, CONTRACT_VERSION } from "./graph.mjs";
import { c4Embeds } from "./c4-graph.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body = "") => "```meta\n" + body + "```\n";
const dump = (list) => JSON.stringify(list, null, 2);
const errors = (issues) => issues.filter((i) => i.severity === "error");
const warnings = (issues) => issues.filter((i) => i.severity === "warning");
const has = (issues, needle) => issues.some((i) => i.message.includes(needle));

check(CONTRACT_VERSION >= 33, "the contract is at least 33");

// ── metadata: the four fields ──────────────────────────────────────────────

const BLOCK = ".devbook/architecture/building-blocks/shop.md";
const TDR = ".devbook/architecture/tdr/0003-no-retry-budget.md";
const doc = (meta, body = "") => `# Title\n\n${fence(meta)}\nProse.\n${body}`;

{
    const issues = validateDocument(BLOCK, doc("c4: [shop.web]\nc4-touches: [shop.db]\ncode: [src/shop]\n"));
    check(errors(issues).length === 0 && warnings(issues).length === 0, "c4, c4-touches, and code on a building block are clean", dump(issues));
}
{
    const issues = validateDocument(".devbook/domain/orders/domain.md", doc("type: domain\nc4: [shop.api]\n", `\n## Order\n\n${fence("type: aggregate\nc4-touches: [shop.db]\n")}\nProse.\n`));
    check(!has(issues, "unrecognized field"), "c4 and c4-touches are domain/ fields too", dump(issues));
}
{
    const issues = validateDocument(".devbook/tech/x.md", doc("rating: trial\nc4: [shop]\n"));
    check(has(warnings(issues), "unrecognized field `c4`"), "c4 outside architecture/ and domain/ is an unrecognized field", dump(issues));
}
{
    const issues = validateDocument(BLOCK, doc("c4: [.devbook/architecture/x.md#y]\n"));
    check(has(errors(issues), "is not a workspace identifier"), "a c4 entry that is a path is an error", dump(issues));
}
{
    const issues = validateDocument(BLOCK, doc("c4: [shop.web]\nc4-touches: [shop.web]\n"));
    check(has(errors(issues), "in both `c4` and `c4-touches`"), "one element in both c4 fields is an error", dump(issues));
}
for (const [where, relPath, markdown] of [
    ["chapter 5", ".devbook/architecture/05-building-block-view.md", doc("code: [src]\n")],
    ["a building block's section", BLOCK, doc("", `\n## Structure\n\n${fence("code: [src]\n")}\nProse.\n`)],
    ["the building-blocks index", ".devbook/architecture/building-blocks/README.md", doc("index: root\ncode: [src]\n")],
    ["a domain page other than context.md", ".devbook/domain/orders/domain.md", doc("type: domain\ncode: [src]\n")],
    ["a context.md chapter", ".devbook/domain/orders/context.md", doc("index: root\ntype: context\n", `\n## Beta\n\n${fence("type: feature-flag\nkey: beta\ncode: [src]\n")}\nProse.\n`)],
]) {
    check(has(errors(validateDocument(relPath, markdown)), "has `code`, which sits on the top-level block"), `code on ${where} is an error`);
}
{
    // Contract 46: a bounded context's own code is named on its context.md.
    const issues = validateDocument(".devbook/domain/orders/context.md", doc("index: root\ntype: context\nc4: [shop.web]\ncode: [src/orders]\n"));
    check(errors(issues).length === 0 && !has(issues, "unrecognized field"), "code on a context.md's top-level block is clean", dump(issues));
}
for (const entry of ["/src", "../src", "C:/src", "src#x"]) {
    check(has(errors(validateDocument(BLOCK, doc(`code: [${entry}]\n`))), "is not a repository-relative folder"), `code entry "${entry}" is an error`);
}
{
    const issues = validateDocument(TDR, doc("date: 2026-10-20\nseverity: high\n"));
    check(errors(issues).length === 0 && warnings(issues).length === 0, "a debt record with severity is clean", dump(issues));
}
{
    const issues = validateDocument(TDR, doc("severity: huge\n"));
    check(has(errors(issues), "has `severity` \"huge\", expected one of: low, medium, high, critical"), "an unknown severity is an error", dump(issues));
}
{
    const issues = validateDocument(TDR, doc("date: 2026-10-20\n"));
    check(has(warnings(issues), "debt record without `severity`") && errors(issues).length === 0, "a debt record without severity is a warning, so an older set keeps validating", dump(issues));
}
for (const [where, relPath, markdown] of [
    ["the tdr/ index", ".devbook/architecture/tdr/README.md", doc("index: root\nseverity: low\n")],
    ["a debt record's section", TDR, doc("severity: low\n", `\n## Impact\n\n${fence("severity: low\n")}\nProse.\n`)],
    ["an ADR", ".devbook/architecture/adr/0001-storage.md", doc("severity: low\n")],
]) {
    check(has(errors(validateDocument(relPath, markdown)), "has `severity`, which sits on an"), `severity on ${where} is an error`);
}
check(!has(validateDocument(".devbook/architecture/tdr/README.md", doc("index: root\n")), "without `severity`"), "the tdr/ index owes no severity");

// ── metadata: a debt record's state is the tool's ─────────────────────────

for (const status of ["identified", "planned", "in-progress", "resolved"]) {
    const issues = validateDocument(TDR, doc(`severity: low\nstatus: ${status}\n`));
    check(has(errors(issues), "038-workflow-state-leaves-the-chapter"), `status: ${status} on a debt record is moved to tooling`, dump(issues));
}

for (const [relPath, meta] of [[".devbook/design/x.md", "severity: low\n"], [".devbook/tech/x.md", "rating: trial\ncode: [src]\n"], [".devbook/domain/orders/domain.md", "type: domain\nseverity: low\n"]]) {
    const issues = validateDocument(relPath, doc(meta));
    check(errors(issues).length === 0 && has(warnings(issues), "unrecognized field"), `${meta.trim().split("\n").pop()} in ${relPath} stays an unrecognized-field warning`, dump(issues));
}
check(has(errors(validateDocument(BLOCK, doc("code: [.]\n"))), "is not a repository-relative folder"), "code entry \".\" is an error");
{
    const embeds = c4Embeds("# T\n\n<!-- ![x](c4:a) -->\n<!--\n![y](c4:b)\n-->\n![z](c4:c)\n", [{ level: 1, line: 1, slug: "t", text: "T" }]);
    check(embeds.map((e) => e.key).join() === "c", "an embed in an HTML comment is not an embed", dump(embeds));
}

// ── metadata: a c4: embed is a diagram ────────────────────────────────────

check(documentDigest("# T\n\n![Containers](c4:containers)\n").diagrams === 1, "a c4: embed counts as a diagram");
check(documentDigest("# T\n\n![Board](shot:board)\n").diagrams === 0, "a shot: image still does not");
{
    const embeds = c4Embeds("# T\n\n`![x](c4:a)` and ![y](c4:b)\n\n```md\n![z](c4:c)\n```\n", [{ level: 1, line: 1, slug: "t", text: "T" }]);
    check(embeds.map((e) => e.key).join() === "b", "an embed in a code span or a fence is not an embed", dump(embeds));
}

// ── the graph: a repository fixture ────────────────────────────────────────

const WORKSPACE = `workspace "Shop" {
    !identifiers hierarchical
    model {
        customer = person "Customer" "Buys things."
        shop = softwareSystem "Shop" "Sells things." {
            web = container "Web" "Serves pages." "ASP.NET Core"
            db = container "Database" "Holds orders." "PostgreSQL"
            web -> db "Reads and writes" "SQL"
        }
        customer -> shop.web "Browses"
        live = deploymentEnvironment "Live" {
            server = deploymentNode "Server" "The one host." {
                containerInstance shop.web
            }
        }
    }
    views {
        systemContext shop context {
            include *
        }
        container shop containers {
            include *
        }
        dynamic shop checkout {
            customer -> shop.web "Places an order"
            shop.web -> shop.db "Stores it"
        }
        deployment * live live-deployment {
            include *
        }
    }
}
`;

const CLEAN = {
    ".devbook/architecture/workspace.dsl": WORKSPACE,
    ".devbook/architecture/03-context-and-scope.md": `# 03. Context and Scope\n\n${fence()}\n![Context](c4:context)\n`,
    ".devbook/architecture/05-building-block-view.md": `# 05. Building Block View\n\n${fence()}\n## Containers\n\n${fence()}\n![Containers](c4:containers)\n`,
    ".devbook/architecture/building-blocks/shop.md": `# Shop\n\n${fence("c4: [shop]\nc4-touches: [shop.db]\ncode: [src/shop]\n")}\nThe shop.\n\n## Runtime\n\n${fence()}\n### Checkout\n\n![Checkout](c4:checkout)\n`,
    ".devbook/architecture/07-deployment-view.md": `# 07. Deployment View\n\n${fence()}\n![Live](c4:live-deployment)\n`,
    ".devbook/domain/orders/domain.md": `# Domain\n\n${fence("type: domain\nc4: [shop.web]\n")}\nOrders.\n`,
    "src/shop/README.md": "code\n",
};

async function graphOf(overrides = {}) {
    const root = await mkdtemp(path.join(tmpdir(), "c4-graph-"));
    const files = { ...CLEAN, ...overrides };
    for (const [rel, text] of Object.entries(files)) {
        if (text == null) continue;
        await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
        await writeFile(path.join(root, rel), text);
    }
    try {
        return await buildGraph(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}
const c4Problems = (graph) => graph.problems.filter((p) => !p.message.includes("has no `meta` block") && (!p.message.includes("context.md") || p.message.includes(" embeds ")));
const node = (graph, id) => graph.nodes.find((n) => n.id === id);
const edge = (graph, type, source, target) => graph.edges.some((e) => e.type === type && e.source === source && e.target === target);

{
    const graph = await graphOf();
    const relevant = c4Problems(graph).filter((p) => p.path?.startsWith(".devbook/architecture") || p.message.includes("c4"));
    check(relevant.length === 0, "the clean fixture reports nothing about the model", dump(relevant));
    check(node(graph, "c4:shop.web")?.type === "element" && node(graph, "c4:shop.web").kind === "container" && node(graph, "c4:shop.web").path === ".devbook/architecture/workspace.dsl", "an element is a node in the architecture scope", dump(node(graph, "c4:shop.web")));
    check(node(graph, "c4-view:containers")?.type === "view" && node(graph, "c4-view:containers").kind === "container", "a view is a node", dump(node(graph, "c4-view:containers")));
    check(edge(graph, "contains", "c4:shop", "c4:shop.web"), "a system contains its container");
    check(edge(graph, "relationship", "c4:shop.web", "c4:shop.db"), "a relationship is an edge");
    check(edge(graph, "embeds", ".devbook/architecture/05-building-block-view.md#containers", "c4-view:containers"), "an embed is an edge from its section to the view");
    check(edge(graph, "embeds", ".devbook/architecture/building-blocks/shop.md#runtime", "c4-view:checkout"), "an embed under a structural heading comes from the nearest chapter");
    check(edge(graph, "c4", ".devbook/architecture/building-blocks/shop.md", "c4:shop"), "c4 is an edge to the element");
    check(edge(graph, "c4-touches", ".devbook/architecture/building-blocks/shop.md", "c4:shop.db"), "c4-touches is an edge to the element");
    check(edge(graph, "c4", ".devbook/domain/orders/domain.md", "c4:shop.web"), "a domain/ chapter's c4 is an edge too");
    check(JSON.stringify(node(graph, ".devbook/architecture/building-blocks/shop.md")?.code) === '["src/shop"]', "code is carried on the block's node", dump(node(graph, ".devbook/architecture/building-blocks/shop.md")));
}

// ── the graph: chapter 5 opens with the building blocks ─────────────────────

{
    // A package is a component of the container it runs in; the pipeline, which
    // runs in none, is a container of a system of its own the view includes.
    const workspace = WORKSPACE
        .replace('web = container "Web" "Serves pages." "ASP.NET Core"', 'web = container "Web" "Serves pages." "ASP.NET Core" {\n                results = component "Results" "The result every layer returns." "Package"\n            }')
        .replace('        customer -> shop.web "Browses"', '        harness = softwareSystem "Development harness" "Builds and checks the shop." {\n            pipeline = container "CI/CD pipeline" "Checks every change." "GitHub Actions"\n        }\n        customer -> shop.web "Browses"')
        .replace("        container shop containers {", "        component shop.web building-blocks {\n            include shop.web.results harness.pipeline\n        }\n        container shop containers {");
    const chapter = `# 05. Building Block View\n\n${fence()}\n## Building Blocks\n\n${fence()}\n![Building blocks](c4:building-blocks)\n\n## Parts the Shop Writes\n\n${fence()}\n![Containers](c4:containers)\n`;
    const graph = await graphOf({ ".devbook/architecture/workspace.dsl": workspace, ".devbook/architecture/05-building-block-view.md": chapter });
    const relevant = c4Problems(graph).filter((p) => p.path?.startsWith(".devbook/architecture") || p.message.includes("c4"));
    check(relevant.length === 0, "chapter 5 holds the building-blocks view and the container view", dump(relevant));
    check(edge(graph, "embeds", ".devbook/architecture/05-building-block-view.md#building-blocks", "c4-view:building-blocks"), "the building-blocks view is embedded in its section");
    check(edge(graph, "embeds", ".devbook/architecture/05-building-block-view.md#parts-the-shop-writes", "c4-view:containers"), "the container view stays valid below it");
}

// ── the graph: every error and the warning ─────────────────────────────────

const ws = (from, to) => ({ ".devbook/architecture/workspace.dsl": WORKSPACE.replace(from, to) });
const bb5 = (body) => ({ ".devbook/architecture/05-building-block-view.md": `# 05. Building Block View\n\n${fence()}\n${body}\n` });

for (const [name, overrides, needle, severity = "error"] of [
    ["an unknown identifier in the workspace", ws('customer -> shop.web "Browses"', 'customer -> shop.api "Browses"'), "`shop.api` is not an element in this workspace"],
    ["a duplicate identifier", ws('db = container "Database"', 'web = container "Database"'), "`shop.web` is declared more than once"],
    ["an unresolved include", ws("    model {\n", "    model {\n        !include c4/missing.dsl\n"), "`!include c4/missing.dsl`: no such file"],
    ["a dynamic step between elements with no relationship", ws('shop.web -> shop.db "Stores it"', 'shop.db -> customer "Stores it"'), "No relationship from `shop.db` to `customer`"],
    ["an element without a description", ws('"Holds orders."', '""'), "`shop.db` has no description"],
    ["an element with a multi-line description", ws('"Holds orders."', '"Holds orders.\\nAnd more."'), "has a description of more than one line"],
    ["`!identifiers` not first", ws("    !identifiers hierarchical\n    model {", "    model {\n    }\n    !identifiers hierarchical\n    model {"), "`!identifiers` comes after the model began"],
    ["an unknown view key", bb5("![Containers](c4:containers)\n![Nope](c4:nope)"), "embeds `c4:nope`, which is no view key"],
    ["an unknown element in c4", { ".devbook/domain/orders/domain.md": `# Domain\n\n${fence("type: domain\nc4: [shop.api]\n")}\nOrders.\n` }, "has `c4` entry \"shop.api\", which is no element"],
    ["an unknown element in c4-touches", { ".devbook/architecture/building-blocks/shop.md": CLEAN[".devbook/architecture/building-blocks/shop.md"].replace("c4-touches: [shop.db]", "c4-touches: [shop.cache]") }, "has `c4-touches` entry \"shop.cache\", which is no element"],
    ["a view embedded twice", bb5("## Containers\n\n```meta\n```\n![Containers](c4:containers)\n\n## Again\n\n```meta\n```\n![Containers](c4:containers)"), "View `containers` is embedded 2 times"],
    ["a context view outside chapter 3", bb5("![Containers](c4:containers)\n![Context](c4:context)"), "embeds the `systemContext` view `context`, which belongs in `03-context-and-scope.md`"],
    ["a container view in a domain/ chapter", { ".devbook/domain/orders/domain.md": `# Domain\n\n${fence("type: domain\n")}\n![Containers](c4:containers)\n` }, "embeds the `container` view `containers`, which belongs in"],
    ["a dynamic view in a building block outside `## Runtime`", { ".devbook/architecture/building-blocks/shop.md": `# Shop\n\n${fence()}\nThe shop.\n\n## Structure\n\n${fence()}\n![Checkout](c4:checkout)\n` }, "embeds the `dynamic` view `checkout`, which belongs in `06-runtime-view.md`, or the `## Runtime` of a building block or a context's `context.md`"],
    ["a deployment view in chapter 6", { ".devbook/architecture/07-deployment-view.md": null, ".devbook/architecture/06-runtime-view.md": `# 06. Runtime View\n\n${fence()}\n![Live](c4:live-deployment)\n` }, "embeds the `deployment` view `live-deployment`, which belongs in `07-deployment-view.md`"],
    ["a container view in the building-blocks index", { ".devbook/architecture/building-blocks/README.md": `# Building Blocks\n\n${fence("index: root\n")}\n![Containers](c4:containers)\n` }, "embeds the `container` view `containers`, which belongs in"],
    ["an embed with no workspace", { ".devbook/architecture/workspace.dsl": null }, "embeds `c4:context`, but there is no .devbook/architecture/workspace.dsl"],
    ["a code entry that is a file", { "src/shop.txt": "x", ".devbook/architecture/building-blocks/shop.md": CLEAN[".devbook/architecture/building-blocks/shop.md"].replace("code: [src/shop]", "code: [src/shop.txt]") }, "which is a file — `code` lists folders"],
    ["a view no chapter embeds", { ".devbook/architecture/07-deployment-view.md": null }, "view `live-deployment` is embedded in no chapter", "warning"],
    ["a code folder that does not exist", { ".devbook/architecture/building-blocks/shop.md": CLEAN[".devbook/architecture/building-blocks/shop.md"].replace("code: [src/shop]", "code: [src/gone]") }, "no such folder exists", "warning"],
]) {
    const graph = await graphOf(overrides);
    const hit = graph.problems.find((p) => p.message.includes(needle));
    check(hit?.severity === severity, `${name} is ${severity === "error" ? "an error" : "a warning"}`, dump(hit ?? c4Problems(graph)));
}

// ── an element's own code folders ───────────────────────────────────────────

{
    const DB = 'db = container "Database" "Holds orders." "PostgreSQL"';
    const inFile = ".devbook/architecture/c4/data.dsl";
    const withCode = (code, extra = {}) => graphOf({ ...ws(DB, `${DB} {\n                properties {\n                    "code" "${code}"\n                }\n            }`), "src/data/a.sql": "x", "src/shared/a.sql": "x", ...extra });
    const about = (graph) => graph.problems.filter((p) => p.message.includes("`shop.db`"));

    const clean = await withCode("src/data, src/shared");
    check(about(clean).length === 0, "an element naming folders that exist reads clean", dump(about(clean)));
    check(JSON.stringify([...clean.elementCode]) === '[["c4:shop.db",["src/data","src/shared"]]]', "the folders ride beside the nodes, by element node id", dump([...clean.elementCode]));
    const without = await graphOf(ws(DB, DB));
    check(without.elementCode.size === 0 && dump(node(clean, "c4:shop.db")) === dump(node(without, "c4:shop.db")), "an element's node keeps its shape", dump(node(clean, "c4:shop.db")));

    for (const [name, code, needle, severity] of [
        ["a malformed folder", "../data", "`shop.db` has `code` entry \"../data\", which is not a repository-relative folder", "error"],
        ["an empty entry", "src/data,", "`shop.db` has `code` entry \"\", which is not a repository-relative folder", "error"],
        ["a file", "src/data/a.sql", "`shop.db` has `code` entry \"src/data/a.sql\", which is a file", "error"],
        ["a missing folder", "src/gone", "`shop.db` has `code` entry \"src/gone\", and no such folder exists", "warning"],
    ]) {
        const found = about(await withCode(code));
        check(found.length === 1 && found[0].severity === severity && found[0].message.startsWith(".devbook/architecture/workspace.dsl:9 ") && found[0].message.includes(needle), `${name} on an element is ${severity === "error" ? "an error" : "a warning"} naming its line`, dump(found));
    }

    const reopened = await graphOf({
        ".devbook/architecture/workspace.dsl": WORKSPACE.replace('        customer -> shop.web "Browses"', '        !include c4/data.dsl\n        customer -> shop.web "Browses"'),
        [inFile]: '!element shop.db {\n    properties {\n        "code" "src/gone"\n    }\n}\n',
    });
    check(about(reopened).length === 1 && about(reopened)[0].path === inFile && about(reopened)[0].message.startsWith(`${inFile}:3 `), "a folder named where the element is reopened is reported there", dump(about(reopened)));
}

// ── image views: the code level, in a building block's `## Structure` ─────

{
    const withImage = WORKSPACE
        .replace('web = container "Web" "Serves pages." "ASP.NET Core"', 'web = container "Web" "Serves pages." "ASP.NET Core" {\n                cart = component "Cart" "Holds the basket." "C#"\n            }')
        .replace("        dynamic shop checkout {", "        image shop.web.cart cart-code {\n            mermaid c4/generated/code/cart.mmd\n        }\n        dynamic shop checkout {");
    const mmd = "classDiagram\n    class Cart\n";
    const block = (section) => ({ ".devbook/architecture/building-blocks/cart.md": `# Cart\n\n${fence("c4: [shop.web.cart]\n")}\nThe cart.\n\n## ${section}\n\n${fence()}\n![Cart code](c4:cart-code)\n` });
    const base = { ".devbook/architecture/workspace.dsl": withImage, ".devbook/architecture/c4/generated/code/cart.mmd": mmd };
    const clean = await graphOf({ ...base, ...block("Structure") });
    const relevant = c4Problems(clean).filter((p) => p.path?.startsWith(".devbook/architecture"));
    check(relevant.length === 0, "an image view embedded in a building block's `## Structure` reads clean", dump(relevant));
    check(node(clean, "c4-view:cart-code")?.kind === "image" && node(clean, "c4-view:cart-code").scope === "shop.web.cart" && node(clean, "c4-view:cart-code").source === ".devbook/architecture/c4/generated/code/cart.mmd", "an image view is a node carrying its scope and source", dump(node(clean, "c4-view:cart-code")));
    for (const [name, overrides] of [
        ["under `## Runtime`", block("Runtime")],
        ["in chapter 5", { ...bb5("![Containers](c4:containers)\n![Cart code](c4:cart-code)") }],
    ]) {
        const graph = await graphOf({ ...base, ...overrides });
        const hit = graph.problems.find((p) => p.message.includes("embeds the `image` view `cart-code`, which belongs in the component's `context.md` or building block, under `## Structure`"));
        check(hit?.severity === "error", `an image view ${name} is an error`, dump(c4Problems(graph)));
    }
    const elsewhere = await graphOf({ ...base, ".devbook/architecture/building-blocks/cart.md": block("Structure")[".devbook/architecture/building-blocks/cart.md"].replace("c4: [shop.web.cart]", "c4: [shop.db]") });
    check(elsewhere.problems.some((p) => p.severity === "error" && p.message.includes("in a chapter whose `c4` names neither it nor an element holding it")), "an image view in another component's building block is an error", dump(c4Problems(elsewhere)));
    const holder = await graphOf({ ...base, ".devbook/architecture/building-blocks/cart.md": block("Structure")[".devbook/architecture/building-blocks/cart.md"].replace("c4: [shop.web.cart]", "c4: [shop.web]") });
    check(!holder.problems.some((p) => p.message.includes("names neither it")), "an image view in the block of the container holding its component reads clean", dump(c4Problems(holder)));
    const missing = await graphOf({ ...base, ".devbook/architecture/c4/generated/code/cart.mmd": null, ...block("Structure") });
    check(missing.problems.some((p) => p.severity === "error" && p.message.includes("`mermaid c4/generated/code/cart.mmd`: no such file")), "an image view whose generated file is missing is an error", dump(c4Problems(missing)));
    // Contract 46: a bounded context's context.md keeps its own whitebox.
    const context = (section) => ({ ".devbook/domain/cart/context.md": `# Cart\n\n${fence("index: root\ntype: context\nc4: [shop.web.cart]\n")}\nThe cart.\n\n## ${section}\n\n![Cart code](c4:cart-code)\n` });
    const inContext = await graphOf({ ...base, ...context("Structure") });
    check(!c4Problems(inContext).some((p) => p.message.includes("cart-code")), "an image view under a context.md's `## Structure` reads clean", dump(c4Problems(inContext)));
    const contextRuntime = await graphOf({ ...base, ...context("Runtime") });
    check(c4Problems(contextRuntime).some((p) => p.severity === "error" && p.message.includes("which belongs in the component's `context.md` or building block, under `## Structure`")), "an image view under a context.md's `## Runtime` is an error", dump(c4Problems(contextRuntime)));
    const elsewhereDomain = await graphOf({ ...base, ".devbook/domain/cart/domain.md": `# Domain\n\n${fence("type: domain\nc4: [shop.web.cart]\n")}\nThe cart.\n\n## Structure\n\n![Cart code](c4:cart-code)\n` });
    check(c4Problems(elsewhereDomain).some((p) => p.severity === "error" && p.message.includes("cart-code")), "an image view on another domain page is an error", dump(c4Problems(elsewhereDomain)));
}
{
    const graph = await graphOf({ ".devbook/domain/orders/domain.md": `# Domain\n\n${fence("type: domain\nc4: [shop.web, shop.web]\n")}\nOrders.\n` });
    const ids = graph.edges.filter((e) => e.type === "c4" && e.source === ".devbook/domain/orders/domain.md").map((e) => e.id);
    check(ids.length === 1, "an entry written twice draws one edge", dump(ids));
}
{
    const graph = await graphOf({ ".devbook/architecture/workspace.dsl": WORKSPACE.replace("    model {\n", "    model {\n        !include c4/people.dsl\n").replace('customer = person "Customer" "Buys things."\n', ""), ".devbook/architecture/c4/people.dsl": 'customer = person "Customer" "Buys things."\n' });
    const relevant = c4Problems(graph).filter((p) => p.path?.startsWith(".devbook/architecture"));
    check(relevant.length === 0 && node(graph, "c4:customer")?.path === ".devbook/architecture/c4/people.dsl", "a resolved include reads clean, its elements placed in their own file", dump(relevant));
}

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
