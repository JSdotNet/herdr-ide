// node --test c4-model.test.mjs — the C4 reading view's model: the Structurizr DSL and its
// includes read into elements, relationships and views; the graph each level draws with its
// dashed boundary; the delivery states; the chapters that document an element; and Backlog's own
// workspace read whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BOUNDARY, GRID, WORKSPACES, c4Diagram, codePathsOf, columnsOf, levelViewOf, codeViewOf, documentedBy, elementOfBox, elementStates, includesOf, joinPath, layoutInside,
  levelOf, parseWorkspace, scopeOf, stereotypeOf, systemOf, tokensOf, viewTarget, wrapLines,
} from "./c4-model.js";
import { MIN_ZOOM, boundsOf, boxRect, diagramKey, fitView } from "./diagram.js";

const DSL = `/*
 * A block comment { with a brace }.
 */
workspace "Shop" "A shop." {
    !identifiers hierarchical
    model {
        me = person "Buyer" "Buys things."
        shop = softwareSystem "Shop" "Sells things." {
            web = container "Web" "Pages." "ASP.NET Core" {
                cart = component "Cart" "Holds the basket." "C#"
                pay = component "Payments" "Takes the money." "C#"
            }
            db = container "Database" "Orders." "SQLite" "Database"
        }
        !include more/containers.dsl
        !element shop.web {
            tags "Edge"
        }
        group "Outside" {
            bank = softwareSystem "Bank" "Moves money." "External"
            mail = softwareSystem "Mail" "Sends receipts; not built." "External"
        }
        # a hash comment
        me -> shop.web "Browses" "HTTPS"
        shop.web.cart -> shop.web.pay "Checks out"
        shop.web.pay -> bank "Charges" "HTTPS"
        shop.web.pay -> shop.db "Writes the order"
        shop.web.cart -> shop.db "Reads stock"
        shop.api -> shop.db "Reads"
        // a slash comment
        shop.web.pay -> mail "Sends a receipt"
        deploymentEnvironment "Live" {
            node = deploymentNode "Box" {
                containerInstance shop.web
            }
        }
    }
    views {
        systemContext shop "context" "Context — Shop" {
            include *
            autolayout lr
        }
        container shop "containers" "Containers — Shop" {
            include *
        }
        component shop.web "web-components" "Components — Web" {
            include *
            exclude mail
            exclude shop.web.cart -> shop.db
        }
        image shop.web.cart cart-code {
            title "Cart classes"
            mermaid code/cart.mmd
        }
        dynamic shop "checkout" "Checking out" {
            me -> shop.web "Pays"
        }
        deployment shop "Live" "live" "Live deployment" {
            include *
        }
    }
}
`;
const MORE = `!element shop {
    api = container "API" "The phone's door." "ASP.NET Core"
}
`;
const WORKSPACE = WORKSPACES[1];
const FILES = { [WORKSPACE]: DSL, ".devbook/arc42/more/containers.dsl": MORE };
const model = parseWorkspace(FILES);

test("tokensOf splits strings, braces and words, escapes kept as the character", () => {
  assert.deepEqual(tokensOf(`a = component "Say \\"hi\\"" "x" {`), [{ w: "a" }, { w: "=" }, { w: "component" }, { s: 'Say "hi"' }, { s: "x" }, { b: "{" }]);
});

test("includesOf answers each include against the including file's folder", () => {
  assert.deepEqual(includesOf(DSL, WORKSPACE), [".devbook/arc42/more/containers.dsl"]);
  assert.equal(joinPath(".devbook/arc42/c4", "../x.dsl"), ".devbook/arc42/x.dsl");
});

