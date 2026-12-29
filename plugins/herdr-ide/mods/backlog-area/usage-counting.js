// How often each Tool panes tab is opened, counted per day on this machine only, while the person has
// it on. Free of herdr, whose functions it is given, so usage-counting.test.mjs runs it as it is.
// See .devbook/architecture/adr/0007-backlog-as-a-setting.md#why.

// How long a tab must stay shown before it counts.
export const OPEN_MS = 5_000;
// The header looks every second. After a longer gap (a computer asleep, another layout) nobody knows
// what was shown meanwhile, so the wait starts over.
const GAP_MS = 3_000;
const KEEP_DAYS = 90;
const DAY_MS = 86_400_000;
const VERSION = 1;

const folderOf = (appHome) => `${appHome}/herdr-ide`;
export const countingPath = (appHome) => `${folderOf(appHome)}/usage-counting.json`;
export const usageFolder = (appHome) => `${folderOf(appHome)}/usage`;

const parsed = (text) => {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
};

// Whether the switch's file says on. No file, or any other text, is off.
export const isCounting = (text) => parsed(text)?.mode === "on";
export const countingText = (on) => `${JSON.stringify({ mode: on ? "on" : "off" })}\n`;

// The UTC day a time falls on, as yyyy-mm-dd.
export const dayOf = (at) => new Date(at).toISOString().slice(0, 10);

// A day's file with one more opening of `tab`, or null for a file of another version, which stays as
// it is. A file that cannot be parsed starts anew, and a count in it that is no count is dropped.
export function withOpened(text, tab) {
  const was = parsed(text);
  if (was?.version !== undefined && was.version !== VERSION) return null;
  const counts = Object.entries(was?.toolTabs ?? {}).filter(([, n]) => Number.isSafeInteger(n) && n > 0);
  const toolTabs = Object.fromEntries(counts);
  toolTabs[tab] = (toolTabs[tab] ?? 0) + 1;
  return `${JSON.stringify({ version: VERSION, toolTabs })}\n`;
}

// The day files among `names` that are more than KEEP_DAYS days old at `at`.
export function expired(names, at) {
  const oldest = dayOf(at - KEEP_DAYS * DAY_MS);
  return names.filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name) && name.slice(0, 10) < oldest);
}

// Which tab counts as opened, from one look a second at the Tool panes.
export class OpenedTabs {
  constructor() {
    this.tab = null;
    // Whether the header, not the person, selected `tab`; and the tab it selected since the last look.
    this.byHeader = false;
    this.selected = null;
    // When `tab` was first seen shown without a break, else null; and when the last look was.
    this.since = null;
    this.lookedAt = null;
    // The tab that counted last, until another one is shown.
    this.counted = null;
  }

  // The header selected this tab itself: to warm it, or because the active one has no content.
  headerSelected(tab) {
    this.selected = tab;
  }

  // `tab`: the stack's active tab. `shown`: the Tool panes are open and draw it. `active`: herdr is
  // the active app. Answers the tab that counts as opened now, else null.
  look({ tab, shown, active }, at) {
    if (tab !== this.tab) {
      this.tab = tab;
      this.byHeader = tab === this.selected;
      this.since = null;
    }
    this.selected = null;
    if (this.lookedAt !== null && at - this.lookedAt > GAP_MS) this.since = null;
    this.lookedAt = at;
    if (shown && this.counted !== tab) this.counted = null;
    if (!shown || !active) {
      this.since = null;
      return null;
    }
    this.since ??= at;
    if (this.byHeader || this.counted === tab || at - this.since < OPEN_MS) return null;
    this.counted = tab;
    return tab;
  }
}

export class UsageCounting {
  // read(path) answers a file's text or null; write(path, text, previous) makes the folder and rejects
  // when the file no longer holds `previous`; list(folder) and remove(path) are the day files';
  // failed(operation, error) reports a bug.
  constructor({ appHome, read, write, list, remove, failed = () => {}, now = Date.now }) {
    Object.assign(this, { appHome, read, write, list, remove, failed, now });
    this.tabs = new OpenedTabs();
  }

  folder() {
    return usageFolder(this.appHome());
  }

  headerSelected(tab) {
    this.tabs.headerSelected(tab);
  }

  // One look at the Tool panes. The rule runs on while the switch is off, so a tab opened before the
  // person turns it on does not count.
  async look(seen) {
    const at = this.now();
    const tab = this.tabs.look(seen, at);
    if (tab !== null) await this.count(tab, at);
  }

  // The switch is read for each count, so a change counts at once, also one made in the file by hand.
  // A failure loses the count and is never shown.
  async count(tab, at) {
    try {
      if (!(await this.on())) return;
      const path = `${this.folder()}/${dayOf(at)}.json`;
      const was = await this.read(path);
      const text = withOpened(was, tab);
      if (text !== null) await this.write(path, text, was);
      for (const name of expired(await this.list(this.folder()), at)) await this.remove(`${this.folder()}/${name}`);
    } catch (e) {
      this.failed("count tool pane", e);
    }
  }

  async on() {
    return isCounting(await this.read(countingPath(this.appHome())));
  }

  // Keeps the switch; rejects when it could not be written.
  async turn(on) {
    const path = countingPath(this.appHome());
    await this.write(path, countingText(on), await this.read(path));
  }
}
