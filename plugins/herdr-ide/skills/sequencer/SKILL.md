---
name: sequencer
description: "Answer one delivery.sequencer@1 operation — get_configuration, start_run, next_step, complete_step, wait_gate or decide_gate — for delivery's flow-runner in herdr, when .devbook/config.json binds bindings[\"delivery.sequencer\"] to { \"provider\": \"herdr-ide:sequencer\" }. Relays to one script, which walks .devbook/factory.json with the installed delivery plugin and holds each gate for the person or the repository's project manager. Invoked by the flow-runner once per operation, inside a flow already past the delivery gate; decides nothing itself, never calls Backlog, and is no flow."
argument-hint: "<operation> <arguments as one JSON object>"
---

# Answer one sequencer operation

The flow-runner invokes you once per operation and reads your answer as a tool's. You relay: the script decides every case. `<this skill>` is this folder's absolute path.

1. **Arguments.** Write the arguments, one JSON object, to a new file in your scratch directory, exactly as given. For these add what the runner knows and leaves out:
   - `start_run`: `flow`, and `target` and `defaultBranch` — what it gives delivery's own sequencer as `--flow`, `--target` and `--default-branch`.
   - `complete_step` on Scope: `kind`, the kind Scope derived, and as `output` Scope's whole summary.
   - `complete_step` on the ready check: as `output` its whole summary.
   - `complete_step` on either of these two also: `unchaptered`, a list with the text of every criterion that `scope.md` records as unchaptered by then, carried ones included, or `[]` when there is none. In doubt about one, list it.
   - `complete_step` on Spec Check: as `output` its whole summary, with the path of the marked `trace.json`. On Review, Build & Test and Verify: as `output` the whole summary, with the captures it names.

   Never shorten or reword an `output`, and never leave a criterion out of `unchaptered`: they decide who may approve.
2. **Run** `node <this skill>/assets/sequencer.mjs <operation> @<that file>` in the run's worktree. Give `wait_gate` a shell timeout of 10 minutes, since it waits up to 9, and any other operation 3.
3. **Answer.**
   - Exit 0: return its stdout verbatim, one JSON value with no words around it.
   - Exit 1: it refused. Answer a tool error with the stderr text verbatim, and do not try again with other arguments. The runner then goes on with delivery's local sequencer.
   - Exit 2: the call was malformed, and nothing was recorded. Write the arguments of step 1 as it says and run it once more; again exit 2 → answer a tool error with the stderr text.

`{ "pending": true, "waitsOn": "person" }` comes back at once: the runner asks the person in this session and sends their answer as `decide_gate`, before it calls `wait_gate` again. In an unattended session the same gate is refused instead, with the reason: relay it as any exit 1.

## Never

- Send `decide_gate` anything but the person's own answer in this session's chat.
- Write under `<herdr app home>/backlog/`, or change `project-managers.json`: the script keeps the runs, the project manager its decisions, and the person the settings.
- Read or interpret `.devbook/factory.json`, or work out a step, an outcome or who may approve.
