// node --test model-view.test.mjs — the Model artboard's reading of a model chapter: the
// classDiagram's classes, stereotypes, members and relations, the graph the layout gets, the
// Fields groups and their invariant tallies, and Backlog's own Task model read end to end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  KINDS, ROOT_MEMBERS, classDiagramOf, fieldGroupsOf, groupInvariants, invariantsOf, invariantsPageOf, isModelChapter,
  kindOf, memberText, modelGraphOf, modelViewOf, pagesToRead, parseClassDiagram, relationLabel, resolveLink, tallyLabel,
} from "./model-view.js";
import { layoutGraph } from "./diagram-layout.js";
import { chapterOf } from "./devbook-source.js";

// Backlog's own chapters as frozen in tests/fixtures/frozen-devbook (its README says when): a real
// corpus the plugin owns, read without the Backlog repository.
const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tests", "fixtures", "frozen-devbook");
const read = (path) => readFileSync(join(repo, path), "utf8");

const DIAGRAM = `classDiagram
    class Order {
        <<aggregate root>>
        +Id id
        +List~Line~ lines
        +OrderStatus status
        +Money total
        +Timestamp placed_at
        +Place(at) void
    }
    class Line {
        <<entity>>
        +Integer quantity
    }
    class Money {
        <<value object>>
        +Decimal amount
    }
    class OrderStatus {
        <<enumeration>>
        open
        placed
    }
    %% a comment
    Order "1" *-- "1..*" Line : contains
    Order "1" *-- "1" Money : totals
    Order --> OrderStatus : has status
    Customer "1" o-- "0..*" Order : places
    Line --> Product : of
    Shipment ..> Order : ships
    Order <|-- RushOrder
`;

test("kindOf sorts a stereotype into its kind", () => {
  assert.equal(kindOf("aggregate root"), "root");
  assert.equal(kindOf("Entity"), "entity");
  assert.equal(kindOf("value object"), "value");
  assert.equal(kindOf("enumeration"), "enum");
  assert.equal(kindOf("enum"), "enum");
  assert.equal(kindOf("domain service"), "other");
  assert.equal(kindOf(null), "foreign");
});

test("memberText shows a field as name : Type and leaves a method alone", () => {
  assert.equal(memberText("+TaskStatus status"), "status : TaskStatus");
  assert.equal(memberText("+List~Id~ depends_on"), "depends_on : List<Id>");
  assert.equal(memberText("-Place(at) void"), "Place(at) void");
  assert.equal(memberText("open"), "open");
  assert.equal(memberText("name : String"), "name : String");
});

test("parseClassDiagram reads classes, stereotypes and members", () => {
  const d = parseClassDiagram(DIAGRAM);
  const order = d.classes.find((c) => c.id === "Order");
  assert.equal(order.stereotype, "aggregate root");
  assert.equal(order.kind, "root");
  assert.equal(order.members.length, 6);
  assert.equal(order.members[1], "+List~Line~ lines");
  assert.equal(d.classes.find((c) => c.id === "Line").kind, "entity");
  assert.equal(d.classes.find((c) => c.id === "Money").kind, "value");
  assert.deepEqual(d.classes.find((c) => c.id === "OrderStatus").members, ["open", "placed"]);
  // A class only a relation names is another context's type.
  const product = d.classes.find((c) => c.id === "Product");
  assert.equal(product.kind, "foreign");
  assert.equal(product.declared, false);
});

test("parseClassDiagram reads relations with their cardinalities and labels, whole first", () => {
  const d = parseClassDiagram(DIAGRAM);
  assert.deepEqual(d.relations[0], { from: "Order", to: "Line", fromCard: "1", toCard: "1..*", kind: "composition", label: "contains" });
  assert.deepEqual(d.relations[2], { from: "Order", to: "OrderStatus", fromCard: null, toCard: null, kind: "association", label: "has status" });
  assert.equal(d.relations[3].kind, "aggregation");
  assert.equal(d.relations[3].from, "Customer");
  assert.equal(d.relations[5].kind, "dependency");
  assert.deepEqual([d.relations[6].from, d.relations[6].to, d.relations[6].kind, d.relations[6].label], ["Order", "RushOrder", "inheritance", null]);
});

