# Tooling

```meta
rating: adopted
related: [.devbook/architecture/adr/0006-tests.md, .devbook/architecture/10-quality-requirements.md]
```

What tests, checks and delivers the repository. How the AI plugins below are used is in
[the AI adoption map](../ai/adoption-map.md).

## Node test runner

```meta
rating: adopted
type: tool
depends-on: [.devbook/tech/shared.md#nodejs]
related: [.devbook/architecture/adr/0006-tests.md]
```

`node --test` runs every test, here and in CI.

- **Used for** — the tests beside the modules, the tests of the whole plugin and those of the sample app.
- **Why** — it is part of Node.js, per [ADR 0006](../architecture/adr/0006-tests.md).

## TypeScript

```meta
rating: adopted
type: tool
version: "5.9.3"
depends-on: [.devbook/tech/shared.md#nodejs]
related: [.devbook/architecture/adr/0004-runtime.md#consequences]
```

The one installed package, pinned in `tools/check-names` and never part of the plugin.

- **Used for** — failing CI on a name or an import that nothing defines.
- **Why** — no test runs a mod's `main.js`, so a wrong name there would otherwise show only in the app.

## GitHub Actions

```meta
rating: adopted
type: service
related: [.devbook/architecture/10-quality-requirements.md#a-plugin-change-is-checked-in-ci]
```

Runs the workflows in `.github/workflows/`. Every action is pinned to a commit.

- **Used for** — the checks on a pull request, auto-merge, the weekly contract check with Backlog, and an
  issue when a workflow fails on `main`.
- **Why** — the repository, its pull requests and its required checks are on GitHub.

## CodeQL

```meta
rating: adopted
type: tool
depends-on: [.devbook/tech/tooling.md#github-actions]
```

Scans the workflows, the JavaScript and the Python on every pull request and once a week.

- **Used for** — finding security faults before a merge, and with newly published queries afterwards.
- **Why** — pull requests merge by themselves once the required checks pass, and this is one of them.

## Dependency Review

```meta
rating: adopted
type: tool
depends-on: [.devbook/tech/tooling.md#github-actions]
```

- **Used for** — failing a pull request that adds a dependency with a known vulnerability.
- **Why** — it covers the two kinds of dependency here: the workflows' actions, and TypeScript.

## Dependabot

```meta
rating: adopted
type: service
```

Proposes weekly updates of the actions and of TypeScript, each at least seven days after its release.

- **Used for** — keeping pinned versions current. A minor or patch update of the actions merges once green.
- **Why** — a pin goes stale without a reminder. A major version waits for a person.

## Structurizr DSL

```meta
rating: adopted
type: format
related: [.devbook/architecture/05-building-block-view.md]
```

The C4 model in `.devbook/architecture/workspace.dsl`.

- **Used for** — the context, container and component views in the architecture chapters.
- **Why** — one hand-written model keeps the three views in agreement.

## devbook

```meta
rating: adopted
type: plugin
version: "1.51.0"
depends-on: [.devbook/tech/shared.md#claude-code, .devbook/tech/shared.md#nodejs]
```

The Claude Code plugin that installs the rules and the checker of these chapters. It also brings the
procedures `run`, `capture`, `diagnose` and `estimate`.

## delivery-schedule

```meta
rating: adopted
type: plugin
depends-on: [.devbook/tech/shared.md#claude-code, .devbook/tech/tooling.md#devbook]
```

The Claude Code plugin that runs the scheduled jobs. A routine on the person's machine starts it, and
`.devbook/config.json` names the jobs this repository takes part in.

## backlog-herdr

```meta
rating: adopted
type: plugin
depends-on: [.devbook/tech/shared.md#claude-code, .devbook/tech/ide.md#hc]
related: [.devbook/architecture/02-constraints.md#optional-plugins, .devbook/architecture/adr/0001-repository.md]
```

Backlog's own plugin for herdr, with the skill `execute-plan`. It is optional for a person who uses the IDE.
