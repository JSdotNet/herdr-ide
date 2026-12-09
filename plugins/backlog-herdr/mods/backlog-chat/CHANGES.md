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
| `screen.js`, `screen.test.mjs` | New: cuts leaked mouse and focus reports from Claude's screen, and tells a prompt a shell drew over (Claude gone, Herdr still says blocked) from one Claude shows; the chat then offers no keys (`node --test screen.test.mjs`). |
| `session.js`, `session.test.mjs` | New: which session is followed, the title's prefix, the state word, and which questions are the session's (`node --test session.test.mjs`). |
| `main.js` | Restyled in Backlog's look from `backlog-theme.js` (`../../theme/`), a copy of which is new here: the chat's base colours come from its `palette()` whatever herdr theme is picked, so a chosen accent, background or text colour still overrides them; the words are in Inter, the header's title in Poppins at 14 px over a 12 px state line, and code, tool lines and the terminal screen in Fira Code instead of the terminal's font; the "Question for you" card sits on the needs-you tint with the stronger border on its choices and its input, as the design's Chat artboard draws it. |
| `main.js` | Its Chat / Terminal flip leaves the stack alone while a third view shows: the Backlog layout's `views` stack also holds the New session view (`backlog-sessions`). |
| `main.js` | Attachments: files dropped on the chat, files copied in Explorer and a clipboard image pasted show as chips over the box, each with its ×, and go as `[Image: …]` / `[File: …]` lines after the text, queued sends included. On Windows a pasted image is saved as `%TEMP%\backlog-herdr\<tab id>\paste-<n>.png` instead of pressing Claude's Alt+V, and a dev container gets every attachment, not only images, through `docker cp` (run without a shell) into `/tmp`. Off Windows a local Claude keeps its own paste key. |
| `attachments.js` | New: `backlog-sessions`' attachment logic, byte for byte (message lines, clipboard script, path quoting, the container copy). |
| `composer.js`, `composer.test.mjs` | New, and the canonical copy `backlog-sessions` copies byte for byte: the "/word" being typed (`slashAt`, `sameSlash`, moved out of `main.js` unchanged), the transcript's skill listing (`parseSkillListing`), the / menu's ranking (`matchSlash`), the "+" menu's items and its Plugins drill-in (`plusMenu`, `pluginRows`, `pluginSkills`), and what an insert does to the box (`insertAt`, `fileRef`) (`node --test composer.test.mjs`). |
| `skills.js`, `skills.test.mjs` | New, and the canonical copy `backlog-sessions` copies byte for byte: the skills Claude Code would offer in a folder, found on disk — each enabled plugin's (`installed_plugins.json` and the `enabledPlugins` of the user's, the folder's and its local settings) as `plugin:skill`, and the user's and the folder's own by bare name, leaving out `user-invocable: false` (`node --test skills.test.mjs`). |
| `main.js` | The / menu uses `composer.js`: it learns the skill listing's `- name` lines too, not only `- name: description` ones, so the plugin and project skills listed without a description (most of them) are offered; it ranks an exact name or the part after the colon first (`/catch-up` finds `backlog-tools:catch-up`), then names starting with what's typed, then the part after the colon starting with it, then names containing it; and it is no longer cut at 8: it shows 8 rows at a time and ↑ ↓ scroll through every match; when the matches shrink under the highlight (the listing arriving, a session switch) it moves to the last row, so Tab and Enter always act on a shown one. |
| `main.js` | The skills on disk for the session's folder (`skills.js`), read off the UI thread and kept per folder for a minute, give a listed skill with no description its own and stand in for the listing until the transcript has one; the listing's names win. Not read for a dev container's Claude, nor while `herdr-app check` loads the mod. |
| `main.js` | A "+" button left of the box opens a menu: Add files or photos (the file picker; each file goes in at the caret as an `@` reference, quoted when its path has a space, and dropped if another session is shown by the time the picker returns), Add folder (the folder picker, then `/add-dir <folder>` sent to Claude, which confirms in its terminal), Slash commands (puts a `/` at the caret and opens the / menu) and Plugins (each plugin with its skill count, then its skills, each list with a back row; a pick puts `/plugin:skill ` in the box). In a dev container session files and folder are off, their tooltip says why; the plugins there come from the skill listing. |
| `main.js`, `skills.js`, `agent-settings.js` | A session started under one of the Backlog agent settings' Claude accounts (its own `CLAUDE_CONFIG_DIR`) is found and read there: the running Claude's `sessions/<pid>.json`, its transcript, `history.jsonl`, its `settings.json` and its skills come from the account's folder, `~/.claude` still first. The accounts come from `agent-settings.js`, a byte copy of `backlog-agents`'s. |
| `main.js` | A delivery run's sub-agent card (type `delivery:flow-runner`) opens the Delivery tab of the tool panes instead of its conversation: it is clickable while the run works, before its transcript loads, reads `Delivery ›` with the tooltip "Open this run in the Delivery tab", and expands a collapsed tools column first. Where the tab cannot be shown — the tools column or the tab turned off in Layout settings, or another area full screen — it drills in as before. Every other card, and the running sub-agent chips over the box, a delivery run's included, still open the conversation. |
| `delivery-card.js`, `delivery-card.test.mjs` | New: which card is a delivery run's (`isDeliveryRun`) and the layout commands that show the Delivery tab, or none when it cannot be shown (`deliveryCommands`) (`node --test delivery-card.test.mjs`). |

The shared keys the original writes (`chat.look`, `chat.views`, `chat.flipped`, …) keep their
names, so a person moving from `claude-chat` keeps their chat settings. Run one of the two, not
both.
