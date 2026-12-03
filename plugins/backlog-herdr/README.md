# backlog-herdr

The herdr half of the Backlog tooling. Install it under herdr beside
[`backlog-tools`](../backlog-tools/README.md), the shared plugin, which it declares as a
dependency; Claude Desktop installs [`backlog-desktop`](../backlog-desktop/README.md) instead.

It is empty for now: no skill, hook or resource. It is the home of the parts that only work in
herdr — the herdr side of the session-host port local ADR 0038 names — so a herdr counterpart of
`backlog-desktop`'s `execute-plan` or `dispatch-sessions` lands here, never in `backlog-tools`.

`docs/rehearsal.md` records how herdr behaves on Windows when it drives a Claude Code session,
and `docs/herdr-reference/` the command list and API schema of the herdr versions it was
measured against.

The plugin ships both manifests: `.claude-plugin/plugin.json` for Claude Code, carrying the
dependency on `backlog-tools`, and `.github/plugin/plugin.json` for GitHub Copilot.

## Install

Under herdr, inside a session started at the repository root, after `backlog-tools`:

```
/plugin marketplace add .
/plugin install backlog-herdr@jsdotnet-backlog
```

Not in Claude Desktop: there, install `backlog-desktop`.

## Pinned mods and layouts

`mods.lock.json` lists every herdr mod and layout the Backlog IDE window uses, each pinned so an
upstream change never lands unseen. herdr has no mod installer: the person's `install-herdr.ps1`
reads this file, copies each entry into `~/.config/herdr-app`, replacing only what the file
names, and runs `herdr-app check` on every mod. Adding or moving a pin is a change to this file.

The file is a JSON list, empty until the first mod lands. Each entry:

| Field | Holds |
| --- | --- |
| `kind` | `mod` (a folder, installed as `mods/<name>/`) or `layout` (a `.json` file, installed as `layouts/<name>.json`) |
| `name` | the folder or file name it is installed under — a plain name, unique per kind |
| `source` | `github:<owner>/<repo>` for a gallery mod, or `local:<path>` for one of ours, relative to this folder |
| `path` | `github` only: the mod's folder or the layout's file inside that repository |
| `commit` | `github` only: the full 40-character commit it is fetched at |

```json
[
  { "kind": "mod", "name": "git-diff", "source": "github:<owner>/<repo>", "path": "mods/git-diff", "commit": "<40-character sha>" },
  { "kind": "mod", "name": "backlog-queue", "source": "local:mods/backlog-queue" },
  { "kind": "layout", "name": "backlog", "source": "local:layouts/backlog.json" }
]
```

A layout's mods are entries of their own.
