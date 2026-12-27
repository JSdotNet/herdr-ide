# 02. Constraints

```meta
related: [.devbook/architecture/05-building-block-view.md]
```

These limits are given. A change to the IDE works within them.

## Technical constraints

```meta
```

| Constraint | What it means here |
| --- | --- |
| herdr-app hosts the IDE | The window, its areas and its mods can do only what herdr-app offers |
| `hc` runs the terminals | Sessions are read, messaged and ended through this herdr-core command line |
| Mods are plain ES modules | There is no build step and no `package.json`, so a mod runs as it is written |
| Node 24 | The scripts, hooks and tests run on it, without installed packages; only [CI's name check](adr/0004-runtime.md) installs one |
| Windows first | A mod must work on Windows; one from elsewhere that fails there is copied here and fixed |

## Backlog is reached through its listener

```meta
```

The Backlog desktop app serves an MCP listener on the loopback address only. MCP is the protocol
through which AI tools call other programs. Backlog decides what a caller may do:

- The mods call it under one grant, *Herdr mods*. The app makes the grant, and the person can revoke it.
- A tool outside that grant is refused, so a mod that needs a new one waits for a change in Backlog.
- The orchestrator and the project managers of `backlog-herdr` use other grants, not this one.

## Optional plugins

```meta
related: [.devbook/architecture/adr/0001-repository.md]
```

Both plugins come from the marketplace `jsdotnet-backlog`. The IDE works without them, and shows a
row for an agent only while the plugin that holds its skill is installed.

| Plugin | Adds |
| --- | --- |
| `backlog-herdr` | The orchestrator, the project manager, `execute-plan` and the sequencer |
| `backlog-tools` | tend-brain and the Goal tracker |

## Licence

```meta
```

The repository is published under the MIT licence. A mod copied from another project keeps that
project's own licence file, and its notice where it has one.
