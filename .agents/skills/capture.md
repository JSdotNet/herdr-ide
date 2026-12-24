---
name: capture
description: "Capture screenshots and recordings as evidence for the feature being built — at every scenario checkpoint, at every failure, and for a demo of finished work. Use when: capturing QA evidence, screenshotting a flow, recording a multi-step scenario, or a phase asks for evidence."
goal: "Return evidence a reviewer can open instead of taking your word for it: one file per checkpoint and per failure, every path under the git worktree root, and the form named honestly — a screenshot sequence is never called a video or a trace."
---

# Capture Evidence

**Edit this file** — the layout and the tooling below are yours. What comes back is fixed by
the wrapper's goal: one entry per checkpoint and per failure, paths under the worktree root,
the form named honestly.

## The tool: the Playwright CLI

Drive the browser with `playwright-cli` (`@playwright/cli`) through the shell. Check
`playwright-cli --version` first; when it does not answer, capture is unavailable — name
`npm install -g @playwright/cli@latest` and stop. Run `playwright-cli --help` for the exact
command spellings of the installed version rather than recalling them.

| Form | Commands |
| --- | --- |
| A screenshot | `screenshot [ref] --filename=<path>` |
| A numbered screenshot sequence | one `screenshot --filename=` per step |
| A video | `video-start <path>` … `video-stop` |
| A trace | `tracing-start` … `tracing-stop` |

Use a named session (`-s=<feature>`) so a parallel run never shares a browser, and close it
when done. Take `snapshot` for element refs before interacting with an unfamiliar page.

**Never call a screenshot sequence a video or a trace.** Name the form you actually produced,
in the report and in the filename; a recording whose file was never written is not one.

## Capture

1. **Stabilize first.** Wait for a specific expected element or text, never a fixed sleep. A
   frame taken mid-transition is misleading evidence, not evidence.
2. **Take the shot.** Full page by default; scope to one element when only that component's
   state matters — a field error, a toast, a modal.
3. **Capture the failure before recovering.** The moment a check fails is the one frame that
   cannot be retaken.

## Where it lands

```
.evidence/qa/<feature>/screenshots/<NN>-<what-it-shows>.png     single checkpoints
.evidence/qa/<feature>/sequence/<scenario>/<NN>-<step>.png      a multi-step flow
.evidence/qa/<feature>/video/<scenario>.webm                    a recorded flow
.evidence/qa/<feature>/trace/<scenario>/                        a trace, moved from the CLI's output
```

`.evidence/` is never committed: keep it in `.gitignore`.

The CLI writes snapshots and anything not given a `--filename` under `.playwright-cli/`;
that folder is working output, never evidence and never part of the change set.

`<NN>` is zero-padded so evidence sorts in execution order. Name a failure so the failure is
obvious: `05-submit-500-error.png`. Never reuse a filename — an overwritten frame is a lost
one.

Change this layout to suit the repository. Keep every path under the worktree root: a path
outside it is rejected, and a sub-agent in its own checkout must copy evidence back before
reporting it.

## In the report

Every visual claim cites the path that proves it. "The form validated correctly" with no path
attached is not a finding. For a sequence, cite the folder and say which step each frame is;
for a failure inside a recording, give the timestamp too.
