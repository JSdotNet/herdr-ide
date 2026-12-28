# Design

```meta
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide, .devbook/architecture/adr/0001-repository.md#consequences]
```

How the herdr IDE looks and behaves for a person. The plugin
[owns its look](../architecture/adr/0001-repository.md#consequences), so these chapters follow no design
system from elsewhere.

## Files

```meta
```

| File | Holds |
| --- | --- |
| [design-principles.md](design-principles.md) | The rules that hold for every pane |
| [color-scheme.md](color-scheme.md) | The colours and what each one means |
| [typography-and-layout.md](typography-and-layout.md) | Fonts, sizes, spacing and the areas of the window |
| [interaction-guidelines.md](interaction-guidelines.md) | Buttons, menus, messages, tabs and the keyboard |
| [accessibility.md](accessibility.md) | Contrast, names for screen readers, and the known gaps |
| [component-libraries.md](component-libraries.md) | What a mod draws with |

## Where the values come from

```meta
```

`plugins/herdr-ide/theme/tokens.json` holds the design tokens: the named colours, sizes and fonts.
`theme/helpers.js` holds the shared element styles. `theme/generate.mjs` writes both into every mod and into
the layout. When a table here and those files differ, the files are right and the table is out of date.

## What falls outside

```meta
related: [.devbook/domain/herdr-board/context.md]
```

The sample app `herdr-board` has a stylesheet of its own, which follows the light or dark setting of the
browser. It uses none of these tokens.
