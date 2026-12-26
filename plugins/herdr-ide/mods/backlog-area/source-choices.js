// The person's sources as this window has them: read, changed from the Sources tab, and Backlog looked
// for until it is found. Free of herdr, whose functions it is given, so tests/source-choices.test.mjs
// runs it as it is. The kinds and the file's form are ./sources-settings.js's.

import { KINDS, SOURCES_CHANGED, choicesFrom, sourcesFrom, sourcesText } from "./sources-settings.js";

// How often Backlog is looked for while it is not set up.
export const CHECK_MS = 60_000;
// Every backlog-area copy has a timer of its own; a look this close to the last one is left out.
const SLACK_MS = 1_000;

export const NOT_FOUND = "Backlog was not found on this computer. What you have not chosen is off, and turns on once Backlog is set up.";

// The shared value a kind's mod publishes, cleared when the kind goes off so no badge outlives it.
const PUBLISHED = { questions: "backlog.needsYou", queue: "backlog.queue" };

export class SourceChoices {
  // read() answers the file's text or null; write(text, previous) rejects when the file no longer
  // holds `previous`; apply() brings the layout in line; failed(operation, error) reports a bug.
  constructor({ read, write, backlogSetUp, share, apply, failed = () => {}, now = Date.now }) {
    Object.assign(this, { read, write, backlogSetUp, share, apply, failed, now });
    this.text = null;
    this.choices = {};
    // Whether Backlog is set up, null until the first look. Once true it stays so in this window.
    this.setUp = null;
    // sourcesFrom's answer, null until the first read.
    this.all = null;
    this.lookedAt = 0;
    this.started = null;
  }

  // The first read, once however many copies ask. It applies nothing: the window's start does.
  start() {
    this.started ??= this.load();
    return this.started;
  }

  // On until the first read, as sources.js has it.
  on(kind) {
    return this.all?.[kind]?.value !== "off";
  }

  // The tab's rows; `unchosen` is a kind that is off only because Backlog was not found.
  rows() {
    return KINDS.map(({ id, label, note }) => {
      const { value, chosen } = this.all[id];
      return { id, label, note, value, unchosen: !chosen && value === "off" };
    });
  }

  // Reads the file, and looks for Backlog while it is not found. What differs from before is applied.
  async load() {
    let text = this.text;
    try {
      text = await this.read();
    } catch (e) {
      // Unreadable just now: what was last read stands.
      this.failed("read sources", e);
    }
    const found = await this.look();
    const first = this.all === null;
    const newlyFound = found && !this.setUp;
    this.text = text;
    this.setUp = found || this.setUp === true;
    const before = this.take(choicesFrom(text));
    if (!first && (newlyFound || KINDS.some(({ id }) => before[id].value !== this.all[id].value))) await this.announce(before);
  }

  // Looks again while Backlog is not set up, at most once in CHECK_MS, and turns on what was never
  // chosen once it is found.
  async check() {
    if (this.setUp !== false || this.now() - this.lookedAt < CHECK_MS - SLACK_MS) return;
    if (!(await this.look()) || this.setUp) return;
    this.setUp = true;
    await this.announce(this.take(this.choices));
  }

  // Keeps one kind's choice. Answers null, or what the tab says when it was not kept or not applied.
  async choose(kind, value) {
    if (this.choices[kind] === value) return null;
    const choices = { ...this.choices, [kind]: value };
    const text = sourcesText(choices);
    try {
      await this.write(text, this.text);
    } catch (e) {
      this.failed("keep sources", e);
      await this.load().catch((again) => this.failed("apply sources", again));
      return `Not kept: ${said(e)}. The settings were read again; try once more.`;
    }
    this.text = text;
    try {
      await this.announce(this.take(choices));
    } catch (e) {
      this.failed("apply sources", e);
      return `Kept, but not applied: ${said(e)}. It applies on the next start.`;
    }
    return null;
  }

  async look() {
    if (this.setUp) return true;
    this.lookedAt = this.now();
    return this.backlogSetUp();
  }

  // Takes the choices over and answers the sources as they were.
  take(choices) {
    const before = this.all;
    this.choices = choices;
    this.all = sourcesFrom(choices, this.setUp);
    return before;
  }

  // Tells the mods to read the file again, clears what a kind that went off had published, and
  // applies the layout.
  async announce(before) {
    this.share(SOURCES_CHANGED, { at: this.now() });
    for (const [kind, key] of Object.entries(PUBLISHED)) {
      if (before[kind].value === "backlog" && !this.on(kind)) this.share(key, null);
    }
    await this.apply();
  }
}

const said = (e) => String(e?.message ?? e);
