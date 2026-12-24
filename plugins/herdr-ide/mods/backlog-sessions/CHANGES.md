# backlog-sessions

Backlog's own mod, except for the parts below, which come from the `claude-chat` mod of
[Herdr Zoo](https://github.com/mysteriousHerb/herdr-zoo) by Tian Zhao, at commit
`b5f79d48858ac4c614b223052e876766c27a489a` (`mods/claude-chat/`), under the MIT License, by way of
`../backlog-chat`. `LICENSE` and `NOTICE` here are that project's, unchanged, as `backlog-chat`
carries them.

## Derived from Herdr Zoo

| File | From | How |
| --- | --- | --- |
| `commands.js` | `claude-chat/commands.js` | The original, copied byte for byte from `../backlog-chat/commands.js` (`tests/shared-copies.test.mjs` holds the copy). |
| `composer.js` | `claude-chat/main.js` (`slashAt`, `sameSlash`) | Copied byte for byte from `../backlog-chat/composer.js`, which moved those two out of the original `main.js` unchanged; the rest of the file is Backlog's (`tests/shared-copies.test.mjs` holds the copy). |
| `view.js` | `claude-chat/main.js` (`caretAfter`, and the / menu's completion and keys) | The New session box's / menu: `caretAfter` is the original function; `complete` and `menuKey` follow `backlog-chat/main.js`'s, which follow the original's. |
| `models.js` | `claude-chat/main.js` (`MODELS`, `MODEL_LIST`) | Copied byte for byte from `../backlog-chat/models.js`, which moved those two out of its `main.js`; `modelName` is Backlog's (`tests/shared-copies.test.mjs` holds the copy). |

`skills.js` is copied byte for byte from `../backlog-chat/skills.js` too, but is Backlog's own
code, not Herdr Zoo's.

So are `voice.js` and `mic.svg`, the talk button's, from `../backlog-chat`.

`agent-settings.js`, a byte copy of `../backlog-agents/agent-settings.js`, is Backlog's own as well:
the Account chip starts a session under one of the Claude accounts it lists (`--config-dir`).
An account whose folder is outside the home folder is read through `claude-files.js`: herdr lets a
mod's `fs/promises` read only under home.
