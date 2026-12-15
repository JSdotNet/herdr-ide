// node --test diagram-blocks.test.mjs — a chapter's Mermaid blocks: where they sit, sequence and
// state parsing, the sequence layout, the steps the branch changes, and the context's diagrams.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAWN, changedSteps, classGraph, clip, drawsBlock, contextDiagrams, contextOf, diagramBlocksOf, hasDrawnBlock, hasOwnView, kindOf, parseSequence, parseState, segmentsOf, sequenceLayout, stateGraph, stepsOf } from "./diagram-blocks.js";
import { layoutGraph } from "./diagram-layout.js";

const SEQ = [
  "sequenceDiagram",
  "    actor ME",
  "    participant App as Phone App",
  "    participant Outbox as SQLite Outbox",
  "    ME->>App: Capture (title)",
  "    App->>Outbox: INSERT outbox",
  "    App-->>ME: Row shown at once",
  "    loop Oldest entry first",
  "        Outbox->>+Sync: POST /api/sync/inbox",
  "        Sync-->>-Outbox: Capture",
  "        Outbox->>Outbox: DELETE entry",
  "    end",
  "    Note over App,Outbox: Five failures park the head entry",
].join("\n");

const STATE = [
  "stateDiagram-v2",
  "    [*] --> Queued: Capture written to the outbox",
  "    Queued --> Sending: Flush reaches it",
  "    Sending --> Backoff: No network",
  "    Backoff --> Sending: retry",
  "    state \"Set aside\" as Refused",
  "    Sending --> Refused",
  "    Sending --> Delivered: 201",
  "    Delivered : the service holds it",
  "    Delivered --> [*]",
].join("\n");

const chapter = (blocks) => ["# Runtime", "", "Intro words.", "", "## Capture", "", ...blocks.flatMap((b) => ["```mermaid", b, "```", "", "After."]), ""].join("\n");

test("kindOf reads a block's first statement", () => {
  assert.deepEqual(kindOf("sequenceDiagram\n A->>B: x"), { kind: "sequence", tag: "SEQ" });
  assert.deepEqual(kindOf("%% note\nstateDiagram-v2"), { kind: "state", tag: "STATE" });
  assert.deepEqual(kindOf("stateDiagram\n"), { kind: "state", tag: "STATE" });
  assert.deepEqual(kindOf("classDiagram"), { kind: "class", tag: "CLASS" });
  assert.deepEqual(kindOf("flowchart LR"), { kind: "flow", tag: "FLOW" });
  assert.deepEqual(kindOf("pie"), { kind: "other", tag: "MMD" });
  assert.ok(DRAWN.has("sequence") && DRAWN.has("state") && DRAWN.has("class") && !DRAWN.has("flow"));
  // A class diagram draws anywhere but in a model chapter, whose Model artboard draws it.
  assert.ok(drawsBlock("class") && !drawsBlock("class", { model: true }) && drawsBlock("state", { model: true }));
});

test("diagramBlocksOf finds each mermaid block with its offsets and section", () => {
  const md = chapter([SEQ, STATE]);
  const blocks = diagramBlocksOf(md);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].kind, "sequence");
  assert.equal(blocks[1].kind, "state");
  assert.equal(blocks[0].section.text, "Capture");
  assert.equal(blocks[0].source, SEQ);
  assert.ok(md.slice(blocks[0].start).startsWith("```mermaid"));
  assert.ok(md.slice(0, blocks[0].end).endsWith("```\n"));
  assert.equal(md.split("\n")[blocks[0].line - 1], "sequenceDiagram");
});

test("diagramBlocksOf skips a mermaid fence inside another fence and runs an unclosed block to the end", () => {
  const md = ["````markdown", "```mermaid", "sequenceDiagram", "```", "````", "", "```mermaid", "stateDiagram-v2", "  A --> B"].join("\n");
  const blocks = diagramBlocksOf(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].kind, "state");
  assert.equal(blocks[0].end, md.length);
});

test("diagramBlocksOf reads CRLF text", () => {
  const md = chapter([SEQ]).replace(/\n/g, "\r\n");
  const [b] = diagramBlocksOf(md);
  assert.equal(b.kind, "sequence");
  assert.ok(md.slice(b.start).startsWith("```mermaid"));
  assert.equal(parseSequence(b.source).messages.length, 6);
});