test("parseWorkspace reads elements with their hierarchical id, parent, technology and tags", () => {
  assert.deepEqual([...model.elements.keys()], ["me", "shop", "shop.web", "shop.web.cart", "shop.web.pay", "shop.db", "shop.api", "bank", "mail"]);
  const web = model.elements.get("shop.web");
  assert.equal(web.kind, "container");
  assert.equal(web.parent, "shop");
  assert.equal(web.technology, "ASP.NET Core");
  assert.deepEqual(web.tags, ["Edge"]);
  assert.deepEqual(model.elements.get("shop.db").tags, ["Database"]);
  assert.equal(model.elements.get("shop.web.pay").parent, "shop.web");
  // A group adds nothing to an identifier; an included file's element is read in place.
  assert.equal(model.elements.get("bank").parent, null);
  assert.deepEqual(model.elements.get("bank").tags, ["External"]);
  assert.equal(model.elements.get("shop.api").parent, "shop");
  assert.equal(model.elements.has("node"), false);
});

test("parseWorkspace reads the relationships and the views", () => {
  assert.equal(model.relationships.length, 7);
  assert.deepEqual(model.relationships[0], { from: "me", to: "shop.web", description: "Browses", technology: "HTTPS" });
  assert.deepEqual(model.views.map((v) => [v.kind, v.key, v.scope, v.title]), [
    ["systemContext", "context", "shop", "Context — Shop"],
    ["container", "containers", "shop", "Containers — Shop"],
    ["component", "web-components", "shop.web", "Components — Web"],
    ["image", "cart-code", "shop.web.cart", "Cart classes"],
    ["dynamic", "checkout", "shop", "Checking out"],
    ["deployment", "live", "shop", "Live deployment"],
  ]);
  assert.deepEqual(model.views[2].exclude, ["mail"]);
  assert.deepEqual(model.views[2].excludeRelationships, [{ from: "shop.web.cart", to: "shop.db" }]);
  assert.equal(codeViewOf(model, "shop.web.cart")?.source, ".devbook/arc42/code/cart.mmd", "relative to the file naming it");
  assert.equal(codeViewOf(model, "shop.web"), null);
});

test("viewTarget opens a structural view at its level and scope, nothing else", () => {
  assert.deepEqual(viewTarget(model, "context").level, "context");
  assert.deepEqual([viewTarget(model, "CONTAINERS").level, viewTarget(model, "containers").focus], ["containers", "shop"]);
  assert.deepEqual([viewTarget(model, "web-components").level, viewTarget(model, "web-components").focus], ["components", "shop.web"]);
  assert.deepEqual([viewTarget(model, "cart-code").level, viewTarget(model, "cart-code").focus], ["code", "shop.web.cart"]);
  assert.equal(viewTarget(model, "checkout"), null);
  assert.equal(viewTarget(model, "live"), null);
  assert.equal(viewTarget(model, "nope"), null);
});

test("the scope and level an element opens at", () => {
  assert.equal(systemOf(model, "bank"), "shop");
  assert.equal(systemOf(model, "shop.web.cart"), "shop");
  assert.equal(scopeOf(model, "containers", "shop.web.cart"), "shop");
  assert.equal(scopeOf(model, "components", "shop.web.cart"), "shop.web");
  assert.equal(scopeOf(model, "components", "bank"), "shop.web");
  assert.equal(scopeOf(model, "code", "shop.web.cart"), "shop.web.cart");
  assert.deepEqual(["me", "shop", "shop.db", "shop.web.cart"].map((id) => levelOf(model, id)), ["context", "context", "containers", "components"]);
  assert.equal(stereotypeOf(model.elements.get("shop.db")), "[Container: SQLite]");
  assert.equal(stereotypeOf(model.elements.get("me")), "[Person]");
});

test("Context draws the system and what it relates to, relationships lifted to it", () => {
  const d = c4Diagram(model, "context", "shop");
  assert.equal(d.empty, null);
  assert.deepEqual(d.diagram.boxes.map((b) => b.id).sort(), ["bank", "mail", "me", "shop"]);
  assert.deepEqual(d.diagram.connectors.map((c) => c.id).sort(), ["me->shop", "shop->bank", "shop->mail"]);
  assert.equal(d.diagram.boxes.find((b) => b.id === "shop").border, "accent");
});

