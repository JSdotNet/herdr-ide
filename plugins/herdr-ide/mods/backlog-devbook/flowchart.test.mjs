// node --test flowchart.test.mjs — a Mermaid flowchart read into nodes, groups and links, and the
// graph the layered layout draws it from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { flowGraph, notDrawn, parseFlowchart } from "./flowchart.js";
import { changedSteps, diagramBlocksOf, drawsBlock, hasDrawnBlock, segmentsOf, stepsOf } from "./diagram-blocks.js";
import { layoutGraph } from "./diagram-layout.js";
import { layoutOf } from "./diagram.js";

// Backlog's own chapters that hold a flowchart, frozen (tests/fixtures/README.md says when).
const DEVBOOK = new URL("../../tests/fixtures/frozen-devbook/.devbook/", import.meta.url);
const links = (source) => parseFlowchart(source).links.map((l) => [l.from, l.to, l.label]);
const labels = (source) => parseFlowchart(source).nodes.map((n) => [n.id, n.label]);

test("the building block view's system-level flow draws, every node, group and link in it", () => {
  const md = readFileSync(new URL("arc42/05-building-block-view.md", DEVBOOK), "utf8");
  const block = diagramBlocksOf(md).find((b) => b.section?.text === "System-level flow");
  assert.equal(block.kind, "flow");
  assert.ok(drawsBlock("flow") && hasDrawnBlock(md));
  assert.ok(segmentsOf(md).some((s) => s.kind === "diagram" && s.block.start === block.start));
  const flow = parseFlowchart(block.source);
  const declared = block.source.split("\n").filter((l) => /^\s+\w+\["/.test(l)).length;
  const drawn = block.source.split("\n").filter((l) => /-->|-\.->/.test(l)).length;
  assert.equal(flow.nodes.length, declared);
  assert.equal(flow.links.length, drawn);
  const mobile = flowGraph(flow).nodes.find((n) => n.id === "Mobile");
  assert.deepEqual([mobile.title, mobile.lines, mobile.stereotype], ["Mobile App", ["(speech, shortcuts)"], "Capture Sources"]);
  const laid = layoutGraph(flowGraph(flow));
  assert.equal(laid.boxes.length, declared);
  assert.equal(laid.connectors.length, drawn);
});

test("every flowchart in the frozen devbook parses into declared nodes and lays out", () => {
  let count = 0;
  for (const file of readdirSync(DEVBOOK, { recursive: true })) {
    if (!String(file).endsWith(".md")) continue;
    for (const b of diagramBlocksOf(readFileSync(new URL(String(file).replace(/\\/g, "/"), DEVBOOK), "utf8"))) {
      if (b.kind !== "flow") continue;
      count++;
      const flow = parseFlowchart(b.source);
      assert.deepEqual(flow.skipped, [], `${file}:${b.line}`);
      assert.ok(flow.nodes.length > 0, `${file}:${b.line}`);
      assert.equal(layoutGraph(flowGraph(flow)).boxes.length, flow.nodes.length, `${file}:${b.line}`);
    }
  }
  assert.ok(count > 0);
});

test("every node shape gives its label", () => {
  const source = [
    "flowchart LR", "a[Box]", "b(Round)", "c([Stadium])", "d[[Sub]]", "e[(Store)]", "f((Circle))", "g(((Double)))",
    "h{Choice?}", "i{{Hexagon}}", "j>Flag]", "k[/Lean/]", "l[\\Back\\]", "m[/Trap\\]", 'n["Quoted ] (x) --> y"]', "o", 'p@{ shape: doc, label: "Doc" }', "q[/api/items]",
  ].join("\n");
  assert.deepEqual(labels(source).map(([, l]) => l), [
    "Box", "Round", "Stadium", "Sub", "Store", "Circle", "Double", "Choice?", "Hexagon", "Flag", "Lean", "Back", "Trap", "Quoted ] (x) --> y", "o", "Doc", "/api/items"]);
});

test("a link's ends, words, line and heads", () => {
  const read = (l) => { const [x] = parseFlowchart(`graph TD\n${l}`).links; return [x.from, x.to, x.label, x.line, x.head]; };
  assert.deepEqual(read("A-->B"), ["A", "B", "", "solid", "end"]);
  assert.deepEqual(read("A---B"), ["A", "B", "", "solid", "none"]);
  assert.deepEqual(read("A -->|yes, go| B"), ["A", "B", "yes, go", "solid", "end"]);
  assert.deepEqual(read("A -- yes --> B"), ["A", "B", "yes", "solid", "end"]);
  assert.deepEqual(read("A -.-> B"), ["A", "B", "", "dotted", "end"]);
  assert.deepEqual(read("A -. maybe .-> B"), ["A", "B", "maybe", "dotted", "end"]);
  assert.deepEqual(read("A ==> B"), ["A", "B", "", "thick", "end"]);
  assert.deepEqual(read("A == must ==> B"), ["A", "B", "must", "thick", "end"]);
  assert.deepEqual(read("A <-->|both| B"), ["A", "B", "both", "solid", "both"]);
  assert.deepEqual(read('A -->|"one;<br/>two"| B'), ["A", "B", "one; two", "solid", "end"]);
  assert.deepEqual(read("my-node ----> other-node"), ["my-node", "other-node", "", "solid", "end"]);
  assert.deepEqual(read("A e1@--> B"), ["A", "B", "", "solid", "end"]);
});

test("a label over several lines, or holding ; or }, stays one label", () => {
  const one = (source) => { const f = parseFlowchart(`graph TD\n${source}`); assert.deepEqual(f.skipped, []); return [f.nodes.map((n) => n.label), f.links.map((l) => l.label)]; };
  assert.deepEqual(one('A["one\ntwo"] --> B'), [["one two", "B"], [""]]);
  assert.deepEqual(one('A@{\n shape: doc\n label: "Doc"\n}\nA --> B'), [["Doc", "B"], [""]]);
  assert.deepEqual(one('A@{ shape: rect, label: "GET /x/{id}" } --> B'), [["GET /x/{id}", "B"], [""]]);
  assert.deepEqual(one("A[a; b] --> B"), [["a; b", "B"], [""]]);
  assert.deepEqual(one("A -->|a; b| B"), [["A", "B"], ["a; b"]]);
  assert.deepEqual(one("A[#35;1 &amp; #quot;x#quot;] --> B; B --> C"), [['#1 & "x"', "B", "C"], ["", ""]]);
  assert.deepEqual(one("A e1@--> B\ne1@{ animate: true }"), [["A", "B"], [""]]);
  assert.equal(flowGraph(parseFlowchart('graph TD\nsubgraph S["Two\nlines"]\nA\nend')).nodes[0].stereotype, "Two lines");
});

test("a flowchart not read whole, empty or too large says why it is not drawn", () => {
  assert.equal(notDrawn(parseFlowchart("graph TD\nA --> B")), null);
  assert.match(notDrawn(parseFlowchart("graph TD\nA --> B\nA[open --> B")), /1 statement could not be read/);
  assert.match(notDrawn(parseFlowchart("graph TD")), /no node/);
  assert.match(notDrawn(parseFlowchart(`graph TD\n${Array.from({ length: 301 }, () => "A --> B").join("\n")}`)), /too large/);
});

test("chains, & and ; make every link; an invisible link makes none", () => {
  assert.deepEqual(links("graph LR; A --> B --> C; C --> D"), [["A", "B", ""], ["B", "C", ""], ["C", "D", ""]]);
  assert.deepEqual(links("graph LR\nA & B --> C & D"), [["A", "C", ""], ["A", "D", ""], ["B", "C", ""], ["B", "D", ""]]);
  const flow = parseFlowchart("graph LR\nA ~~~ B");
  assert.deepEqual([flow.nodes.length, flow.links.length], [2, 0]);
});

test("front matter, comments, styling and directions are not nodes", () => {
  const source = "---\ntitle: T\n---\n%% note\nflowchart LR\n  direction TB\n  A:::hot --> B\n  classDef hot fill:#f00\n  class A,B hot\n  style A fill:#fff\n  linkStyle 0 stroke:red\n  click A \"https://x\"\n  accTitle: words\n  End[Last]";
  assert.deepEqual(labels(source), [["A", "A"], ["B", "B"], ["End", "Last"]]);
});

test("a node carries its innermost subgraph; a subgraph a link names is a dashed box", () => {
  const source = "flowchart TB\n U --> S\n subgraph S [Service]\n  subgraph \"Inner part\"\n   A[One]\n  end\n  B\n end\n subgraph Plain words\n  C\n end\n C --> A";
  const g = flowGraph(parseFlowchart(source));
  const by = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
  assert.equal(by.A.stereotype, "Inner part");
  assert.equal(by.B.stereotype, "Service");
  assert.equal(by.C.stereotype, "Plain words");
  assert.equal(by.U.stereotype, undefined);
  assert.deepEqual([by.S.title, by.S.border], ["Service", "dashed"]);
});

test("a long title wraps into its box's lines rather than being cut", () => {
  const long = "The quick brown fox jumps over the lazy dog and then over the river again";
  const [n] = flowGraph(parseFlowchart(`graph LR\nA["${long}"]`)).nodes;
  assert.equal([n.title, ...n.lines].join(" "), long);
  assert.ok([n.title, ...n.lines].every((l) => l.length <= 38));
});

test("the graph keeps a link's dashes and heads through the layout", () => {
  const d = layoutOf(layoutGraph(flowGraph(parseFlowchart("graph LR\nA <-.-> B\nB --- C\nC --> D"))));
  assert.deepEqual(d.connectors.map((c) => [Boolean(c.connector.dashed), Boolean(c.head), Boolean(c.tail)]), [[true, true, true], [false, false, false], [false, true, false]]);
  const [both] = d.connectors;
  assert.deepEqual([both.tail[0], both.head[0]], [both.route[0], both.route.at(-1)]);
});

test("steps are the links by name; a link the merge base lacks is changed, however it is spaced", () => {
  const block = { kind: "flow", source: "graph LR\nA[Alpha] -->|go| B\nB-->C" };
  assert.deepEqual(stepsOf(block).map((s) => [s.n, s.from, s.to, s.label]), [[1, "Alpha", "B", "go"], [2, "B", "C", ""]]);
  const base = "```mermaid\ngraph LR\nB   -->   C\nA --> B\n```\n";
  const changed = changedSteps(block, base);
  assert.deepEqual([...changed], [1]);
  assert.equal(flowGraph(parseFlowchart(block.source), { changed }).nodes.find((n) => n.id === "B").border, "teal");
});
