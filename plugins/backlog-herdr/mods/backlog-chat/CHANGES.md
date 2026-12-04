# backlog-chat

Derived from the `claude-chat` mod of [Herdr Zoo](https://github.com/mysteriousHerb/herdr-zoo)
by Tian Zhao, at commit `b5f79d48858ac4c614b223052e876766c27a489a` (`mods/claude-chat/`), under
the MIT License. `LICENSE` and `NOTICE` here are that project's, unchanged. `commands.js` and
`question.js` are the original; the files below are new or modified.

It was copied to add Backlog's parts of the design's Chat artboard, not for Windows: the original
passed `herdr-app check` and opened on Windows (`../../docs/rehearsal.md`).

## Changes

| File | Change |
| --- | --- |
| `mod.json` | Titled "Backlog chat". |
| `main.js` | The chat settings popup opens `backlog-chat`. |
| `main.js` | It follows the session picked in the menu, herdr shared state `backlog.selected`, until focus moves to another tab; then the focused tab's Claude, as before. |
| `main.js` | The header shows Backlog's title for the session (`list_sessions`), its prefix (`RESEARCH`, `PLAN`, …) in the accent colour, and under it `Claude Code · <space> · <state>`; the terminal's address is gone. |
| `main.js` | A question Backlog holds for the session (`list_needs_you`, subject `sessions/session/<transcript id>`) shows above the box as the "Question for you" card, in place of the terminal's own prompt. Its answer goes through `answer_question`, so an answer given on the phone or in the Backlog app closes the card on the next read. Read about every 5 seconds (on the 2-second tick) while the chat shows, skipped while the bell's `backlog.needsYou` lists nothing for the session. |
| `backlog.js` | New: `backlog-queue`'s client for Backlog's listener under the Herdr mods grant, byte for byte. |
| `needs-you.js` | New: `backlog-notify`'s question logic, byte for byte; the card builds its `answer_question` call with it. |
| `session.js`, `session.test.mjs` | New: which session is followed, the title's prefix, the state word, and which questions are the session's (`node --test session.test.mjs`). |

The shared keys the original writes (`chat.look`, `chat.views`, `chat.flipped`, …) keep their
names, so a person moving from `claude-chat` keeps their chat settings. Run one of the two, not
both.
