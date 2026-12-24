# Notes left on this session in herdr

Read when a line typed into this session opens `A review note waits on`: the herdr IDE's Send to
session for a chapter or line note the person left on it, kept in `<appHome>/backlog/change-notes.json`
by `herdr-ide`'s `mods/backlog-changes/change-notes.mjs`. Handle it between ticks; it is no tick step.

1. Run the line's own `read` command, as typed. Its `note` is the person's: `kind` `chapter` is on
   `path` and, when `section` is set, the section `heading`; any other is on `path` line `line`.
   - `state` `resolved` → say so in one line and stop.
   - Send to session typed it into this terminal, so it is this session's even when its `session`
     is an earlier transcript; but `repository` set and not this one → say so, leave it open and stop.
2. Decide by its `body` what it asks:
   - **Answerable** — a question, or a remark settled by the entry, its plan, the goals or the
     chapters step 2 of `SKILL.md` reads: answer it in this turn's reply, quoting the line that
     settles it, then run the line's own `resolve` command. The script carries no reply, so the
     reply is the answer.
   - **Needs a change** — a chapter, code, entry or pull request to change, or anything you are
     unsure of: leave it open, never resolve it, and report it as
     `Note <id> needs a change: <chapter path> § <heading>, or the whole chapter (<line> for a
     line note) — <what it asks, in a few words>`, so the person routes it through the delivery
     gate.
3. Report it as the tick report does, per `backlog-tools/resources/skill-reply.md#report-shape`:
   answered and resolved, or open and needing a change.

Never run the script's `add` or `sent`, never edit `change-notes.json`, and never make the change
a note asks for: `SKILL.md`'s Boundaries hold for a note as for a question.
