// The Queue without herdr: what is read from Backlog for each kind of data that is on, what a card is
// named while its kind is off, and which parts the pane draws. main.js draws them; queue.test.mjs
// holds this.

import { progressOf } from "./progress.js";

// Shown in the list: a request still on its way to a session.
const ACTIVE = new Set(["requested", "claimed", "started"]);

// What the pane holds with nothing read: before the first read, and while `queue` is off.
export const nothing = () => ({ requests: [], deliveries: [], paused: false, killSwitch: false, pausedRepositories: [], error: null });

// The parts the pane draws, top to bottom; none while `queue` is off.
export function partsOf(on, { killSwitch, pausedRepositories, paused }) {
  if (!on) return [];
  return [killSwitch && "kill-switch", pausedRepositories.length > 0 && "failed", "requests", "deliveries", paused && "paused", "footer"].filter(Boolean);
}

export class QueueReader {
  // `client` is ./sources.js BacklogClient; `report` takes (operation, error) for a name that could
  // not be read, which the next read tries again.
  constructor(client, report) {
    this.client = client;
    this.report = report;
    // An entry's title by its id, read once.
    this.titles = new Map();
    // A plan request's entries by its tag, read again every time; kept as last read when a read fails.
    this.plans = new Map();
    // A session's title in Backlog by its id, read once; null when Backlog does not list it.
    this.sessions = new Map();
  }

  // The queue, or null while `queue` is off, also when it went off during the read. The names of
  // entries, plans and sessions are read only for the kinds that are on.
  async read() {
    await this.forgetOff();
    if (!this.client.on("queue")) return null;
    const [queue, answers] = await Promise.all([this.client.read("list_session_requests"), this.client.read("list_deliveries")]);
    if (!queue || !answers) return null;
    const requests = (queue.requests ?? []).filter((r) => ACTIVE.has(r.state));
    const deliveries = answers.deliveries ?? [];
    if (this.client.on("entries")) {
      await this.readTitles(requests);
      await this.readPlans(requests);
    }
    if (this.client.on("sessions")) await this.readSessions(deliveries);
    await this.forgetOff();
    if (!this.client.on("queue")) return null;
    return {
      ...nothing(), requests, deliveries, paused: Boolean(queue.paused),
      killSwitch: Boolean(queue.killSwitch), pausedRepositories: queue.pausedRepositories ?? [],
    };
  }

  // One tick of the pane, also while Backlog does not answer and nothing is read: whether the queue is
  // on, and whether the pane is drawn again, because that changed from `was` or a name was dropped.
  async follow(was) {
    const on = await this.client.follows("queue");
    const dropped = await this.forgetOff();
    return { on, redraw: dropped || on !== was };
  }

  // Drops the names of each kind that is off, so the cards go by their ids. Answers whether any was held.
  async forgetOff() {
    const held = () => this.titles.size + this.plans.size + this.sessions.size;
    const before = held();
    if (!(await this.client.follows("entries"))) {
      this.titles.clear();
      this.plans.clear();
    }
    if (!(await this.client.follows("sessions"))) this.sessions.clear();
    return held() < before;
  }

  async readTitles(requests) {
    const unnamed = new Set(requests.filter((r) => r.kind === "entry" && r.entryId && !this.titles.has(r.entryId)).map((r) => r.entryId));
    // Together, so a listener that stops answering costs one time limit, not one per entry.
    await Promise.all([...unnamed].map(async (id) => {
      try {
        const item = await this.client.read("read_item", { id });
        if (item) this.titles.set(id, item.title ?? id);
      } catch (e) {
        this.report("read entry titles", e);
      }
    }));
  }

  async readPlans(requests) {
    const tags = new Set(requests.filter((r) => r.kind === "plan" && r.planTag).map((r) => r.planTag));
    for (const tag of this.plans.keys()) if (!tags.has(tag)) this.plans.delete(tag);
    await Promise.all([...tags].map(async (tag) => {
      try {
        const answer = await this.client.read("get_plan_items", { planId: tag });
        if (answer) this.plans.set(tag, answer.entries ?? []);
      } catch (e) {
        this.report("read plans", e);
      }
    }));
  }

  // From one list_sessions, read whenever a delivery names a session not seen yet.
  async readSessions(deliveries) {
    const unknown = deliveries.map((d) => d.sessionId).filter((id) => id && !this.sessions.has(id));
    if (unknown.length === 0) return;
    try {
      const listed = await this.client.read("list_sessions");
      if (!listed) return;
      for (const s of listed.sessions ?? []) if (s.title) this.sessions.set(s.id, s.title);
      for (const id of unknown) if (!this.sessions.has(id)) this.sessions.set(id, null);
    } catch (e) {
      this.report("read sessions", e);
    }
  }

  // A plan request goes by its tag, an entry request by its title, else its short id.
  title(r) {
    return r.kind === "plan" ? `Plan +${r.planTag}` : this.titles.get(r.entryId) ?? `Entry ${(r.entryId ?? "").slice(0, 8)}`;
  }

  // A plan request's progress (./progress.js), or null for no bar.
  progress(r) {
    const entries = r.kind === "plan" ? this.plans.get(r.planTag) : undefined;
    return entries ? progressOf({ entries }) : null;
  }

  // The session a delivery goes to: its title, else its short id.
  recipient(d) {
    return this.sessions.get(d.sessionId) ?? `session ${(d.sessionId ?? "").slice(0, 8)}`;
  }
}
