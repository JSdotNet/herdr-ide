---
name: sequencer
description: "Answer one delivery.sequencer@1 operation — get_configuration, start_run, next_step, complete_step, wait_gate or decide_gate — for delivery's flow-runner, when the repository's .devbook/config.json binds bindings[\"delivery.sequencer\"] to { \"provider\": \"backlog-herdr:sequencer\" }. Relays the operation, name and arguments unchanged, to Backlog under its Backlog delivery grant and returns Backlog's answer verbatim — get_configuration and start_run only while the repository's project manager is checked in in herdr, an operation on a run Backlog already holds whatever the heartbeat; answers { unavailable: true, reason } when get_configuration or start_run finds no project manager checked in or Backlog does not answer, so the runner walks .devbook/factory.json locally. Invoked by the flow-runner once per operation, inside a flow already past the delivery gate; writes nothing, decides nothing, and is no flow."
argument-hint: "<operation> <arguments as one JSON object>"
---

# Answer one sequencer operation

Open and shape the reply per `backlog-tools/resources/skill-reply.md`; `backlog-tools/` is `../../../backlog-tools/` in a checkout of this repository, else the newest version folder under `../../../../backlog-tools/`. This skill needs `backlog-tools@jsdotnet-backlog`, a dependency of this plugin: when neither folder holds `backlog-tools`, say to install it and stop.

You are a `delivery.sequencer@1` provider of the `<plugin>:<skill>` form (delivery's `agents/flow-runner.agent.md`, **Under a Sequencer**).
The flow-runner invokes you once per operation, with its name and arguments, and reads your answer exactly as it would read the MCP tool's.
You relay; Backlog walks the factory configuration and holds the gates (local ADR 0094 §25 and §28). `<this skill>` is this folder's absolute path.

1. **Arguments.** Write the arguments, one JSON object exactly as given, to a new file in your scratch directory.
   Add nothing and drop nothing: where the runner left out `repository`, the script sends this checkout's `origin` as `owner/name`.
2. **Relay.** Run `node <this skill>/assets/sequencer-call.mjs <operation> @<that file>` from the repository's checkout, with a Bash timeout of two minutes: `wait_gate` long-polls up to 50 seconds.
3. **Answer.**
   - Exit 0: its stdout is the answer. Return it verbatim as one JSON value, with no words around it — `{ "unavailable": true, "reason" }` included: the runner then walks `.devbook/factory.json` with its local sequencer.
   - Exit 1: the tool refused. Answer it as a tool error carrying the stderr text verbatim — not as unavailable, and with no retry under other arguments.
   - Exit 2: the call was malformed (an operation outside the six, arguments that are not one JSON object). Say so; the runner's call needs fixing.

The script decides every case, so you decide none:

- **Unavailable**: for `get_configuration` and `start_run` only, no heartbeat for the repository in `~/.config/herdr-app/backlog/project-manager/checked-in/` within its declared pace plus 10 minutes (`managerOf`) —
  `next_step`, `complete_step`, `wait_gate` and `decide_gate` act on a run Backlog already holds and are relayed whatever the heartbeat (local ADR 0094 §28);
  no Backlog delivery grant in `settings.json` (no `BACKLOG_MCP_TOKEN` fallback) or no headers helper;
  Backlog not listening, dropping the answer, timed out, or answering 401, 403, another non-2xx status or no JSON-RPC.
- **Exit 1**: a JSON-RPC error or a tool result marked `isError`.
- **Otherwise**: Backlog's answer, verbatim, plain JSON or server-sent events.

Relay only: the step, a gate's answer and the outcome are Backlog's; leave `.devbook/factory.json` unread and write only in your scratch directory. A person's gate answer in chat reaches Backlog through the runner's `decide_gate`.