test("Containers draws the children inside the system's dashed boundary, the rest around it", () => {
  const d = c4Diagram(model, "containers", "shop");
  const boundary = d.diagram.boxes[0];
  assert.equal(boundary.id, `${BOUNDARY}shop`);
  assert.equal(boundary.border, "dashed");
  assert.equal(elementOfBox(boundary.id), "shop");
  const ids = d.diagram.boxes.map((b) => b.id);
  assert.deepEqual(ids.slice(1).sort(), ["bank", "mail", "me", "shop.api", "shop.db", "shop.web"]);
  // Every child lies inside the boundary, no outside element does.
  const outer = boxRect(boundary);
  const inside = (r) => r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
  for (const b of d.diagram.boxes.slice(1)) assert.equal(inside(boxRect(b)), b.id.startsWith("shop."), b.id);
  // Inner connectors join children; a crossing one ends at the boundary.
  const conns = d.diagram.connectors.map((c) => c.id).sort();
  assert.ok(conns.includes("shop.web->shop.db"));
  assert.ok(conns.includes("shop.api->shop.db"));
  assert.ok(conns.includes(`me->${BOUNDARY}shop`));
  assert.ok(conns.includes(`${BOUNDARY}shop->bank`));
  // Two relationships between the same boxes are one connector, the second counted.
  assert.equal(d.edges.get("shop.web->shop.db").length, 2);
  assert.match(d.diagram.connectors.find((c) => c.id === "shop.web->shop.db").label, /\(\+1\)$/);
});

test("Components draws the container's components; another container of the system is lifted to it", () => {
  const d = c4Diagram(model, "components", "shop.web.cart");
  assert.equal(d.scope, "shop.web");
  assert.equal(d.diagram.boxes[0].id, `${BOUNDARY}shop.web`);
  // The buyer relates to the container itself, not to a component of it, so draws no box here.
  // The view excludes the mail system, so it draws no box here.
  assert.deepEqual(d.diagram.boxes.slice(1).map((b) => b.id).sort(), ["bank", "shop.db", "shop.web.cart", "shop.web.pay"]);
  assert.ok(d.diagram.connectors.some((c) => c.id === "shop.web.cart->shop.web.pay"));
  // The focus, with no state, is drawn in the accent.
  assert.equal(d.diagram.boxes.find((b) => b.id === "shop.web.cart").border, "accent");
});

test("a level applies its view's exclude list: the element, and the relationship it names", () => {
  const d = c4Diagram(model, "components", "shop.web");
  assert.equal(d.diagram.boxes.some((b) => b.id === "mail"), false);
  const drawn = [...d.edges.values()].flat();
  assert.equal(drawn.some((r) => r.to === "mail"), false);
  assert.equal(drawn.some((r) => r.from === "shop.web.cart" && r.to === "shop.db"), false);
  assert.ok(drawn.some((r) => r.from === "shop.web.pay" && r.to === "shop.db"));
  // Another level's view excludes nothing, so Context still draws the mail system.
  assert.ok(c4Diagram(model, "context", "shop").diagram.boxes.some((b) => b.id === "mail"));
  assert.equal(levelViewOf(model, "components", "shop.web").key, "web-components");
  assert.equal(levelViewOf(model, "components", "shop.api"), null);
});

test("parseWorkspace reads a block comment after a string, and a relationship with no source", () => {
  const text = `workspace {
    model {
        a = softwareSystem "A" /* the first */ "Does a." {
            -> b "Calls" "HTTPS"
        }
        b = softwareSystem "B" "Says \\"/* not a comment */\\"." /* one */ /* two
        still a comment */
    }
}
`;
  const m = parseWorkspace({ [WORKSPACE]: text });
  assert.equal(m.elements.get("a").description, "Does a.");
  assert.equal(m.elements.get("b").description, 'Says "/* not a comment */".');
  assert.deepEqual(m.relationships, [{ from: "a", to: "b", description: "Calls", technology: "HTTPS" }]);
});

test("columnsOf runs a block of many children wider than rows of four", () => {
  assert.equal(columnsOf(3, 200), 3);
  assert.equal(columnsOf(6, 200), GRID);
  assert.equal(columnsOf(18, 200), 6);
  // Under a graph 1500 px wide, a row spans it.
  assert.equal(columnsOf(8, 200, 1000), 4);
  assert.equal(columnsOf(8, 200, 1500), 6);
});

