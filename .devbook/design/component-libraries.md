# Component Libraries

```meta
related: [.devbook/design/design-principles.md#one-source-for-the-look]
```

## gpui-kit and gpui-base

```meta
related: [.devbook/architecture/02-constraints.md#technical-constraints]
```

Every mod draws with these two modules, which herdr-app provides.

| Module | Gives |
| --- | --- |
| `gpui-kit` | Views, and plain elements such as `div`, `svg` and `image` |
| `gpui-base` | Rows and columns, inputs, pop-ups, scroll bars and long lists |

- **Why:** a mod can draw with nothing else, because herdr hosts it and it has no packages.
- **Limit:** herdr refuses some calls only while a pane draws, so `herdr-app check` passes them.
  `tests/gpui-number-args.test.mjs` catches one kind: a style method that is missing its number.

## The theme's helpers

```meta
related: [.devbook/design/color-scheme.md, .devbook/design/interaction-guidelines.md]
```

`theme/helpers.js` gives an element from those modules the look of the IDE. Use a helper before styling an
element by hand.

| Helper | Styles |
| --- | --- |
| `row` | A line in a list |
| `sectionHeader` | The small capitals above a list |
| `badge` | A count in a state colour |
| `button` | A button, outlined or primary |
| `chip` | A filter |
| `message` | An error, warning or information line |
| `hoverItem`, `hoverButton` | A button that shows on hover |

`tests/theme.test.mjs` holds each helper to its look, and fails on a mod that takes its colours from elsewhere.