test("a reversed arrow keeps the whole as from", () => {
  const d = parseClassDiagram(`classDiagram\n  Line "1..*" --* "1" Order : part of\n  Child --|> Parent\n  B <-- A`);
  assert.deepEqual([d.relations[0].from, d.relations[0].to, d.relations[0].fromCard, d.relations[0].toCard], ["Order", "Line", "1", "1..*"]);
  assert.deepEqual([d.relations[1].from, d.relations[1].to], ["Parent", "Child"]);
  assert.deepEqual([d.relations[2].from, d.relations[2].to, d.relations[2].kind], ["A", "B", "association"]);
});

test("the arrow is the one that splits the line into two classes: no spaces, an arrow in the label", () => {
  const d = parseClassDiagram(`classDiagram\n  Foo--Bar\n  Repo --> Item : maps -- and --> back\n  Cargo<|..Hold`);
  assert.deepEqual([d.relations[0].from, d.relations[0].to, d.relations[0].kind], ["Foo", "Bar", "link"]);
  assert.deepEqual([d.relations[1].from, d.relations[1].to, d.relations[1].kind, d.relations[1].label], ["Repo", "Item", "association", "maps -- and --> back"]);
  assert.deepEqual([d.relations[2].from, d.relations[2].to, d.relations[2].kind], ["Cargo", "Hold", "realization"]);
});

test("the one-line forms: an annotation and a member outside a class body", () => {
  const d = parseClassDiagram(`classDiagram\n  class Port\n  <<port>> Port\n  Port : +Read() Dto\n  class Empty {}`);
  const port = d.classes.find((c) => c.id === "Port");
  assert.equal(port.stereotype, "port");
  assert.equal(port.kind, "other");
  assert.deepEqual(port.members, ["+Read() Dto"]);
  assert.equal(d.classes.find((c) => c.id === "Empty").declared, true);
});

test("a comment is a line that opens with %%, and a class may carry a style", () => {
  const d = parseClassDiagram(`classDiagram\n  %% Order --> Ghost\n  class Shop:::hot {\n    <<aggregate root>>\n  }\n  Shop --> Deal : 50%% off`);
  assert.ok(!d.classes.some((c) => c.id === "Ghost"));
  assert.equal(d.classes.find((c) => c.id === "Shop").kind, "root");
  assert.equal(d.relations[0].label, "50%% off");
});

test("relationLabel puts the far end's cardinality before the words", () => {
  assert.equal(relationLabel({ toCard: "0..*", label: "contains" }), "0..*  contains");
  assert.equal(relationLabel({ toCard: null, label: "of" }), "of");
  assert.equal(relationLabel({ toCard: null, label: null }), null);
});

test("modelGraphOf draws the root in the accent with four members, the parts by kind, enums as tags", () => {
  const g = modelGraphOf(parseClassDiagram(DIAGRAM));
  assert.equal(g.root, "Order");
  const order = g.nodes.find((n) => n.id === "Order");
  assert.equal(order.border, KINDS.root.border);
  assert.equal(order.stereotype, "«aggregate root»");
  assert.equal(order.lines.length, ROOT_MEMBERS + 2);
  assert.deepEqual(order.lines.slice(0, 2), ["id : Id", "lines : List<Line>"]);
  assert.deepEqual(order.lines.slice(-2), [{ text: "+ 1 field", muted: true }, { text: "+ 1 method", muted: true }]);
  assert.equal(g.nodes.find((n) => n.id === "Line").border, "solid");
  assert.equal(g.nodes.find((n) => n.id === "Money").border, "teal");
  assert.equal(g.nodes.find((n) => n.id === "Product").border, "dashed");
  assert.equal(g.nodes.find((n) => n.id === "Line").lines, undefined);
  assert.deepEqual(g.tags, ["OrderStatus"]);
  assert.ok(!g.nodes.some((n) => n.id === "OrderStatus"));
  // The relation to the enum is not an edge; a composition has no arrow, an association does.
  assert.ok(!g.edges.some((e) => e.to === "OrderStatus"));
  const contains = g.edges.find((e) => e.to === "Line" && e.from === "Order");
  assert.equal(contains.label, "1..*  contains");
  assert.equal(contains.arrow, false);
  assert.equal(g.edges.find((e) => e.from === "Line" && e.to === "Product").arrow, true);
});

test("a root with four members or fewer has no '+ N fields' line", () => {
  const g = modelGraphOf(parseClassDiagram(`classDiagram\n  class A {\n    <<aggregate root>>\n    +Id id\n  }`));
  assert.deepEqual(g.nodes[0].lines, ["id : Id"]);
});