test("a level with nothing to draw says why", () => {
  assert.equal(c4Diagram(model, "components", "shop.db").empty, "no-children");
});

test("layoutInside puts children no relationship joins in rows under the graph", () => {
  const nodes = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, title: `Node ${i}` }));
  const d = layoutInside(nodes, [{ id: "e", from: "n0", to: "n1" }]);
  assert.equal(d.boxes.length, 6);
  const alone = d.boxes.filter((b) => !["n0", "n1"].includes(b.id));
  const rows = new Set(alone.map((b) => b.y));
  assert.equal(rows.size, Math.ceil(alone.length / GRID));
  const graphBottom = Math.max(...d.boxes.filter((b) => ["n0", "n1"].includes(b.id)).map((b) => boxRect(b).y + boxRect(b).h));
  assert.ok(Math.min(...alone.map((b) => b.y)) > graphBottom);
});

test("elementStates: building, built, planned from code paths, else from children, else 'not built'", () => {
  const chapters = [
    { path: ".devbook/domain/cart/context.md", meta: { c4: ["shop.web.cart", "bank"], code: ["src/Cart"] }, headings: [] },
    { path: ".devbook/domain/pay/context.md", meta: { c4: "shop.web.pay", code: "src/Pay/" }, headings: [] },
    { path: ".devbook/arc42/05.md", meta: null, headings: [{ meta: { c4: ["shop.db"], code: ["src/Db"] } }] },
  ];
  const codePaths = codePathsOf(model, chapters);
  assert.deepEqual(Object.fromEntries(codePaths), { "shop.web.cart": ["src/Cart"], "shop.web.pay": ["src/Pay"], "shop.db": ["src/Db"] });
  const states = elementStates(model, { codePaths, existing: ["src/Cart/Cart.cs", "src/Pay/Pay.cs"], changed: ["src/Pay/Pay.cs"] });
  assert.equal(states.get("shop.web.cart"), "built");
  assert.equal(states.get("shop.web.pay"), "building");
  assert.equal(states.get("shop.db"), "planned");
  assert.equal(states.get("shop.web"), "building");
  assert.equal(states.get("shop"), "building");
  assert.equal(states.get("mail"), "planned");
  assert.equal(states.has("bank"), false);
  assert.equal(states.has("me"), false);
  assert.equal(states.has("shop.api"), false);
  // A state outranks the focus's accent, and planned is drawn dashed.
  const d = c4Diagram(model, "components", "shop.web.cart", { states });
  assert.equal(d.diagram.boxes.find((b) => b.id === "shop.web.cart").state, "built");
  assert.equal(d.diagram.boxes.find((b) => b.id === "shop.web.cart").border, undefined);
});

test("documentedBy lists the chapters whose c4 names the element, C4 and arc42 first", () => {
  const chapters = [
    { path: ".devbook/arc42/adr/0001-x.md", meta: { c4: ["shop.web"] }, headings: [] },
    { path: ".devbook/domain/web/context.md", meta: { c4: "shop.web" }, headings: [] },
    { path: ".devbook/arc42/05-building-block-view.md", meta: {}, headings: [{ meta: { c4: ["shop.web"] } }, { meta: { c4: ["shop.web"] } }] },
    { path: ".devbook/arc42/c4/web.md", meta: { c4: ["shop.web"] }, headings: [] },
    { path: ".devbook/domain/db/context.md", meta: { c4: ["shop.db"] }, headings: [] },
  ];
  assert.deepEqual(documentedBy("shop.web", chapters), [
    ".devbook/arc42/c4/web.md", ".devbook/arc42/05-building-block-view.md", ".devbook/domain/web/context.md", ".devbook/arc42/adr/0001-x.md",
  ]);
  assert.deepEqual(documentedBy("shop.web.cart", chapters), []);
});

