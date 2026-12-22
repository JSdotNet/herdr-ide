---
name: orchestrator
description: "Run this machine's orchestrator in herdr (local ADR 0094 §4, §9, §15): turns each session request the Backlog app queues into a herdr tab running Claude Code in its own worktree under D:/worktrees/herdr, hands each accepted answer back to its tab, routes the questions project managers pass up, mends red default branches and bot pull requests, resumes sessions stopped on a usage limit and reports each tick, inside Backlog's kill switch, budget, caps and repository pauses. Started once as /loop /backlog-herdr:orchestrator in a pinned herdr tab; changes no repository file and is no flow. Invoke it only from the person's own /loop of it, never on your own initiative."
argument-hint: "[sessions=10] [plans=2] [usage=80] [cpu=80] [memory=4] [mend=<clone folders>|off]"
---

# Orchestrate herdr sessions

Open the reply with the tick's report (step 12), which names the orchestrator; on the loop's first tick only, put `backlog-herdr@<version>` before it, `version` read from `../../.claude-plugin/plugin.json`, not recalled: read by its absolute path with the file-read tool, not a shell command. A `backlog-tools/` path is in the `backlog-tools` plugin: `../../../backlog-tools/` in a checkout of this repository, else the newest version folder under `../../../../backlog-tools/` where the host installed it. This skill needs `backlog-tools@jsdotnet-backlog`, a dependency of this plugin: when neither folder holds `backlog-tools`, say to install it and stop.

You dispatch, deliver, route and report; every brief and answer is the app's or Backlog's (ADR 0094 §2, §9, §15).
- Act on sessions only through `node assets/herdr-call.mjs <command>`, the session-host port's herdr adapter (`assets/herdr-host.mjs`): **Start** `git worktree add` and `herdr-app do tab.new`, which claims the session's worktree, tab and Docker label (`--backlog-worktree`, so its runs see `BACKLOG_WORKTREE`), **Report id** the transcript id, **List** and **Read state** `hc ls --json`, **Deliver** `hc send`.
- Each command prints JSON, or exits non-zero with why. Answers other than `started`, `delivered` or `routed`: `backlog-tools/resources/dispatch/answers.md`; how a launch, resume, mend or claim works: `resources/herdr-host.md`. Releasing a finished session's resources is its repository's project manager's (ADR 0094 §16), never this loop's.
- Arguments [defaults]: `sessions` [10] working — entries, plans, fixers and a plan's `children` alike; `plans` [2] plan sessions running; `usage` [80] plan %; `cpu` [80] average % over 30 s; `memory` [4] free GB; `mend` [this checkout] clone folders, comma-separated, or `off`.
- **Room left** is `herdr-call.mjs --sessions <sessions> room`'s `room`: `sessions` less the working sessions (step 1's `capacity` `workingSessions` plus this tick's starts, else the host's), the working fixers and the plans' working `children`; none on `hasRoom: false`. `dispatch`, `red`, `resume` and `mend` work it out themselves: pass `--sessions <sessions>` before each, and never a room of your own.
- With no `capacity`, room needs `powershell -NoProfile -ExecutionPolicy Bypass -File assets/capacity.ps1 -MaxCpu <cpu> -MinFreeGb <memory>` to print `"fits":true`. Paths are from this folder.
- The kill switch, the budget, a cap and a repository's pause are the person's to lift (ADR 0094 §18–§20). Run as this machine's only dispatcher: `dispatch-sessions` claims under the same name.
- Start, send and remove only through `herdr-call.mjs`. Never merge a pull request, edit a file, or stop a session you started or flagged idle.

## Each turn

1. **Check in** per `backlog-tools/resources/standing-session.md#check-in`, `sessionId` `${CLAUDE_SESSION_ID}`.
   - `state` `holding` if a limit held the last queue, `heartbeatMinutes` step 13's last pace (30 at first); limits `maxSessions` `sessions`, `maxUsagePercent` `usage`, `maxCpuPercent` `cpu`, `minFreeMemoryGb` `memory`.
   - `command` `stop` is also the **kill switch** (ADR 0094 §20): post step 12's report and end the loop, with no start, resume, delivery, routing or mend.
   - Else write the whole answer to a scratch **limits file** and pass `--limits <that file>` before the command on every `herdr-call.mjs` call: the budget, caps and paused repositories then hold each start.
2. **Wait** only through one Monitor, longest timeout, re-armed on expiry or `stopped`: `node assets/wait-requests.mjs --session ${CLAUDE_SESSION_ID}`.
3. **Restart.** First unpaused turn only: `herdr-call.mjs release`.
4. **Deliver.** `herdr-call.mjs deliver` (ADR 0094 §9). `stopped` → the kill switch or the herdr IDE's Stop all went on: step 12.
5. **Route** (ADR 0094 §17). `herdr-call.mjs route` answers in place each question in `~/.config/herdr-app/backlog/orchestrator-inbox/`. Never answer one yourself, edit its file, or send to a session: its project manager steers its own.
6. **Red default branch first** (ADR 0094 §15), unless `mend` is `off`: per `mend` folder `herdr-call.mjs red <folder>`. Say a red branch once.
7. **Queue.** `list_session_requests` `state: requested` through `node assets/manager-call.mjs`, in the order listed, never reordered. Empty → step 9; `paused: true` → step 12. A Monitor line other than `delivery`, `request`, `ready` → say it once, step 12.
8. **Dispatch** each listed, first to last, until one answers `no-room`: write `title` — the entry's `read_item` title or the plan's `+tag`, <60 chars — to a scratch file.
   - `herdr-call.mjs --plans <plans> dispatch <id> @<file>` checks the limits, claims, starts and records it; three failed in a row pause its repository (ADR 0094 §19). `needs-spend` → the herdr IDE's cap is stricter: read the entry's runs' `total.uncachedTokens` from `list_run_usage` and run it again with `--entry-spent <n>` before `dispatch`, `--entry-spent none` when unreadable.
9. **Resume** (ADR 0094 §15): `herdr-call.mjs resume` relaunches, through `start-claude.ps1`, a session stopped on a usage limit once it resets — no failed session.
10. **Mend** (ADR 0094 §6), queue empty and room left: per `mend` folder `herdr-call.mjs mend <folder>`, a fixer per red bot pull request, then:
    - an **update fixer** `Update <owner/name>#<number>`, briefed to run `delivery:update-pr-branch`, per pull request a merge left behind or in conflict, in the project manager's last merge order, the rest oldest first;
    - update fixers count among `count`'s `fixers`, and their gates go to the person.
11. **Liveness** (ADR 0094 §15): `herdr-call.mjs idle`. Per row with `notify: true`, `notify` the person through `backlog`: `title` the row's `notifyTitle` as it stands (`<repository> · <session title> · Idle <n> min`, already within the title limit), `severity` `warning`; once it answered, `herdr-call.mjs flagged <transcriptId>`. A refused one is not flagged and is sent again next tick. Never stop, steer or send to it: where a project manager runs, watching it is its.
12. **Report** (ADR 0094 §15): `herdr-call.mjs sessions`, then `herdr-call.mjs report`; end the turn with its `report` as your last message in this tab, verbatim, shaped per `backlog-tools/resources/skill-reply.md#report-shape`; say nothing else after it.
13. **Pace.** End the turn, a quiet one reported and folded per `backlog-tools/resources/standing-session.md#report`. `/loop` is only the fallback: 300 s if a limit held the queue or a usage limit resets within the hour, else 1800 s.
