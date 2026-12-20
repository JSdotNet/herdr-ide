# Review open pull requests

Read at step 6, for each `targets` row of `pm-call.mjs prs <repo>`: an open pull request whose head
commit has no verdict yet, with its `readiness` (checks, behind its base, conflicts, open threads),
the open pull requests whose files it `overlap`s, and its `entry`. GitHub is read only.

1. Read `gh pr view <n> -R <repo>`, `gh pr diff <n> -R <repo>`, the entry and its plan.
2. Give one verdict:
   - `ready` — it fits its entry and nothing on GitHub holds it; refused for a draft, checks not
     green, behind or in conflict, or a review thread open or unread;
   - `fix` — its session has something to fix; a session you watch may be pointed at it in a later steer;
   - `hold` — it waits on a stacked parent, an overlapping pull request ahead of it, running checks
     or the person's validation.
3. `pm-call.mjs verdict <repo> <n> @<file>` with `{"verdict":"…","reasons":["…"],"settledBy":"…"}`,
   once per head commit, records it in the digest with the head commit and the merge order then,
   which the orchestrator's mend reads back. A verdict the digest refuses is not given.
4. `pm-call.mjs noted <repo> <n>` records its `note` against its own `entry`; no `entry` → nothing to record.

The verdict and its note are the whole review: it approves, marks ready and merges nothing. A pull
request into the default branch whose Personal Validation you approved at step 3 leaves draft by its
own run, and the repository's auto-merge may then merge it (ADR 0094 §17); every other merge there is
the person's.