test("parseSequence reads participants, aliases, actors and messages, skipping fragments and notes", () => {
  const seq = parseSequence(SEQ);
  assert.deepEqual(seq.participants.map((p) => [p.id, p.name, p.actor]), [["ME", "ME", true], ["App", "Phone App", false], ["Outbox", "SQLite Outbox", false], ["Sync", "Sync", false]]);
  assert.equal(seq.messages.length, 6);
  const [first, , back, post, reply, self] = seq.messages;
  assert.deepEqual([first.n, first.from, first.to, first.label, first.dashed, first.head], [1, "ME", "App", "Capture (title)", false, "arrow"]);
  assert.equal(back.dashed, true);
  assert.equal(post.to, "Sync");
  assert.equal(reply.from, "Sync");
  assert.equal(self.self, true);
  assert.equal(self.text, "Outbox->>Outbox: DELETE entry");
});

test("parseSequence reads every arrow and a message with no label", () => {
  const seq = parseSequence("sequenceDiagram\nA->B: plain\nA-->B: dotted\nA-xB: cross\nA-)B: async\nB->>A");
  assert.deepEqual(seq.messages.map((m) => [m.head, m.dashed]), [["none", false], ["none", true], ["cross", false], ["open", false], ["arrow", false]]);
  assert.equal(seq.messages.at(-1).label, "");
  const both = parseSequence("sequenceDiagram\nA<<->>B: sync\nA<<-->>B: reply");
  assert.deepEqual(both.participants.map((p) => p.id), ["A", "B"]);
  assert.deepEqual(both.messages.map((m) => [m.head, m.dashed]), [["arrow", false], ["arrow", true]]);
});

test("a message with no label draws its number alone", () => {
  const l = sequenceLayout(parseSequence("sequenceDiagram\nA->>B\nA->>B: go"));
  assert.deepEqual(l.messages.map((m) => [m.label.text, m.label.words]), [["1", ""], ["2  go", "go"]]);
});

test("hasOwnView and hasDrawnBlock: records and the quality chapter keep their source", () => {
  assert.ok(hasOwnView(".devbook/arc42/adr/0038-x.md"));
  assert.ok(hasOwnView(".devbook/arc42/tdr/0001-x.md"));
  assert.ok(hasOwnView(".devbook/arc42/10-quality-requirements.md"));
  assert.ok(!hasOwnView(".devbook/arc42/06-runtime-view.md"));
  assert.ok(hasDrawnBlock(chapter([SEQ])));
  assert.ok(hasDrawnBlock("# A\n\n```mermaid\nclassDiagram\n```\n"));
  assert.ok(!hasDrawnBlock("# A\n\n```mermaid\nclassDiagram\n```\n", { model: true }));
  assert.ok(!hasDrawnBlock("# A\n\n```mermaid\nflowchart LR\n```\n"));
  const list = contextDiagrams([{ path: ".devbook/arc42/adr/0038-x.md", markdown: chapter([STATE]) }], ".devbook/arc42/06-runtime-view.md");
  assert.deepEqual(list.map((d) => [d.tag, d.drawn]), [["STATE", false]]);
});

test("parseState reads states, labels, descriptions and the one start and end", () => {
  const st = parseState(STATE);
  assert.deepEqual(st.states.map((s) => s.id), ["[*]start", "Queued", "Sending", "Backoff", "Refused", "Delivered", "[*]end"]);
  assert.equal(st.states.find((s) => s.id === "Refused").label, "Set aside");
  assert.deepEqual(st.states.find((s) => s.id === "Delivered").lines, ["the service holds it"]);
  assert.equal(st.transitions.length, 7);
  assert.deepEqual([st.transitions[0].from, st.transitions[0].to, st.transitions[0].label], ["[*]start", "Queued", "Capture written to the outbox"]);
  assert.equal(st.transitions.at(-1).to, "[*]end");
});

test("parseState reads through a composite state and a note block", () => {
  const st = parseState("stateDiagram-v2\n state Busy {\n  [*] --> Working\n  Working --> Waiting\n }\n note right of Busy\n  some words\n end note\n Busy --> [*]");
  assert.deepEqual(st.states.map((s) => s.id), ["Busy", "[*]start", "Working", "Waiting", "[*]end"]);
  assert.equal(st.transitions.length, 3);
});

test("stateGraph lays out with Start on top, numbered labels and a changed target in teal", () => {
  const parsed = parseState(STATE);
  const graph = stateGraph(parsed, { changed: new Set([3]) });
  assert.equal(graph.root, "[*]start");
  assert.equal(graph.nodes.find((n) => n.id === "Backoff").border, "teal");
  assert.equal(graph.nodes.find((n) => n.id === "Queued").border, undefined);
  assert.equal(graph.nodes.find((n) => n.id === "[*]start").border, "dashed");
  assert.equal(graph.edges[0].label, "1  Capture written to the outbox");
  assert.equal(graph.edges[4].label, "5");
  const laid = layoutGraph(graph);
  assert.equal(laid.ranks[0][0], "[*]start");
  assert.equal(laid.connectors.length, parsed.transitions.length);
});

