# Recorded herdr output

What the adapter tests read in place of a running herdr. The home folder is written as `you`.

| File | Recorded | From |
| --- | --- | --- |
| `hc-ls-recorded.json` | 2026-12-04, hc 0.1.23 | `hc ls --json --all` on the development machine: an idle Claude Code terminal, shells, and two killed terminals |
| `hc-send-blocked.json` | 2026-12-03, hc 0.1.23 | `hc send` to a terminal blocked on Claude's login, exit 9, as `docs/rehearsal.md` quotes it |
| `hc-get-blocked-question.json` | 2026-12-07, hc 0.1.23 | `hc get --json` of a Claude terminal blocked on its `AskUserQuestion` dialog, trimmed to the fields the adapter reads |
| `hc-interrupt-stopped.json` | 2026-12-07, hc 0.1.23 | `hc interrupt --json` to that terminal, exit 0: Esc ended the dialog |
| `session-context.jsonl` | 2026-12-08, Claude Code 2.1.335 line shapes | synthetic and trimmed: the main-thread `api-request-shape`, `api-request` and listing attachments a terminal transcript carries, and a sub-agent request between them; `mods/backlog-session/session.test.mjs` folds it |
| `session-subagent.jsonl` | 2026-12-09, Claude Code sub-agent transcript shapes | synthetic and trimmed after `<session>/subagents/agent-*.jsonl` of a herdr session whose sub-agent opened its pull request: `isSidechain` lines with a TodoWrite, a reply's usage, a `git push`, a `gh pr create` and its result (with `toolUseResult.gitOperation.pr`), and an `api-request-blob` echo; `mods/backlog-session/session.test.mjs` folds it |
| `session-entry.jsonl` | 2026-12-20, Claude Code and Backlog MCP answer shapes | synthetic: a pasted entry, `read_item` of it and of another, `link_session`, a `transition` and a failed `read_item`; `mods/backlog-session/session.test.mjs` folds it |
| `devbook/.devbook/` | 2026-12-10, devbook contract shapes | synthetic: one chapter per folder with `meta` blocks per heading, a status in each folder's vocabulary and one outside it, fences that hide `#` lines, and a `_tools/` file that is no chapter; `mods/backlog-devbook/devbook-source.test.mjs` parses it |
| `runs-home/` | 2026-12-20, run files of 2026-09-26 and 2026-10-05 | a home folder with two recorded delivery runs, each written by the Backlog app and by the dashboard plugin: one pair in the same folder, one with the dashboard's file under the clone. Free text, links, sessions, worktrees and the repository are replaced; `mods/backlog-delivery/runs.test.mjs` reads it |
| `frozen-devbook/.devbook/` | 2026-12-20, JSdotNet/Backlog at `f6d6af59c` | copies of Backlog's own chapters, kept as they were and never compared with Backlog again: `arc42/workspace.dsl` and the three generated DSL files it includes, the generated Work code view (`c4/generated/code/backlog.desktop.work.mmd`), the Task model and its invariants. A real corpus for `mods/backlog-devbook/c4-model.test.mjs`, `c4-code.test.mjs` and `model-view.test.mjs` |
