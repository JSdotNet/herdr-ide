// What the transcripts of the sessions open in herdr say, for "This session" and the Building state:
// each session's Claude id and its facts (./session-list.js), folded a new part at a time. No herdr
// import: the lookups are passed in, so node --test drives it with fakes.

import { isOpenEntry } from "./delivery-state.js";
import { emptySessionFacts, entryOf, foldSessionText } from "./session-list.js";

// A terminal's Claude session is looked up again this often: /clear starts a new transcript.
const LOCATE_MS = 60_000;
// At most this much of a transcript is decoded per read; a long one catches up over a few reads.
const CHUNK = 4 * 1024 * 1024;
// Folded this much at a time, `pause` awaited between: herdr stops a script turn that runs too long.
const SLICE = 256 * 1024;

export class SessionFacts {
  // `io` is { sessionIdOf(terminal), transcriptOf(sessionId, cwd), transcriptAfter(file, pos, max), now() }.
  constructor(io) {
    this.io = { now: Date.now, ...io };
    this.held = new Map(); // terminal address → its state
  }

  // A session's state after one more read: { address, sessionId, facts, behind, readAt, … }, `behind`
  // while its transcript has more to read. `sessionId` is null while no Claude session is found.
  // `pause()` ends the script turn between slices of the fold.
  async read(terminal, cwd, pause = () => Promise.resolve()) {
    const { address } = terminal;
    const s = this.held.get(address) ?? { address, sessionId: null, locatedAt: 0, file: null, pos: 0, behind: false, facts: emptySessionFacts() };
    this.held.set(address, s);
    s.readAt = this.io.now();
    // herdr's label names a new conversation at once; else the process tree is asked again now and then.
    const label = terminal.labels?.["claude.session"];
    const relabelled = typeof label === "string" && label.toLowerCase() !== s.sessionId;
    if (!s.sessionId || relabelled || s.readAt - s.locatedAt > LOCATE_MS) {
      const id = await this.io.sessionIdOf(terminal).catch(() => null);
      s.locatedAt = s.readAt;
      if (id !== s.sessionId) Object.assign(s, { sessionId: id, file: null, pos: 0, behind: false, facts: emptySessionFacts() });
    }
    if (!s.sessionId) return s;
    if (!s.file) s.file = await this.io.transcriptOf(s.sessionId, cwd).catch(() => null);
    if (!s.file) return s;
    // A part that is not UTF-8 is skipped rather than read again forever (./claude-files.js).
    let got = await this.io.transcriptAfter(s.file, s.pos, CHUNK);
    if (got?.text === null) {
      Object.assign(s, { pos: 0, facts: emptySessionFacts() });
      got = await this.io.transcriptAfter(s.file, 0, CHUNK);
    }
    if (!got) return s;
    for (let at = 0; at < (got.text?.length ?? 0);) {
      // A slice ends at a line's end, so no line is split.
      const cut = got.text.indexOf("\n", Math.min(at + SLICE, got.text.length - 1));
      const end = cut < 0 ? got.text.length : cut + 1;
      foldSessionText(s.facts, got.text.slice(at, end));
      at = end;
      if (at < got.text.length) await pause();
    }
    s.pos = got.end;
    s.behind = got.more;
    return s;
  }

  // Whether a session has a part unread, or was last read longer than `ms` ago.
  due(address, ms) {
    const s = this.held.get(address);
    return !s || s.behind || this.io.now() - s.readAt > ms;
  }

  // Forgets every session not among `addresses`.
  keep(addresses) {
    for (const address of this.held.keys()) if (!addresses.has(address)) this.held.delete(address);
  }

  // The open entries the sessions at `addresses` work on, each once, by id. Two sessions on one
  // entry: what either transcript says of it, and closed when either saw it closed.
  entries(addresses) {
    const found = new Map();
    for (const address of addresses) {
      const entry = entryOf(this.held.get(address)?.facts);
      if (!entry) continue;
      const known = found.get(entry.id);
      found.set(entry.id, known ? {
        ...known,
        title: known.title ?? entry.title,
        status: isOpenEntry(known) ? entry.status ?? known.status : known.status,
        devbookReferences: known.devbookReferences.length ? known.devbookReferences : entry.devbookReferences,
      } : entry);
    }
    return [...found.values()].filter(isOpenEntry).sort((a, b) => a.id.localeCompare(b.id));
  }
}
