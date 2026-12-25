# A call to another process has a time limit, and its failure is never silent

```meta
date: 2026-12-25
c4: [system.ide]
c4-touches: [backlogApp, github]
related: [.devbook/arc42/02-constraints.md#backlog-is-reached-through-its-listener, .devbook/arc42/adr/0002-error-reporting.md]
```

Every call from the IDE to another process has a time limit: the one herdr gives a program that a mod
starts, or one set in the module that makes the call. A call
that changes something is not sent again after a time-out. Where errors are reported, the code keeps an
expected refusal apart from a fault.

## Why

```meta
```

- **herdr's `fetch` has no time limit.** A Backlog listener that never answers would keep a pane waiting
  for ever.
- **herdr's `exec` has one.** It ends a program after 30 seconds, unless the call sets another limit.
- **A guard around the client is the wrong place.** Needs You, the Queue, the Top Bar and the chat each had
  their own 60-second guard around the same Backlog client.
- **A time-out does not say whether the call arrived.** Sending an answer or a decision twice can do harm.
- **Error reporting leaves expected refusals out.** [ADR 0002](0002-error-reporting.md) can do that only
  when the code tells the two apart.

## Rejected

```meta
```

- **A guard in each mod.** A new mod forgets it, and the copies differ over time.
- **A retry for every failed call.** It repeats writes, and it hides a listener that is down.
- **A result type in every function.** Only the places that report errors need the difference.

## Consequences

```meta
```

An ignored error gets a comment that says why it may be ignored. On 25 December 2026 about 198 places
drop an error, and many do not say why. They change when a change touches them.

**A late answer is dropped, not cancelled.** herdr's `fetch` cannot be stopped. A write that ran out of
time may still arrive, so its error tells the person to look in Backlog first.

**The code that fails says whether it was expected.** The installer throws an `ExpectedFailure` for a
missing program or connection. The launcher refuses with an exit code of its own. Neither is recorded.
A mod records only the engine's own errors, such as a `TypeError`. A plain `Error` counts as expected there,
and so does a time-out.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | herdr's own limit on `exec` counts. | The first version wrongly said those calls had none. |
| 2026-12-25 | A limit in the calling module, no repeated writes, refusals apart from faults. | Several mods worked around the same missing limit. |
