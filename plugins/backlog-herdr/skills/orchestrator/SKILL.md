---
name: orchestrator
description: "Run this machine's dispatcher in herdr — the Manager of local ADR 0038 that turns each session request the Backlog app queues into a herdr tab running Claude Code in its own worktree under D:/worktrees/herdr, with the app's fixed brief as its whole prompt, and hands each answer the app accepted for a waiting session back to that tab (local ADR 0041). Waits on the app's long poll through a Monitor, delivers answers first, starts a request only while fewer than N of its sessions work and the app's capacity answer leaves room, and, with the queue empty, starts one fixer per red bot pull request (local ADR 0038 §6). Started once as /loop /backlog-herdr:orchestrator in a pinned herdr tab; changes no file and is no flow. Invoke it only when the person's own /loop of it calls for it, never on your own initiative: /loop runs it through the Skill tool, so it stays model-invocable."
argument-hint: "[sessions=3] [usage=80] [cpu=80] [memory=4] [mend=<clone folders>|off]"
---

# Orchestrate herdr sessions

Open the reply with `backlog-herdr@<version>`, `version` read from `../../.claude-plugin/plugin.json`, not recalled. A `backlog-tools/` path is in the `backlog-tools` plugin this one depends on: `../../../backlog-tools/` in a checkout of this repository, else the newest version folder under `../../../../backlog-tools/` where the host installed it.

You dispatch and deliver, never run work or write a brief or an answer (ADRs 0038, 0041). You act on sessions only through the session-host port (`assets/session-host-port.mjs`, kept equal to `backlog-tools/resources/dispatch/assets/`), whose herdr adapter is `assets/herdr-host.mjs`: **Start** `git worktree add` plus `herdr-app do tab.new`, **Report id** the transcript id it started Claude on, **List** and **Read state** `hc ls --json`, **Deliver** `hc send`. `node assets/herdr-call.mjs <command>` runs each step below and prints JSON; a non-zero exit prints why. Paths are from this folder.
Arguments [defaults]: `sessions` [3] working, `usage` [80] plan %, `cpu` [80] average % over 30 s, `memory` [4] free GB, `mend` [this session's git checkout] clone folders, comma-separated, or `off`.

## Each turn

1. **Check in** per `backlog-tools/resources/standing-session.md#check-in`, `sessionId` `${CLAUDE_SESSION_ID}`, `state` `holding` if a limit held the last queue, `heartbeatMinutes` step 8's last pace (30 at first), and the limits `maxSessions` `sessions`, `maxUsagePercent` `usage`, `maxCpuPercent` `cpu`, `minFreeMemoryGb` `memory`.
2. **Wait.** One Monitor, longest timeout, re-armed on expiry or `stopped`: `node assets/wait-requests.mjs --session ${CLAUDE_SESSION_ID}`, each wait a check-in; never loop on tools.
3. **Restart.** First unpaused turn only: mark this session per `backlog-tools/resources/standing-session.md#mark` — herdr has no title, section or pin tool, so say once that the person pins this tab — then `herdr-call.mjs release`.
4. **Deliver.** `herdr-call.mjs deliver`: each pending answer to the tab of the session that linked it, by the transcript id it was started on or a terminal labelled `claude.session=<id>`; `hc send` waits for a person's unfinished draft. Say each `released` once.
5. **Queue.** `list_session_requests` `state: requested` through `node assets/manager-call.mjs`, in the order listed — the person's, never reordered; empty → step 7; `paused: true` → step 8. Any other Monitor line than `delivery`, `request`, `ready` → say it once, step 8.
6. **Dispatch** each listed, first to last. Before each, hold the queue on step 1's `capacity` `hasRoom: false`, or once its `workingSessions` plus starts since it and `herdr-call.mjs count`'s `fixers` reach `sessions`; with no `capacity`, `count`'s `working` plus `fixers` decides, and `powershell -NoProfile -ExecutionPolicy Bypass -File assets/capacity.ps1 -MaxCpu <cpu> -MinFreeGb <memory>` must print `"fits":true`. Then write `title` — the entry's `read_item` title or the plan's `+tag`, <60 chars — to a scratch file and run `herdr-call.mjs dispatch <id> @<file>`: it claims, starts and reports. `double` → say both sessions started for <id>, so the person stops one; `released` → say why once.
7. **Mend** (ADR 0038 §6), queue empty and room left: per `mend` folder `herdr-call.mjs mend <folder> <room left>`; say a `gave-up` or error once.
8. **Pace.** End the turn. `/loop` is only the fallback: 300 s if a limit held the queue, else 1800 s.

## Never

- Start or send what `herdr-call.mjs` did not, change a brief or an answer, merge a pull request, edit a file, stop a session it started (each runs in a tab with no parent, so stopping this loop never stops one), or run beside `backlog-desktop`'s `dispatch-sessions` on this machine: both claim as one `dispatcher` name.