test("the laid-out model puts the root on top and its parts in the next rank", () => {
  const layout = layoutGraph(modelGraphOf(parseClassDiagram(DIAGRAM)));
  const rankOf = (id) => layout.ranks.findIndex((r) => r.includes(id));
  assert.equal(rankOf("Order"), 0);
  assert.equal(rankOf("Line"), 1);
  assert.equal(rankOf("Money"), 1);
  assert.equal(layout.tags.length, 1);
});

test("classDiagramOf takes the Model diagram's block over an earlier one", () => {
  const md = "# M\n\n```mermaid\nclassDiagram\n  class Early\n```\n\n## Model diagram\n\n```mermaid\nclassDiagram\n  class Late\n```\n";
  assert.match(classDiagramOf(md), /Late/);
  assert.match(classDiagramOf("# M\n\n```mermaid\nflowchart LR\n A-->B\n```\n```mermaid\nclassDiagram\n class Only\n```\n"), /Only/);
  assert.equal(classDiagramOf("# M\n\nNo diagram.\n"), null);
  // A Model diagram heading and a mermaid fence inside an example block are not the chapter's.
  const example = "# M\n\n```markdown\n## Model diagram\n```mermaid\nclassDiagram\n  class Example\n```\n\n## Real\n\n```mermaid\nclassDiagram\n  class Real\n```\n";
  assert.match(classDiagramOf(example), /Real/);
});

test("resolveLink and invariantsPageOf find the pages beside a model", () => {
  assert.deepEqual(resolveLink(".devbook/domain/work/model.task.md", "domain.task.invariants.md#x"), { path: ".devbook/domain/work/domain.task.invariants.md", anchor: "x" });
  assert.deepEqual(resolveLink(".devbook/domain/work/model.task.md", "../devbook/domain.invariants.md#y"), { path: ".devbook/domain/devbook/domain.invariants.md", anchor: "y" });
  assert.equal(resolveLink(".devbook/domain/work/model.task.md", "https://example.com"), null);
  assert.equal(invariantsPageOf(".devbook/domain/work/model.task.md"), ".devbook/domain/work/domain.task.invariants.md");
  assert.equal(invariantsPageOf(".devbook/domain/brain/model.md"), ".devbook/domain/brain/domain.invariants.md");
  assert.equal(invariantsPageOf(".devbook/domain/brain/domain.md"), null);
});

const INVARIANTS = `# Invariants

## Order

### Placing

#### Invariant: A placed order has a line

Enforced at: \`Order.Place()\`

#### Invariant: The total is never negative

Enforced at: open

### Paying

#### Invariant: Paid once

Enforced at: \`Order.Pay()\`
`;

test("groupInvariants counts what a group's links name, a heading naming every invariant under it", () => {
  const pages = new Map([["p.md", invariantsOf(INVARIANTS)]]);
  assert.deepEqual(groupInvariants({ rules: [{ path: "p.md", anchor: "placing" }] }, pages), { total: 2, enforced: 1, open: 1 });
  assert.deepEqual(groupInvariants({ rules: [{ path: "p.md", anchor: "invariant-paid-once" }, { path: "p.md", anchor: "paying" }] }, pages), { total: 1, enforced: 1, open: 0 });
  assert.deepEqual(groupInvariants({ rules: [{ path: "missing.md", anchor: "x" }] }, pages), { total: 0, enforced: 0, open: 0 });
  assert.equal(invariantsOf(INVARIANTS)[0].section, "Placing");
});

test("tallyLabel reads all enforced, some open, or none", () => {
  assert.equal(tallyLabel({ total: 3, enforced: 3, open: 0 }).text, "3 enforced");
  assert.equal(tallyLabel({ total: 3, enforced: 2, open: 1 }).text, "2/3 enforced · 1 open");
  assert.equal(tallyLabel({ total: 0, enforced: 0, open: 0 }).text, "—");
});

test("fieldGroupsOf reads each group's question, fields and invariant links", () => {
  const md = "# M\n\n## Fields\n\n### State\n\nWhere is it?\n\n- `status` — The state. Rules: [one](domain.invariants.md#invariant-a), [two](domain.invariants.md#b).\n- `id` · `created_at` — Identity.\n- a note with `code` in it\n\n### Empty\n\nNothing here.\n\n## Relationship notes\n\n- `x` — not a field.\n";
  const groups = fieldGroupsOf(".devbook/domain/m/model.md", md);
  assert.deepEqual(groups.map((g) => g.name), ["State", "Empty"]);
  assert.equal(groups[0].question, "Where is it?");
  assert.deepEqual(groups[0].fields.map((f) => f.names), [["status"], ["id", "created_at"]]);
  assert.equal(groups[0].fields[0].meaning, "The state.");
  assert.deepEqual(groups[0].rules, [{ path: ".devbook/domain/m/domain.invariants.md", anchor: "invariant-a" }, { path: ".devbook/domain/m/domain.invariants.md", anchor: "b" }]);
  assert.equal(groups[1].fields.length, 0);
  assert.deepEqual(fieldGroupsOf("x/model.md", "# M\n\nNo fields.\n"), []);
});

