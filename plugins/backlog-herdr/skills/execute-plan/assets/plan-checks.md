# Sources and resume

What `execute-plan` checks before it dispatches: whether each entry can reach what it is told to
read, and what an earlier run left.

## Sources

After `git fetch origin`, check every entry not done: each `Read first:` reference (the grammar's
`## Read-first line`) and each Devbook chapter `read_item` lists.

| Reference | Check |
| --- | --- |
| A path in this checkout's repository | `git show <start>:<path>`, `<start>` the `origin/` ref the entry starts from per `landing-modes.md`; its `#anchor` the slug of a `#` heading in that file |
| A path in another repository | `gh api repos/<owner/name>/contents/<path>`, `owner/name` from the reference or the entry's single `repo:` |
| A claude.ai artifact | The host's artifact tool |
| Any other URL | A fetch |

- A path missing while the entry still has a not-done `after:` ancestor is *pending*: that work
  may write it.
- The graph shows, per entry, every reference that failed and why.
- Hold every entry that names a failed reference, without asking: `set_blocked` plus a `comment`
  `source not reachable: <reference>`. Without the server, skip those entries this run and say so.
- Every later run re-checks the entries held this way and unblocks those whose sources now resolve.

## Resume

Before dispatching, act on what an earlier run left:

- An entry merged into `<integration>` or `<base>` since, or a closing pull request merged into
  `<base>` → `transition` its entries to Done; the sign-off too, once every repository's closing
  pull request has merged.
- Then restack, merge what is settled, re-check blocked entries, resume an entry's earlier
  session rather than start a second, and tear down a manual entry's app once it is Done — all
  per `landing-modes.md`.
