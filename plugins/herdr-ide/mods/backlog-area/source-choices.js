// The person's sources and started skills as this window has them: read, changed from the Sources tab,
// and Backlog looked for until it is found. Free of herdr, whose functions it is given, so
// tests/source-choices.test.mjs runs it as it is. The kinds, the jobs and the file's form are
// ./sources-settings.js's.

import { JOBS, KINDS, OFF, RETRY_MS, SOURCES_CHANGED, choicesFrom, isSkill, skillChoicesFrom, skillsFrom, sourcesFrom, sourcesText } from "./sources-settings.js";

// How often Backlog is looked for while it is not set up, the Sources tab's looks counted in.
export const CHECK_MS = 20_000;
// Every backlog-area copy has a timer of its own, which runs check() each RETRY_MS; a look or a retry
// this close to the last one is left out.
const SLACK_MS = 1_000;

export const NOT_FOUND = "Backlog was not found on this computer. What you have not chosen is off, and turns on once Backlog is set up.";
export const OWN_MANAGER = "The project manager is herdr's own.";

// What the pickup quotas say they limit; `setUp` is SourceChoices', false where Backlog was not found.
export const pickupHint = (setUp) => (setUp === false
  ? "How much an orchestrator may start and spend."
  : "How much herdr picks up from Backlog's queue. Backlog's own limits hold beside these; the stricter wins.");

// The shared value a kind's mod publishes, cleared when the kind goes off so no badge outlives it.
const PUBLISHED = { questions: "backlog.needsYou", queue: "backlog.queue" };

export class SourceChoices {
  // read() answers the file's text or null; write(text, previous) rejects when the file no longer
  // holds `previous`; apply() brings the layout in line; failed(operation, error) reports a bug.
  constructor({ read, write, backlogSetUp, share, apply, failed = () => {}, now = Date.now }) {
    Object.assign(this, { read, write, backlogSetUp, share, apply, failed, now });
    this.text = null;
    this.choices = {};
    this.skillChoices = {};
    // Whether Backlog is set up, null until the first look. Once true it stays so in this window.
    this.setUp = null;
    // sourcesFrom's answer, null until the first read.
    this.all = null;
    // skillsFrom's answer, null until the first read.
    this.skills = null;
    this.lookedAt = 0;
    this.started = null;
    // Whether the first reads failed, so nothing is known; and when the last read failed, else null.
    this.unread = false;
    this.failedAt = null;
  }

  // The first read, once however many copies ask. It applies nothing: the window's start does. When it
  // fails, `all` stays null, and the retry that reads the file applies it.
  start() {
    this.started ??= this.load();
    return this.started;
  }

  // On until the first read, as sources.js has it.
  on(kind) {
    return this.all?.[kind]?.value !== "off";
  }

  // Whether what a kind draws may show: never before the first read, so a kind set to Off is not
  // drawn for a moment as the window starts, and one that could not be read opens no empty page.
  shows(kind) {
    return this.all !== null && this.on(kind);
  }

  // The tab's rows; `unchosen` is a kind that is off only because Backlog was not found.
  rows() {
    return KINDS.map(({ id, label, note }) => {
      const { value, chosen } = this.all[id];
      return { id, label, note, value, unchosen: !chosen && value === "off" };
    });
  }

  // The tab's rows of the jobs; `unchosen` is a job on its starting value because Backlog was not found.
  skillRows() {
    return JOBS.map(({ id, label }) => {
      const { value, chosen } = this.skills[id];
      return { id, label, value, chosen, unchosen: !chosen && this.setUp === false };
    });
  }

  // What the tab opens with while Backlog is not found, else null.
  opening() {
    if (this.setUp !== false) return null;
    return this.skills.manager.chosen ? NOT_FOUND : `${NOT_FOUND} ${OWN_MANAGER}`;
  }

  // Reads the file, and looks for Backlog while it is not found. What differs from before is applied.
  // A file that cannot be read just now leaves what was last read, and check() reads it again.
  async load() {
    const had = this.text;
    let text = had;
    try {
      text = await this.read();
      this.failedAt = null;
    } catch (e) {
      this.failed("read sources", e);
      this.failedAt = this.now();
      this.unread = this.all === null;
      if (this.unread) return;
    }
    const found = await this.look();
    // A choice kept meanwhile is newer than what this read.
    if (this.text !== had) return;
    const first = this.all === null;
    const late = this.unread;
    this.unread = false;
    const newlyFound = found && !this.setUp;
    this.text = text;
    this.setUp = found || this.setUp === true;
    const skills = JSON.stringify(this.skills);
    const before = this.take(choicesFrom(text), skillChoicesFrom(text));
    if (first) {
      if (late) await this.apply();
      return;
    }
    if (newlyFound || KINDS.some(({ id }) => before[id].value !== this.all[id].value)) await this.announce(before);
    else if (JSON.stringify(this.skills) !== skills) this.tell();
  }

  // Reads the file again after a read that failed. Else looks again while Backlog is not set up, at most
  // once in CHECK_MS, and turns on what was never chosen once it is found.
  async check() {
    if (this.failedAt !== null) {
      if (this.now() - this.failedAt < RETRY_MS - SLACK_MS) return;
      // Another copy's timer finds a retry under way.
      this.failedAt = this.now();
      await this.load();
      return;
    }
    if (this.setUp !== false || this.now() - this.lookedAt < CHECK_MS - SLACK_MS) return;
    if (!(await this.look()) || this.setUp) return;
    this.setUp = true;
    await this.announce(this.take(this.choices, this.skillChoices));
  }

  // Keeps one kind's choice. Answers null, or what the tab says when it was not kept or not applied.
  async choose(kind, value) {
    if (this.choices[kind] === value) return null;
    return this.keep({ ...this.choices, [kind]: value }, this.skillChoices, (before) => this.announce(before));
  }

  // Keeps one job's skill or "off", or with null takes the job out of the file. Answers as choose does.
  async chooseSkill(job, value) {
    if (value !== null && value !== OFF && !isSkill(value)) {
      return `Not kept: "${value}" is not a skill's name. Use plugin:skill or a personal skill's name, in letters, digits, "-", "_" and ".", without a leading slash.`;
    }
    if ((this.skillChoices[job] ?? null) === value) return null;
    const skills = { ...this.skillChoices, [job]: value };
    if (value === null) delete skills[job];
    return this.keep(this.choices, skills, () => this.tell());
  }

  // Writes the choices, takes them over and has `apply` tell the mods.
  async keep(choices, skills, apply) {
    const text = sourcesText(choices, skills);
    try {
      await this.write(text, this.text);
    } catch (e) {
      this.failed("keep sources", e);
      await this.load().catch((again) => this.failed("apply sources", again));
      return `Not kept: ${said(e)}. The settings were read again; try once more.`;
    }
    this.text = text;
    try {
      await apply(this.take(choices, skills));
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
  take(choices, skills) {
    const before = this.all;
    this.choices = choices;
    this.skillChoices = skills;
    this.all = sourcesFrom(choices, this.setUp);
    this.skills = skillsFrom(skills, this.setUp);
    return before;
  }

  // Tells the mods to read the file again.
  tell() {
    this.share(SOURCES_CHANGED, { at: this.now() });
  }

  // Tells the mods, clears what a kind that went off had published, and applies the layout.
  async announce(before) {
    this.tell();
    for (const [kind, key] of Object.entries(PUBLISHED)) {
      if (before[kind].value === "backlog" && !this.on(kind)) this.share(key, null);
    }
    await this.apply();
  }
}

const said = (e) => String(e?.message ?? e);
