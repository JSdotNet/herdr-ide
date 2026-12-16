---
name: sequencer
description: "Answer one delivery.sequencer@1 operation — get_configuration, start_run, next_step, complete_step, wait_gate or decide_gate — for delivery's flow-runner, when the repository's .devbook/config.json binds bindings[\"delivery.sequencer\"] to { \"provider\": \"backlog-herdr:sequencer\" }. Relays the operation, name and arguments unchanged, to Backlog under its Backlog delivery grant while the repository's project manager is checked in in herdr, and returns Backlog's answer verbatim; answers { unavailable: true, reason } when no project manager is checked in or Backlog does not answer, so the runner walks .devbook/factory.json locally. Invoked by the flow-runner once per operation, inside a flow already past the delivery gate; writes nothing, decides nothing, and is no flow."
argument-hint: "<operation> <arguments as one JSON object>"
---

# Answer one sequencer operation

Open the reply with `backlog-herdr@<version>`, `version` read from `../../.claude-plugin/plugin.json`, not recalled.
Read it by its absolute path with the file-read tool, not a shell command.

You are a `delivery.sequencer@1` provider of the `<plugin>:<skill>` form (delivery's `agents/flow-runner.agent.md`, **Under a Sequencer**). The flow-runner invokes you once per operation, with its name and arguments, and reads your answer exactly as it would read the MCP tool's. You relay; Backlog walks the factory configuration and holds the gates (local ADR 0080 §2–§3). `<this skill>` is this folder's absolute path.

1. **Arguments.** Write the arguments, one JSON object exactly as given, to a new file in your scratch directory. Add nothing and drop nothing; `repository` you leave out where the runner left it out.
2. **Relay.** Run `node <this skill>/assets/sequencer-call.mjs <operation> @<that file>` from the repository's checkout, with a Bash timeout of two minutes: `wait_gate` long-polls up to 50 seconds.
3. **Answer.**
   - Exit 0: its stdout is the answer. Return it as it stands, one JSON value, with no words around it, no reformatting and no summary — `{ "unavailable": true, "reason" }` included: the runner then walks `.devbook/factory.json` with its local sequencer.
   - Exit 1: the tool refused. Answer that the operation failed, with the stderr text verbatim, as a tool error — never as unavailable, and never retried with other arguments.
   - Exit 2: the call was malformed (an operation outside the six, arguments that are not one JSON object). Say so; the runner's call needs fixing.

What the script decides, so you never do:

| Case | Answer |
| --- | --- |
| No heartbeat for the repository in `~/.config/herdr-app/backlog/project-manager/checked-in/` within 40 minutes (`managerOf`) | unavailable |
| No Backlog delivery grant in `settings.json` (no `BACKLOG_MCP_TOKEN` fallback), or no headers helper | unavailable |
| Backlog not listening, dropping the answer, timed out, answering 401, 403 or another non-2xx status, or a listener that answers no JSON-RPC | unavailable |
| A JSON-RPC error or a tool result marked `isError` | the tool's error, exit 1 |
| Anything else | Backlog's answer, verbatim, plain JSON or server-sent events |

`repository` is the argument when given, else this checkout's `origin` as `owner/name`; `get_configuration` sends it to Backlog either way.

Never choose a step, a gate's answer or an outcome; never read or edit `.devbook/factory.json`; never write a file outside your scratch directory. A person's gate answer in chat reaches Backlog through the runner's `decide_gate`, not through you.
