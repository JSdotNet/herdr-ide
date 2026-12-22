// A delivery run's stages, without herdr: the approval question's body lists them in one
// `run-stages` fence, a line per stage — Name · done|skipped|blocked: output — which Backlog's
// ValidationQuestions.cs writes and its desktop and phone cards read (RunStagesFence.cs). These
// cut the fence out of the body, so main.js draws it as steps between the Markdown around it, and
// hold which steps are open; stages.test.mjs holds this, and tests/backlog-contract.test.mjs holds
// LANGUAGE and NO_EVIDENCE to Backlog's source while it is beside the plugin.

export const LANGUAGE = "run-stages";

// What a stage that sent no output says instead (RunStagesFence.NoEvidence).
export const NO_EVIDENCE = "No evidence was reported.";

const FENCE = /^```run-stages[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/m;
const LINE = /^(.+?) · (done|skipped|blocked): (.+)$/;
const WORDS = Object.freeze({ done: "Done", skipped: "Skipped", blocked: "Blocked" });

// The stages in a fence's text, in the order written; [] when it holds none or one line that is
// not a stage, so the caller shows the text as written and nothing is lost.
export function parseStages(text) {
  const lines = String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const stages = [];
  for (const line of lines) {
    const m = LINE.exec(line);
    if (!m) return [];
    stages.push({ name: m[1], status: m[2], word: WORDS[m[2]], output: m[3] });
  }
  return stages;
}

// The body around its stages: { before, stages, after }. With no fence, or one that does not
// parse, `before` is the whole body and there are no stages.
export function splitBody(body) {
  const text = String(body ?? "").trim();
  const m = FENCE.exec(text);
  const stages = m ? parseStages(m[1]) : [];
  if (stages.length === 0) return { before: text, stages: [], after: "" };
  return { before: text.slice(0, m.index).trim(), stages, after: text.slice(m.index + m[0].length).trim() };
}

// The steps open before the person presses one: a stage that stopped, or that left no evidence.
export function openAtFirst(stages) {
  return stages.flatMap((s, i) => (s.status === "blocked" || s.output === NO_EVIDENCE ? [i] : []));
}

// The steps open once step `i` is pressed, in stage order.
export function toggled(open, i) {
  return open.includes(i) ? open.filter((o) => o !== i) : [...open, i].sort((a, b) => a - b);
}
