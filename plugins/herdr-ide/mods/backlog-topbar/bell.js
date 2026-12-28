// The bell's poll without herdr: when it reads the open questions, which of them raise a toast, and
// what it publishes for the other mods. While `questions` is off it reads, raises and publishes
// nothing. main.js draws it; bell.test.mjs holds this.

import { fresh, publish, toast, unreachable } from "./needs-you.js";

// After a failure (the app closed, no grant) it backs off to this.
const RETRY_MS = 30_000;

// What the bar draws at its right, left to right; the bell only while `questions` is on.
export const actionsOf = (asks) => (asks ? ["bell", "stop"] : ["stop"]);

export class BellPoll {
  // `client` is ./sources.js BacklogClient. The rest is main.js's own: `published()` and
  // `share(value)` read and set backlog.needsYou, `raise(toast)` notifies, `names()` answers
  // { aliases, names } for publish, `setUp()` whether Backlog is set up, `report(operation, error)` takes a failure.
  constructor(client, { published, share, raise, names, setUp, report, now = Date.now }) {
    Object.assign(this, { client, published, share, raise, names, setUp, report, now });
    // Whether questions come from Backlog; false until the settings are read.
    this.asks = false;
    // Whether Backlog is set up, for what the bar says of it, and the settings' stamp it was looked up
    // for: finding Backlog later gives a new one. True until the first look.
    this.backlog = true;
    this.lookedFor = undefined;
    // Why the last read failed, for the bell's tooltip.
    this.error = null;
    this.signature = null;
    this.busy = false;
    this.nextAt = 0;
    // What an earlier run published was raised then: a reload does not raise it again.
    this.seen = new Set((published()?.questions ?? []).map((q) => q.id));
  }

  // One tick; `redraw` runs when the bar changes.
  async tick(redraw) {
    const was = this.asks;
    this.asks = await this.client.follows("questions");
    if (this.asks !== was) redraw();
    await this.look(redraw);
    if (!this.asks) return this.clear();
    if (this.busy || this.now() < this.nextAt) return;
    this.busy = true;
    try {
      const listed = await this.client.read("list_needs_you");
      const known = await this.names();
      // Null: questions went off during the read, and the next tick clears what was published.
      if (!listed || !(await this.client.follows("questions"))) return;
      const questions = listed.questions ?? [];
      for (const q of fresh(questions, this.seen)) this.raise(toast(q));
      this.apply(publish(questions, null, known), null, redraw);
    } catch (e) {
      this.report("read questions", e);
      this.client.forget();
      this.nextAt = this.now() + RETRY_MS;
      this.apply(unreachable(this.published()), String(e?.message ?? e), redraw);
    } finally {
      this.busy = false;
    }
  }

  async look(redraw) {
    if (this.client.stamp === this.lookedFor) return;
    this.lookedFor = this.client.stamp;
    const was = this.backlog;
    this.backlog = await this.setUp();
    if (this.backlog !== was) redraw();
  }

  clear() {
    this.error = null;
    this.signature = null;
    this.nextAt = 0;
    if (this.published() != null) this.share(null);
  }

  apply(next, error, redraw) {
    this.error = error;
    const signature = JSON.stringify([next, error]);
    // Turning questions off in the settings empties what was published at once, before a tick sees it.
    if (signature === this.signature && this.published() != null) return;
    this.signature = signature;
    this.share(next);
    redraw();
  }
}