test("sequenceLayout puts lanes left to right, rows top to bottom, labels above their line", () => {
  const seq = parseSequence(SEQ);
  const l = sequenceLayout(seq, { changed: new Set([2]) });
  assert.equal(l.lanes.length, 4);
  for (let i = 1; i < l.lanes.length; i++) {
    assert.ok(l.lanes[i].cx > l.lanes[i - 1].cx);
    assert.ok(l.lanes[i].x >= l.lanes[i - 1].x + l.lanes[i - 1].w, "headers do not overlap");
  }
  for (let i = 1; i < l.messages.length; i++) assert.ok(l.messages[i].y > l.messages[i - 1].y);
  const [first, second, back] = l.messages;
  assert.equal(first.dir, 1);
  assert.equal(back.dir, -1);
  assert.ok(first.label.y + first.label.w * 0 < first.y, "label above the line");
  assert.equal(second.teal, true);
  assert.equal(first.teal, false);
  for (const m of l.messages.filter((x) => !x.self)) {
    assert.ok(m.label.w <= Math.abs(m.x2 - m.x1), `label ${m.n} fits between its lanes`);
  }
  const self = l.messages.find((m) => m.self);
  assert.ok(self.label.x > self.x1, "a self-message's label sits right of its hook");
  assert.ok(l.width >= Math.max(...l.messages.map((m) => m.label.x + m.label.w)));
  assert.ok(l.lifeline.bottom > l.messages.at(-1).y);
  assert.ok(l.height > l.lifeline.bottom);
});

test("sequenceLayout clips a long label and leaves room for a self-message on the last lane", () => {
  const long = "x".repeat(120);
  const l = sequenceLayout(parseSequence(`sequenceDiagram\nA->>B: ${long}\nB->>B: ${long}`));
  assert.ok(l.messages[0].label.text.endsWith("…"));
  assert.equal(l.messages[0].label.full, long);
  assert.ok(l.width >= l.messages[1].label.x + l.messages[1].label.w);
  assert.equal(clip("short"), "short");
});

test("sequenceLayout of an empty diagram has no lane and no message", () => {
  const l = sequenceLayout(parseSequence("sequenceDiagram"));
  assert.deepEqual([l.lanes.length, l.messages.length], [0, 0]);
  assert.ok(l.height > 0);
});

test("stepsOf lists a sequence's messages and a state diagram's transitions with names", () => {
  const [seq, st] = diagramBlocksOf(chapter([SEQ, STATE]));
  const steps = stepsOf(seq);
  assert.deepEqual([steps[1].from, steps[1].to, steps[1].label], ["Phone App", "SQLite Outbox", "INSERT outbox"]);
  const transitions = stepsOf(st);
  assert.deepEqual([transitions[0].from, transitions[0].to], ["Start", "Queued"]);
  assert.deepEqual(stepsOf({ kind: "class", source: "classDiagram" }), []);
});

test("changedSteps: none on an unchanged chapter, all on a new one, else the lines the base lacks", () => {
  const [now] = diagramBlocksOf(chapter([SEQ.replace("INSERT outbox", "INSERT outbox row") + "\n    App->>ME: Done"]));
  assert.equal(changedSteps(now, undefined).size, 0);
  assert.equal(changedSteps(now, null).size, 7);
  assert.deepEqual([...changedSteps(now, chapter([SEQ]))], [2, 7]);
  // The same line in a block of another kind does not count.
  assert.equal(changedSteps(now, chapter([STATE])).size, 7);
});

test("contextOf is the domain context, else the devbook folder", () => {
  assert.equal(contextOf(".devbook/domain/task/domain.task.md"), ".devbook/domain/task/");
  assert.equal(contextOf(".devbook/domain/README.md"), ".devbook/domain/");
  assert.equal(contextOf(".devbook/arc42/06-runtime-view.md"), ".devbook/arc42/");
  assert.equal(contextOf(".devbook/arc42/adr/0038-x.md"), ".devbook/arc42/");
  assert.equal(contextOf(""), "");
});

