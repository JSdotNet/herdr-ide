---
name: review-reply
description: How the pull-request skills of backlog-herdr, pr-walkthrough and pr-review, open and shape their reply — the version line and the report's shape — with no other plugin installed.
---

# Review reply

`pr-walkthrough` and `pr-review` point here, so they need no other plugin. It is their part of
`backlog-tools/resources/skill-reply.md` and `chat-reports.md`; the other skills of this plugin
still follow those.

## Version line

- Open the reply with `backlog-herdr@<version>`, `version` read from
  `../../.claude-plugin/plugin.json` relative to the skill's folder (not this file's), never
  recalled.
- Read that file by its absolute path with the file-read tool, not a shell command.

## Report shape

- Shape the report per the `show-me` skill, when it is installed: a report that hands work back,
  asks for a decision or reports a finished change opens with its orientation card, and a table or
  picture comes before prose.
- Chat prose is extremely concise: grammar gives way to brevity. The person is present and can ask.
- Full sentences stay for text stored and read later — a step's text, a remark, a gist, which the
  author reads away from this chat — and for a security warning.
- Brevity cuts prose only: every field, count, link, path and `file:line` the skill asks for stays.
- The skill's own steps win over this file: a line count, a list it asks for, a step shown one at a
  time, text it says to give verbatim, and a condition it sets for the card.
