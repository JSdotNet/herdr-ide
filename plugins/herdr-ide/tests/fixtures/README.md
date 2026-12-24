# Recorded and synthetic input

What the mods' tests read in place of a real session, devbook, run or gh answer.

| File | Recorded | From |
| --- | --- | --- |
| `session-context.jsonl` | 2026-12-08, Claude Code 2.1.335 line shapes | synthetic and trimmed: the main-thread `api-request-shape`, `api-request` and listing attachments a terminal transcript carries, and a sub-agent request between them; `mods/backlog-session/session.test.mjs` folds it |
| `session-subagent.jsonl` | 2026-12-09, Claude Code sub-agent transcript shapes | synthetic and trimmed after `<session>/subagents/agent-*.jsonl` of a herdr session whose sub-agent opened its pull request: `isSidechain` lines with a TodoWrite, a reply's usage, a `git push`, a `gh pr create` and its result (with `toolUseResult.gitOperation.pr`), and an `api-request-blob` echo; `mods/backlog-session/session.test.mjs` folds it |
| `session-entry.jsonl` | 2026-12-20, Claude Code and Backlog MCP answer shapes | synthetic: a pasted entry, `read_item` of it and of another, `link_session`, a `transition` and a failed `read_item`; `mods/backlog-session/session.test.mjs` folds it |
| `devbook/.devbook/` | 2026-12-10, devbook contract shapes | synthetic: one chapter per folder with `meta` blocks per heading, a status in each folder's vocabulary and one outside it, fences that hide `#` lines, and a `_tools/` file that is no chapter; `mods/backlog-devbook/devbook-source.test.mjs` parses it |
| `runs-home/` | 2026-12-20, run files of 2026-09-26 and 2026-10-05 | a home folder with two recorded delivery runs, each written by the Backlog app and by the dashboard plugin: one pair in the same folder, one with the dashboard's file under the clone. Free text, links, sessions, worktrees and the repository are replaced; `mods/backlog-delivery/runs.test.mjs` reads it |
| `frozen-devbook/.devbook/` | 2026-12-20, JSdotNet/Backlog at `f6d6af59c` | copies of Backlog's own chapters, kept as they were and never compared with Backlog again: `arc42/workspace.dsl` and the three generated DSL files it includes, the generated Work code view (`c4/generated/code/backlog.desktop.work.mmd`), the Task model and its invariants. A real corpus for `mods/backlog-devbook/c4-model.test.mjs`, `c4-code.test.mjs` and `model-view.test.mjs` |
| the rest of `frozen-devbook/.devbook/` | 2026-12-24, JSdotNet/Backlog at `a246954f1` | every chapter that holds a flowchart, for `mods/backlog-devbook/flowchart.test.mjs`, and devbook's own `_tools/scenarios/scenario-page.vector.json`, for `behaviour.test.mjs`; never compared with Backlog again |
