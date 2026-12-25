---
name: diagnose
description: "Find the cause of an issue observed in this repository's running application — read its logs, traces, and console, reproduce it, and set a breakpoint where a log cannot say. Use when: 'why does this fail', 'debug it', 'diagnose it', a reproduction is needed, an exception or a wrong value has no obvious origin, or a flow's defect stage needs a root cause."
goal: "Name the cause of an observed issue and prove it with evidence — the log line, the trace span, or the breakpoint state that shows it — doing the debugging yourself rather than handing the person a debugger, and leaving no breakpoint, diagnostic line, or temporary setting behind in the change."
---

# Diagnose the Application

Go from a symptom to a cause with the evidence attached.

## Run it

The sample board starts on its own, with the `run-herdr-board` skill
(`.claude/skills/run-herdr-board/SKILL.md`); reproduce a fault in it there. The IDE does not:
reproduce a mod's fault with its `node --test` file, or in a running herdr. Reproduce it
once, the narrowest way that shows it, and note the exact time.

## Observe

The herdr app home is `$HERDR_APP_HOME`, else `~/.config/herdr-app`.

| Signal | Where |
| --- | --- |
| A terminal's screen and history | `hc read <terminal>` |
| The chat mod's prompt queue | `<herdr app home>/queue.log` (`mods/backlog-chat/main.js`) |
| A forked session's steps | `~/.config/herdr-app/fork.log` |
| The Reviews clean-up | `<herdr app home>/backlog/reviews-cleanup.log` |
| Whether a mod loads | `herdr-app check <mod folder>`, from Git Bash on Windows (`docs/rehearsal.md`) |

The `mods/` and `docs/` paths are under `plugins/herdr-ide`.

Read the window around the reproduction, not the whole log. Follow one request's trace end to
end before reading a second. Quote the line or span that points at the cause.

## Break

A mod is a plain ES module. When a log cannot say what a value was:

- A pure module: run its test under the debugger, `node --inspect-brk --test <file>`, set the
  breakpoint, and read the locals yourself.
- Code that runs only inside herdr: add one temporary diagnostic at that line, reproduce, read it,
  and remove it before anything else happens. Say that you did.

Never ask the person to attach a debugger, set a breakpoint, or read a value for you.

## Report

The cause in one sentence; the evidence that proves it — a quoted log line with its
timestamp, a trace id and span, or the breakpoint's file, line, and the values read; the
reproduction steps; and what a fix would touch. A cause without evidence is a hypothesis, and
is reported as one.

## Never

- Leave a breakpoint file, a temporary log line, a `.env` change, or a debug flag in the
  change. `git diff` before reporting.
- Change data or configuration to make the symptom go away instead of finding why it is
  there.
- Run destructive setup to reproduce — a database reset, a volume prune. Propose it instead.
