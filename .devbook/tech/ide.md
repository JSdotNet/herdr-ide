# The herdr IDE

```meta
rating: adopted
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide, .devbook/architecture/02-constraints.md#technical-constraints]
```

What only the plugin `herdr-ide` runs on or starts.

## herdr-app

```meta
rating: adopted
type: platform
version: "0.1.21"
depends-on: [.devbook/tech/ide.md#hc]
related: [.devbook/architecture/02-constraints.md#technical-constraints, .devbook/architecture/adr/0003-mods.md]
```

The desktop app that hosts the IDE: it draws the layout and loads the mods.

- **Used for** — the window, its areas, state that mods share, and starting other programs.
- **Why** — the IDE is a set of mods for it.
- **Version** — nothing pins it. The [sources check](../../docs/sources-check.md) and the
  [scout check](../../docs/scout-check.md) ran on 0.1.21, and
  `tests/layout.test.mjs` holds the layout to what 0.1.20 accepts.

## hc

```meta
rating: adopted
type: tool
version: "0.1.23"
related: [.devbook/architecture/02-constraints.md#technical-constraints]
```

The herdr-core command line, which owns the terminals.

- **Used for** — listing, labelling, messaging and ending sessions.
- **Why** — it is herdr's way to reach a session from a script.
- **Version** — nothing pins it. The API schema in `plugins/herdr-ide/docs/herdr-reference/` is of 0.1.23.

## gpui-kit

```meta
rating: adopted
type: library
depends-on: [.devbook/tech/ide.md#herdr-app]
related: [.devbook/design/component-libraries.md#gpui-kit-and-gpui-base]
```

The two modules `gpui-kit` and `gpui-base`, with which a mod draws. They ship inside herdr-app, so their
version follows that app.

- **Used for** — every element in every pane.
- **Why** — [component-libraries.md](../design/component-libraries.md#gpui-kit-and-gpui-base) gives the reason.

## Model Context Protocol

```meta
rating: adopted
type: protocol
related: [.devbook/architecture/02-constraints.md#backlog-is-reached-through-its-listener, .devbook/architecture/adr/0007-backlog-as-a-setting.md]
```

MCP is the protocol the Backlog desktop app listens on.

- **Used for** — reading and answering Backlog's questions, entries, queue and sessions.
- **Why** — it is the only interface Backlog offers to a mod.

## PowerShell

```meta
rating: adopted
type: language
version: "7"
related: [.devbook/architecture/adr/0004-runtime.md]
```

The launcher `start-claude.ps1` is the one PowerShell script. Its `#Requires` line refuses Windows PowerShell 5.1.

- **Used for** — starting Claude Code and staying around it as the shell of its tab.
- **Why** — PowerShell is for scripts that mainly start programs, per [ADR 0004](../architecture/adr/0004-runtime.md).

## Python

```meta
rating: hold
type: language
depends-on: [.devbook/tech/ide.md#headless-chrome]
related: [.devbook/architecture/adr/0004-runtime.md]
```

One script, `html-preview.py` in `backlog-artifacts`, came along with a mod copied from Herdr Power Tools.

- **Used for** — serving an HTML artifact locally while a picture of it is taken.
- **Why on hold** — new logic runs on Node.js, per [ADR 0004](../architecture/adr/0004-runtime.md).

## Headless Chrome

```meta
rating: hold
type: tool
```

`html-preview.py` starts the browser that is installed on the machine, without a window.

- **Used for** — the still picture of an HTML page in the Artifacts tab.
- **Why on hold** — only the copied Python script uses it.
