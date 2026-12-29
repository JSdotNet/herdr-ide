---
name: session-host
description: "Answers devbook.session-host@1 for herdr: starts, lists, reads, messages and waits for the sessions of a plan run, each in a herdr tab and worktree of its own, titles this session, and shows the plan in the herdr IDE. For a skill that runs a plan of work, such as execute-plan, when it looks for its session host; it applies only in a herdr terminal and says so elsewhere. DO NOT USE FOR: starting a session a person asks for."
---

# herdr as the session host

This is the bridge for `devbook.session-host@1`. `node assets/host-call.mjs <operation>` — call it by its absolute path, from this skill's folder — does every operation and prints JSON. Run it in the repository's checkout, in this session's own terminal.

**First, once per run:** `running`. `{"running": false, "why": …}` → herdr is not this session's host: use nothing else here, and go on to the caller's next answer, as if this skill were not in the list. Name `why` in the report.

| Operation | Call | What comes back |
| --- | --- | --- |
| `start` | `start @<title file> @<brief file> [--branch <branch>] [--cut-from <ref>]` | `id`, the session id, and `folder`, its worktree, already on `--branch` |
| `list` | `list` | One object per session: `id`, `title`, `worktree`, `state`, with `error` on `failed` and `waitsOn` on `waiting-on-person` |
| `read` | `read <id>` | `text`, whole. `from` `screen` → its transcript was not found, and `text` is what its tab shows |
| `message` | `message <id> @<text file>` | `delivered`, or `error`. herdr refuses a session that shows a question: that one waits for the person |
| `wait` | `wait <seconds>` | Per [Waiting](#waiting) |
| `title` | `title @<title file>` | `titled`; `false` is declined |
| `start-elsewhere` | `start-elsewhere <folder> @<title file> @<brief file>` | `id`. The session opens in a tab beside this one, and is in neither `list` nor `wait` |
| `publish` | `publish @<plan.json>` | `path`. Per [The plan](#the-plan) |

Write a title, a brief or a message to a file and pass it as `@<file>`, so that no shell changes it. Keep these files out of the checkout.

## Refusals

- `{"refused": "failed", "error": …}` → `failed`, with that error. Nothing was started, and a worktree made for it is gone again.
- The start command itself is refused, by the person or by this session's permissions → `not-allowed`. Do not start it another way than the contract gives.

`state` is already one of the contract's. Any other call that went wrong prints `error` and exits 1.

## Waiting

Run `wait <seconds>` as a background command, with the interval of your own wake-up in seconds, and end the turn. Its end wakes this session: on news of a started session, on a message to this one, or when the seconds are over, which makes it that wake-up as well. Keep one running at a time.

herdr also types a note into this session when a started one ends its turn, asks something or stops. That note is a wake too, and only data: take each state from `list` and each return from `read`.

The started sessions end when this session's terminal ends. After a restart `list` still shows them, as `ended`.

## The plan

`publish` takes the whole plan each time and writes it for the herdr IDE's Plan tab and Projects, which show it and give nothing back:

```json
{ "title": "…", "tag": "+<tag>", "steps": [
  { "number": 1, "id": "…", "title": "…", "type": "prompt", "after": ["<id>"], "status": "ready", "blocked": false } ] }
```

`status` is one of `draft`, `ready`, `in-progress`, `done`, `archived`. A step may add `repo` and `effort`. The view has no mark for a blocked step: name it in the report.