test("Backlog's Task model, frozen, reads as the Model artboard", () => {
  const path = ".devbook/domain/work/model.task.md";
  const md = read(path);
  assert.ok(isModelChapter(chapterOf(path, md)));
  const pages = pagesToRead(path, md);
  assert.equal(pages[0], ".devbook/domain/work/domain.task.invariants.md");
  const view = modelViewOf(path, md, { pages: pages.map((p) => ({ path: p, markdown: read(p) })) });
  assert.equal(view.graph.root, "Task");
  assert.ok(view.graph.tags.includes("TaskStatus"));
  assert.ok(view.graph.edges.some((e) => e.from === "Task" && e.to === "SubItem" && e.label === "0..*  contains"));
  assert.deepEqual(view.groups.map((g) => g.name), ["Work state", "Scheduling", "Identity and working set", "Links and provenance", "Across devices"]);
  assert.ok(view.fieldCount >= 30);
  assert.ok(view.groups[0].tally.total > 0);
  assert.equal(view.invariants.path, pages[0]);
  assert.ok(view.invariants.total > 0 && view.invariants.enforced <= view.invariants.total);
  const layout = layoutGraph(view.graph);
  assert.deepEqual(layout.ranks[0], ["Task"]);
  assert.ok(layout.ranks[1].includes("SubItem"));
});

test("a mermaid block that opens with --- frontmatter is still the class diagram", () => {
  const md = "# M\n\n## Model diagram\n\n```mermaid\n---\ntitle: Task\n---\nclassDiagram\n  class Task\n```\n";
  const source = classDiagramOf(md);
  assert.match(source, /class Task/);
  assert.doesNotMatch(source, /title/);
  assert.deepEqual(parseClassDiagram("---\ntitle: Task\n---\nclassDiagram\n  class Task").classes.map((c) => c.id), ["Task"]);
});

test("a field bullet wrapped onto a continuation line keeps that line's Rules: links", () => {
  const md = "# M\n\n## Fields\n\n### State\n\n- `status` — The state, wrapped\n  onto a second line. Rules: [one](domain.invariants.md#a).\n- `id` — Identity.\n";
  const [group] = fieldGroupsOf(".devbook/domain/m/model.md", md);
  assert.equal(group.fields[0].meaning, "The state, wrapped onto a second line.");
  assert.deepEqual(group.rules, [{ path: ".devbook/domain/m/domain.invariants.md", anchor: "a" }]);
  assert.equal(group.fields.length, 2);
});

test("two-way arrows are relations, drawn without a head", () => {
  const d = parseClassDiagram("classDiagram\n  A <--> B\n  C *--* D\n  E o--o F\n  G <..> H\n  A --> C");
  assert.deepEqual(d.relations.map((r) => [r.from, r.to, r.kind, Boolean(r.twoWay)]), [
    ["A", "B", "association", true], ["C", "D", "composition", true], ["E", "F", "aggregation", true],
    ["G", "H", "dependency", true], ["A", "C", "association", false],
  ]);
  assert.deepEqual(modelGraphOf(d).edges.map((e) => e.arrow), [false, false, false, false, true]);
});

test("nested generics read as one class and show in angle brackets", () => {
  const d = parseClassDiagram("classDiagram\n  class Box~List~int~~ {\n    +List~List~int~~ rows\n    +Map~K, List~V~~ index\n  }\n  Box~List~int~~ --> Item~T~");
  assert.deepEqual(d.classes.map((c) => c.id), ["Box", "Item"]);
  assert.deepEqual(d.relations.map((r) => [r.from, r.to]), [["Box", "Item"]]);
  assert.deepEqual(d.classes[0].members.map(memberText), ["rows : List<List<int>>", "index : Map<K, List<V>>"]);
  assert.equal(memberText("+List~int~ ids"), "ids : List<int>");
});
