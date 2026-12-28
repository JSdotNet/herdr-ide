# Shared

```meta
rating: adopted
related: [.devbook/architecture/adr/0004-runtime.md]
```

What more than one part of the repository uses.

## JavaScript

```meta
rating: adopted
type: language
related: [.devbook/architecture/adr/0003-mods.md, .devbook/architecture/adr/0004-runtime.md]
alternatives: [TypeScript]
```

Every mod, hook, script and test is a plain ES module that runs as it is written.

- **Used for** — all logic in the plugin, the sample app and the repository's checks.
- **Why** — herdr runs a mod without a build, per [ADR 0004](../architecture/adr/0004-runtime.md).

## Node.js

```meta
rating: adopted
type: runtime
version: "24.x"
depends-on: [.devbook/tech/shared.md#javascript]
related: [.devbook/architecture/adr/0004-runtime.md, .devbook/architecture/02-constraints.md#technical-constraints]
```

Node.js runs everything that herdr does not load itself. CI uses 24.x, and the sample app needs 24.2 or later.

- **Used for** — the hooks, the scripts, the sample app's server and the tests.
- **Why** — mods, hooks and scripts share modules and one test runner, per
  [ADR 0004](../architecture/adr/0004-runtime.md).

## Claude Code

```meta
rating: adopted
type: platform
related: [.devbook/architecture/03-context-and-scope.md, .devbook/architecture/05-building-block-view.md#the-herdr-ide]
```

The coding agent in each session that the IDE shows. The repository is developed with it too.

- **Used for** — loading the plugin's skills and hooks, and running the sessions the launcher starts.
- **Why** — the IDE is a workspace for its sessions.
- **Version** — not pinned. The [install check](../../docs/install-check.md) records the one it ran on.

## GitHub CLI

```meta
rating: adopted
type: tool
related: [.devbook/architecture/adr/0002-error-reporting.md, .devbook/architecture/adr/0005-outside-calls.md]
```

`gh` makes every call to GitHub, from the IDE as well as from the workflows.

- **Used for** — reading pull requests, posting an approved review, filing error reports and turning on auto-merge.
- **Why** — it holds the person's GitHub accounts, so the plugin stores no token.