test("contextDiagrams lists every block of the context's chapters with kind, name and chapter", () => {
  const files = [
    { path: ".devbook/arc42/06-runtime-view.md", markdown: chapter([SEQ, STATE]) },
    { path: ".devbook/arc42/05-building-block-view.md", markdown: "# B\n\n```mermaid\nclassDiagram\n```\n" },
    { path: ".devbook/arc42/08-model.md", markdown: "# M\n\n```meta\ntype: model\n```\n\n```mermaid\nclassDiagram\n```\n\n```mermaid\nflowchart LR\n```\n" },
    { path: ".devbook/domain/task/domain.task.md", markdown: chapter([STATE]) },
  ];
  const list = contextDiagrams(files, ".devbook/arc42/06-runtime-view.md");
  assert.deepEqual(list.map((d) => [d.tag, d.name, d.where, d.drawn]), [
    ["SEQ", "Capture", "06 runtime view", true],
    ["STATE", "Capture", "06 runtime view", true],
    ["CLASS", "B", "05 building block view", true],
    // A model chapter's class diagram is its Model artboard's: the row opens the chapter.
    ["CLASS", "M", "08 model", false],
    ["FLOW", "M", "08 model", false],
  ]);
});

test("a class diagram outside a model chapter: the Model artboard's graph and its relations as steps", () => {
  const source = [
    "classDiagram",
    "  class Order {",
    "    <<Aggregate Root>>",
    "    +Guid id",
    "  }",
    "  class Line",
    "  <<Entity>> Line",
    "  Order \"1\" *-- \"1..*\" Line : contains",
    "  Order --> Customer",
  ].join("\n");
  const g = classGraph(source);
  assert.deepEqual(g.nodes.map((n) => [n.id, n.border]), [["Order", "accent"], ["Line", "solid"], ["Customer", "dashed"]]);
  assert.equal(g.root, "Order");
  const laid = layoutGraph(g);
  assert.equal(laid.boxes.length, 3);
  const block = { kind: "class", source };
  assert.deepEqual(stepsOf(block).map((s) => [s.n, s.from, s.to, s.label]), [[1, "Order", "Line", "1..*  contains"], [2, "Order", "Customer", "association"]]);
  // A relation the merge-base copy has, written the other way round, is not changed; a new one is.
  const base = "# A\n\n```mermaid\nclassDiagram\n  Line \"1..*\" --* \"1\" Order : contains\n```\n";
  assert.deepEqual([...changedSteps(block, base)], [2]);
  assert.deepEqual([...changedSteps(block, null)], [1, 2]);
  assert.equal(changedSteps(block, undefined).size, 0);
});

test("segmentsOf splits the body at drawn blocks; a model chapter keeps its class block in its text", () => {
  const body = chapter([SEQ]) + "\n```mermaid\nclassDiagram\n```\n";
  assert.deepEqual(segmentsOf(body).map((s) => s.kind), ["text", "diagram", "text", "diagram"]);
  const segs = segmentsOf(body, undefined, { model: true });
  assert.deepEqual(segs.map((s) => s.kind), ["text", "diagram", "text"]);
  assert.equal(segs[0].start, 0);
  assert.equal(segs[0].end, segs[1].block.start);
  assert.equal(segs[2].start, segs[1].block.end);
  assert.ok(body.slice(segs[2].start, segs[2].end).includes("classDiagram"));
  assert.deepEqual(segmentsOf("```mermaid\nsequenceDiagram\n```").map((s) => s.kind), ["diagram"]);
});

test("the runtime view's real blocks parse", async () => {
  const { readFile } = await import("node:fs/promises");
  const md = await readFile(new URL("../../../../.devbook/arc42/06-runtime-view.md", import.meta.url), "utf8").catch(() => null);
  if (md === null) return;
  const blocks = diagramBlocksOf(md).filter((b) => DRAWN.has(b.kind));
  assert.ok(blocks.length >= 5);
  for (const b of blocks) {
    if (b.kind === "class") {
      layoutGraph(classGraph(b.source));
      continue;
    }
    assert.ok(stepsOf(b).length > 0, `block ${b.index} under ${b.section?.text} has steps`);
    if (b.kind === "sequence") sequenceLayout(parseSequence(b.source));
    else layoutGraph(stateGraph(parseState(b.source)));
  }
});

test("kindOf skips the front matter a block opens with", () => {
  assert.deepEqual(kindOf("---\ntitle: Checkout\n---\nsequenceDiagram\n A->>B: x"), { kind: "sequence", tag: "SEQ" });
  assert.deepEqual(kindOf("\n---\nconfig:\n  theme: dark\n---\n%% note\nstateDiagram-v2"), { kind: "state", tag: "STATE" });
  assert.deepEqual(kindOf("---\ntitle: unclosed\nsequenceDiagram"), { kind: "other", tag: "MMD" });
});
