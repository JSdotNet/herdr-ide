# Design Principles

```meta
related: [.devbook/architecture/01-introduction-and-goals.md]
```

## One dark look

```meta
related: [.devbook/design/color-scheme.md]
```

The IDE has one dark theme. A theme the person picks in herdr does not change a mod's colours: a mod reads
them through `palette(theme())`, which puts the IDE's own values first.

## One source for the look

```meta
related: [.devbook/architecture/adr/0003-mods.md]
```

- A mod takes its colours, fonts and shared elements from `backlog-theme.js`.
- A new colour or size that several mods need goes into `tokens.json` or `helpers.js`, never into a copy.

**Why:** the mods cannot import each other, so without one source each pane would drift.

## State never hides

```meta
```

A dot, a badge, a count or a time shows at rest. Only a secondary button may wait for the pointer, as
[Buttons on hover](interaction-guidelines.md#buttons-on-hover) says.

## Meaning never rests on colour alone

```meta
related: [.devbook/design/accessibility.md]
```

A message has a glyph for its tone, and a coloured count has a word or a tooltip that names it.

## Nothing to show takes no space

```meta
related: [.devbook/architecture/adr/0007-backlog-as-a-setting.md#consequences]
```

- A tool tab is drawn only while its pane has content for the selected session.
- The tool panes collapse to their rail when no tab is left.
- A part that needs a kind of Backlog data that is `off` is left out, without a message.

## What the person did stays

```meta
```

- An area the person collapsed stays collapsed. Only a collapse the IDE made is undone by the IDE.
- A page that hides the Activity pane shows it again only if the page hid it.
