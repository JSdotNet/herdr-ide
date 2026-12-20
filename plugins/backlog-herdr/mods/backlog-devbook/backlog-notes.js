// The Devbook tab's one tie to the Backlog app: the notes it keeps on default-branch chapters, and
// whether the app is set up, for the links that open it. Every call to Backlog the mod makes is here;
// the chapters, states and entries come from git and the sessions. main.js asks for notes beside its
// reads and never waits on them, so the tab is whole when Backlog does not answer. A read fails
// after CALL_MS; a post is never cut off (./devbook.js WRITES). No herdr import: the client and the
// clock are passed in.

import { WRITES, timedClient } from "./devbook.js";

const CALL_MS = 20_000;

export class DevbookNotes {
  // `client` is a BacklogClient; `sleep(ms)` resolves after ms.
  constructor(client, sleep) {
    this.client = client;
    this.backlog = timedClient(client, CALL_MS, WRITES, sleep);
  }

  // The same notes, each read cut off on `sleep`'s clock: a herdr spawn's own, which lives as long
  // as the calls it makes.
  timedBy(sleep) {
    const notes = Object.create(this);
    notes.backlog = timedClient(this.client, CALL_MS, WRITES, sleep);
    return notes;
  }

  // One call; a failure makes the next one look the app up again, since it may have restarted.
  async call(name, args) {
    try {
      return await this.backlog.call(name, args);
    } catch (e) {
      this.backlog.forget();
      throw e;
    }
  }

  // Each chapter's open-note count and whether the repository is archived, as devbook_list_chapters
  // answers them: devbookOf's `notes`.
  counts(repository) {
    return this.call("devbook_list_chapters", { repository });
  }

  // The notes on one chapter.
  async on(repository, address) {
    const answer = await this.call("devbook_list_notes", { repository, address });
    return Array.isArray(answer?.notes) ? answer.notes : [];
  }

  // The chapter paths one of `posted` ([{ id, address }], a session's notes) is still open on.
  async openOf(repository, posted) {
    const mine = (posted ?? []).filter((n) => n?.id && n?.address);
    const ids = new Set(mine.map((n) => n.id));
    const chapters = [...new Set(mine.map((n) => String(n.address).split("#")[0]))];
    const open = await Promise.all(chapters.map(async (path) =>
      ((await this.on(repository, path)).some((n) => ids.has(n.id) && n.status === "open") ? path : null)));
    return open.filter(Boolean);
  }

  // Posts a comment for the session, if one is known; answers devbook_post_note's reply.
  post({ repository, address, body, sessionId }) {
    return this.call("devbook_post_note", { repository, address, body, kind: "comment", ...(sessionId ? { sessionId } : {}) });
  }

  // Whether the Backlog app is set up on this PC, running or not: its settings carry the mods' grant.
  appSetUp() {
    return this.client.locate().then((found) => found.length > 0, () => false);
  }
}
