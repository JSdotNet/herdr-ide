// The started skills as a mod follows them: the person's setting (./sources-settings.js), whether
// Backlog is set up, and whether each skill was found where it starts (./installed-plugins.js), read
// together so a row never shows a new name beside an old answer. Free of herdr, whose functions it is
// given, so tests/skills-setting.test.mjs runs it as it is. Copied into backlog-projects.

import { JOBS, RETRY_MS, skillChoicesFrom, skillsFrom } from "./sources-settings.js";

// How often everything is read again: a Claude folder outside home costs an exec per file.
export const CHECK_MS = 60_000;

const asText = (skills, found) => JSON.stringify([skills, [...found]]);

export class JobSkills {
  // read() answers the settings file's text or null; stamp() the stamp of its last change;
  // check(skills, held) the found skills as a Map, `held` being the last one; failed(operation, error)
  // reports a bug.
  constructor({ read, backlogSetUp, stamp, check, failed = () => {}, now = Date.now }) {
    Object.assign(this, { read, backlogSetUp, stamp, check, failed, now });
    // skillsFrom's answer, and check's. Until the first read nothing is found.
    this.skills = skillsFrom({}, false);
    this.found = new Map();
    this.choices = {};
    // Whether the last read of the settings file failed. Until one succeeds nobody knows which job is
    // off, so nothing is found and no job can start.
    this.unread = false;
    // Once Backlog is found it stays so in this window, as the Sources tab has it.
    this.setUp = false;
    this.readAt = null;
    this.readStamp = null;
    this.last = Promise.resolve(false);
  }

  due() {
    return this.readAt === null || (this.stamp() ?? null) !== this.readStamp || this.now() - this.readAt >= (this.unread ? RETRY_MS : CHECK_MS);
  }

  // Reads everything again when due or forced, after any read under way. Answers whether anything
  // changed; when nothing is due, settles once the read under way has.
  refresh(force = false) {
    if (!force && !this.due()) return this.last.then(() => false);
    this.readAt = this.now();
    this.readStamp = this.stamp() ?? null;
    this.last = this.last.then(() => this.readNow());
    return this.last;
  }

  async readNow() {
    try {
      this.choices = skillChoicesFrom(await this.read());
      this.unread = false;
    } catch (e) {
      // Unreadable just now: what was last read stands until the retry.
      this.failed("read started skills", e);
      this.unread = true;
      return false;
    }
    try {
      if (!this.setUp && !JOBS.every(({ id }) => Object.hasOwn(this.choices, id))) this.setUp = await this.backlogSetUp();
      const skills = skillsFrom(this.choices, this.setUp);
      const found = await this.check(skills, this.found);
      const changed = asText(skills, found) !== asText(this.skills, this.found);
      Object.assign(this, { skills, found });
      return changed;
    } catch (e) {
      this.failed("read started skills", e);
      return false;
    }
  }
}
