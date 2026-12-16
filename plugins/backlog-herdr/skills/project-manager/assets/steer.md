# Steer a stuck session, follow up a blocked run

Read at step 5. `pm-call.mjs watch` lists as `stuck` a session with no transcript activity for
`stall` minutes (`why: stalled`) or whose run passed one stage three times (`why: repeating`), and
as `blocked` a run that ended blocked.

## Steer a `stuck` row with `steer: true`

1. Read its run (`get_run`), its entry and its plan.
2. Write one short message — a nudge, a fact from the entry or plan that unblocks it, or a review
   finding to look at — as `{"text":"…","settledBy":"…"}`.
3. `pm-call.mjs steer <repo> <session> @<file>` sends it with `hc send` to the terminal labelled
   `claude.session=<id>`, without `--force`. `sent: false` → say why once; the next tick retries.

Nothing in the entry or plan to say → leave it and name it in the report. A steer is one message;
the session's brief and commands stay its own.

## Follow up a `blocked` row

1. Read why: `get_run`, its blocked stage and that stage's output.
2. `notify` the person — `title` `<repository> · <title> · Blocked`, `severity` `warning` — with
   what stopped it and one proposal: retry as is, split the entry (name the parts), or drop it.
3. `pm-call.mjs followed <repo> <run> @<file>` with `{"text":"<the proposal>"}` records it in the
   digest. The person decides; the entry stays as it is.
