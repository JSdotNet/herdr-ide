# The IDE runs on Node without a build, and PowerShell starts programs

```meta
date: 2026-12-25
c4: [system.ide]
related: [.devbook/arc42/02-constraints.md#technical-constraints, .devbook/arc42/adr/0003-mods.md]
```

The IDE is plain JavaScript modules, without a build step and without installed packages. Scripts that
hold logic run on Node. PowerShell 7 is for scripts that mainly start other programs.

## Why

```meta
```

- **herdr runs a mod as it is written.** A build would add a step between an edit and seeing it in the app.
- **An installation has nothing to resolve.** A person installs the plugin from the marketplace, and no
  package has to be downloaded or kept safe afterwards.
- **One language for logic.** Mods, hooks and scripts can share modules and the same test runner.
- **The launcher is the shell of its tab.** `start-claude.ps1` starts Claude Code and stays around it, so it
  is PowerShell although it is long.

## Rejected

```meta
```

- **TypeScript as the source language.** It needs a build.
- **npm packages.** They bring a lock file, updates and supply-chain risk to a plugin that works without
  them.
- **PowerShell for all scripts.** Its logic would need a second test runner, and mods could not share it.

## Consequences

```meta
```

**No compiler checks the types.** CI only checks that every module parses. Checking the JavaScript with
TypeScript, in CI only, stays open: it would need one installed package.

**The launcher runs in PowerShell 7 only.** Its `#Requires` line makes Windows PowerShell 5.1 refuse it.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-25 | Plain JavaScript on Node, with PowerShell 7 for starting programs. | The constraint was known, but not the reasons or the split between the two. |
