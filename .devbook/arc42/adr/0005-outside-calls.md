# A call to another process has a time limit, and its failure is never silent

```meta
date: 2026-12-25
c4: [system.ide]
c4-touches: [backlogApp, github]
related: [.devbook/arc42/02-constraints.md#backlog-is-reached-through-its-listener, .devbook/arc42/adr/0002-error-reporting.md]
```

Every call from the IDE to another process has a time limit, set in the module that makes the call. A call
that changes something is not sent again after a time-out. Where errors are reported, the code keeps an
expected refusal apart from a fault.

## Why

```meta
```

- **herdr's `fetch` has no time limit.** A Backlog listener that never answers would keep a pane waiting
  for ever.
- **The limit is in the wrong place today.** Needs You, the Queue and the Top Bar each have their own
  60-second guard around the same Backlog client.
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

These parts of the choice still have to be built:

- one deadline in the Backlog client, which replaces the three guards;
- a limit on the `git`, `gh` and system calls that set none;
- the difference between a refusal and a fault, together with ADR 0002.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | A limit in the calling module, no repeated writes, refusals apart from faults. | Three mods worked around the same missing limit. |
