// The questions the scout may not be able to answer, and which data would. The scout decides by them
// (./decide.mjs), and the Scout tab names the decision a request for insight waits on: mods/backlog-scout
// carries a copy, so this file is free of Node and herdr.

// How many days must hold counts before they answer a question.
export const ANSWER_DAYS = 7;

// The mods that fill the tool panes, each with its tabs' ids in layouts/ (tests/scout-insight.test.mjs
// holds the two equal).
export const TOOL_PANES = {
  "backlog-changes": ["changes"],
  "backlog-devbook": ["devbook"],
  "backlog-artifacts": ["artifacts"],
  "backlog-delivery": ["plan", "delivery"],
  "backlog-evidence": ["evidence"],
  "backlog-factory": ["factory"],
  "backlog-scout": ["scout"],
};
const paneTabs = (folder) => TOOL_PANES[/^plugins\/herdr-ide\/mods\/([^/]+)/.exec(folder)?.[1]] ?? null;

// The questions the scout asks of a repository's use, in the order it may ask for their data. A
// candidate of kind `decides` for which `tabsOf` answers waits until the source has data. A source that
// is already built names its `switch`; one that is not has `feature`, the smallest that would supply it.
export const QUESTIONS = [{
  id: "tool-panes",
  repository: "jsdotnet/herdr-ide",
  question: "Which tool panes does the person open?",
  decides: "folder",
  tabsOf: paneTabs,
  decision: "Whether to improve a tool pane, or to simplify or remove it",
  source: {
    name: "the usage counts of the IDE",
    leastData: `How often each tool pane is opened per day, for ${ANSWER_DAYS} days, on this machine only`,
    neverRecorded: "Session names, repositories, text and times of day",
    switch: "Count opened tool panes, in the Sources tab of the Backlog settings",
  },
}];

export const insightKey = (question) => `insight:${question.id}`;
export const stopKey = (question) => `data:${question.id}`;
export const questionOf = (key, questions = QUESTIONS) => questions.find((q) => key === insightKey(q) || key === stopKey(q)) ?? null;
export const questionsFor = (repository, questions = QUESTIONS) => questions.filter((q) => q.repository === repository.toLowerCase());

export const isInsightRequest = (stored) => stored.key.startsWith("insight:");
