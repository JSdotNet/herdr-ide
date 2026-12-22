# Recorded herdr output

What the adapter tests read in place of a running herdr. The home folder is written as `you`.

| File | Recorded | From |
| --- | --- | --- |
| `hc-ls-recorded.json` | 2026-12-04, hc 0.1.23 | `hc ls --json --all` on the development machine: an idle Claude Code terminal, shells, and two killed terminals |
| `hc-send-blocked.json` | 2026-12-03, hc 0.1.23 | `hc send` to a terminal blocked on Claude's login, exit 9, as herdr-ide's `docs/rehearsal.md` quotes it |
| `hc-get-blocked-question.json` | 2026-12-07, hc 0.1.23 | `hc get --json` of a Claude terminal blocked on its `AskUserQuestion` dialog, trimmed to the fields the adapter reads |
| `hc-interrupt-stopped.json` | 2026-12-07, hc 0.1.23 | `hc interrupt --json` to that terminal, exit 0: Esc ended the dialog |