test("wrapLines keeps a description to three lines", () => {
  assert.deepEqual(wrapLines("short"), ["short"]);
  const lines = wrapLines("word ".repeat(60), 20, 3);
  assert.equal(lines.length, 3);
  assert.match(lines[2], /…$/);
});

// Backlog's own chapters as frozen in tests/fixtures/frozen-devbook (its README says when): a real
// corpus the plugin owns, read without the Backlog repository.
test("Backlog's workspace, frozen, reads whole, with its generated includes", () => {
  const root = new URL("../../tests/fixtures/frozen-devbook/", import.meta.url);
  const files = {};
  const want = [WORKSPACE];
  while (want.length) {
    const p = want.shift();
    if (p in files) continue;
    files[p] = readFileSync(new URL(p, root), "utf8");
    want.push(...includesOf(files[p], p));
  }
  assert.ok(Object.keys(files).includes(".devbook/arc42/c4/generated/components.dsl"));
  const own = parseWorkspace(files);
  // The generated components reopen the desktop container.
  assert.equal(own.elements.get("backlog.desktop.work")?.parent, "backlog.desktop");
  assert.equal(own.elements.get("backlog.desktop")?.technology, ".NET MAUI Blazor Hybrid");
  assert.equal(own.elements.get("backlog.herdrPlugin.toolPanes")?.kind, "component");
  assert.ok(own.relationships.some((r) => r.from === "backlog.desktop.devbook" && r.to === "backlog.desktop.work"));
  assert.equal(codeViewOf(own, "backlog.desktop.work")?.source, ".devbook/arc42/c4/generated/code/backlog.desktop.work.mmd");
  assert.deepEqual(viewTarget(own, "container-view"), { level: "containers", focus: "backlog", view: own.views.find((v) => v.key === "container-view") });
  for (const [level, focus] of [["context", "backlog"], ["containers", "backlog"], ["components", "backlog.desktop"], ["components", "backlog.herdrPlugin"]]) {
    const d = c4Diagram(own, level, focus);
    assert.equal(d.empty, null, `${level} ${focus}`);
    assert.ok(d.diagram.boxes.length > 3, `${level} ${focus}`);
    for (const b of d.diagram.boxes) assert.ok(b.x >= 0 && b.y >= 0, `${level} ${focus} ${b.id}`);
    // The surface caches its paths by content: a rebuilt view keys the same.
    assert.equal(diagramKey(c4Diagram(own, level, focus).diagram), diagramKey(d.diagram), `${level} ${focus}`);
  }
  // The Desktop App's Components fit the C4 view's 520 px square surface whole at the lowest
  // zoom, Fit's controls strip kept clear.
  const desktop = c4Diagram(own, "components", "backlog.desktop");
  const bounds = boundsOf(desktop.diagram);
  const room = 520 - 2 * 16;
  assert.ok(bounds.w * MIN_ZOOM <= room && bounds.h * MIN_ZOOM <= room - 34, `${Math.round(bounds.w)} × ${Math.round(bounds.h)}`);
  const fit = fitView(bounds, { w: 520, h: 520 }, { foot: 34 });
  assert.ok(fit.zoom >= MIN_ZOOM && bounds.h * fit.zoom <= room - 34 + 1e-6);
  // Its view excludes the herdr plugin's components: none is drawn, nor any relationship of theirs.
  const view = levelViewOf(own, "components", "backlog.desktop");
  assert.ok(view.exclude.includes("backlog.herdrPlugin.toolPanes"));
  const ids = new Set(desktop.diagram.boxes.map((b) => b.id));
  const drawn = [...desktop.edges.values()].flat();
  for (const x of view.exclude) {
    assert.equal(ids.has(x), false, x);
    assert.equal(drawn.some((r) => r.from === x || r.to === x), false, x);
  }
  // Without the exclude list those relationships would be drawn.
  const all = c4Diagram({ ...own, views: own.views.filter((v) => v !== view) }, "components", "backlog.desktop");
  assert.ok([...all.edges.values()].flat().some((r) => view.exclude.includes(r.from) || view.exclude.includes(r.to)));
});
