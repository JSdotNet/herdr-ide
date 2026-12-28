# backlog-artifacts

Derived from the `file-editor` mod of [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools)
by Stefano Ginella, at commit `a611f0b01798670ec7ae0c05a61400e00b854ce9`
(`packages/file-editor/mods/file-editor/`), under the Apache License 2.0. `LICENSE` and `NOTICE`
here are that project's, unchanged.

File Editor is a whole editor; this mod takes its HTML preview alone — a still picture of a page's
first viewport, taken with the desktop's headless Chrome, shown as an image because herdr has no
web view — and puts it under the design's Artifacts tab.

## Changes

| File | Change |
| --- | --- |
| `html-preview.py` | The original, with one change, also noted in its header: `chrome()` also looks for Chrome, Chromium, Brave and Edge under `%PROGRAMFILES%`, `%PROGRAMFILES(X86)%` and `%LOCALAPPDATA%`, where Windows installs them off `PATH`. Before, a Windows desktop answered "Install Chrome or Chromium" with Chrome installed. |
| `main.js` | New. The Artifacts tab: the followed session's artifacts and the preview of the one picked. Its still is taken the way the original's `preview.js` `readTextPreview` takes one — `html-preview.py snapshot` into a folder of its own under the app's `data/`, a new folder per still so GPUI never reuses a texture — and drawn as the original's `previewContent` draws an HTML still: an `image` at the pane's width, scrolled. It snapshots the file on disk, so it passes `""` where the original passes an unsaved draft's `source.html`. Instead of the original's `prune()`, which removes a day-old preview folder, it removes every still folder an earlier run left when it starts, and a still once its session is no longer shown. A Claude Doc's Markdown is drawn as the original draws Markdown (`TextView.markdown`, raw HTML off). On Windows it runs `python`, not the Store's `python3` stub, and makes and removes the folder through `fs/promises` instead of `mktemp` and `rm`. |
| `artifacts.js`, `artifacts.test.mjs`, `mod.json` | New: the transcript fold and its tests, and the mod's manifest. |
| `main.js`, `backlog-theme.js` | Restyled in Backlog's look from `backlog-theme.js` (`../../theme/`), copied here: colours from its `palette()`, the pane on Backlog's background as the design's Artifacts artboard draws it, the picked artifact's title in Poppins, words in Inter, and its buttons from the theme's `button`. |
| `main.js`, `agent-settings.js` | A session's `sessions/<pid>.json` and transcript are looked for under every Claude account the Backlog agent settings list as well as `~/.claude` (`agent-settings.js`, a byte copy of `backlog-agents`'s). |
| `agent-settings.js`, `claude-files.js` | An account folder outside the home folder is read through `claude-files.js` (herdr lets a mod's `fs/promises` read only under home), so its sessions are found here as well. |
| `artifacts.js`, `main.js`, `tool-tabs.js`, `artifacts.test.mjs` | A question picked in Notifications with no live terminal (`backlog.selectedSession` `from: "notifications"`, `terminal: null`) is followed as nothing, not the focused agent (`followedAddress`). The tab tells the Tool panes header whether it has content — an artifact the transcript lists (`hasContent`), judged once the transcript is read to its end — in `backlog.toolContent`, through `tool-tabs.js`, new here: `backlog-area`'s, byte for byte (`tests/shared-copies.test.mjs`). |
| `main.js`, `artifacts.js` | A plan session lists its own artifacts and each entry's, grouped by entry, the plan's first: a backlog-desktop entry's sub-agent transcript (`subagents/agent-<id>.jsonl`, named by its `.meta.json` description), a backlog-herdr entry's child terminal's session. A project manager's tab says it publishes nothing itself. |
| `artifact-publish.js`, `artifacts.js`, `artifacts.test.mjs` | A page published with the artifacts connector (`publish_files` and its kin) is listed too, with a still of the `index.html` it sent. |

`edit.js`, `diff.js`, `remote.js`, `shortcut.js`, `fieldkeys.js`, `preview.js`, the original
`main.js` and `tabs.test.mjs` are not carried: the tab edits nothing, previews no remote file and
binds no key.
