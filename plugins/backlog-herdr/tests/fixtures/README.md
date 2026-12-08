# Recorded herdr output

What the adapter tests read in place of a running herdr. The home folder is written as `you`.

| File | Recorded | From |
| --- | --- | --- |
| `hc-ls-recorded.json` | 2026-12-04, hc 0.1.23 | `hc ls --json --all` on the development machine: an idle Claude Code terminal, shells, and two killed terminals |
| `hc-send-blocked.json` | 2026-12-03, hc 0.1.23 | `hc send` to a terminal blocked on Claude's login, exit 9, as `docs/rehearsal.md` quotes it |
| `session-context.jsonl` | 2026-12-08, Claude Code 2.1.335 line shapes | synthetic and trimmed: the main-thread `api-request-shape`, `api-request` and listing attachments a terminal transcript carries, and a sub-agent request between them; `mods/backlog-session/session.test.mjs` folds it |
