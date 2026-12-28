# Typography and Layout

```meta
related: [.devbook/design/design-principles.md#one-source-for-the-look]
```

All sizes are in pixels.

## Fonts

```meta
```

| Token | Font | Use |
| --- | --- | --- |
| `base` | Inter | Words |
| `heading` | Poppins | Titles |
| `mono` | Fira Code | Code, figures and the terminal |

The weights are `normal` 400, `medium` 500, `semibold` 600 and `bold` 700.

## Text sizes

```meta
```

The panes are dense, so most text is smaller than the token scale's base of 16.

| Name | Size | Use |
| --- | --- | --- |
| `labelSize` | 11 | Section headers, in semibold capitals, and badges |
| `buttonSize` | 12 | Buttons, filters and messages |
| `bodySize` | 13 | Rows and body text |
| `titleSize` | 14 | Titles |
| `headingSize` | 15 | Headings |

These five are in `helpers.js`. The scale in `tokens.json` runs 10, 12, 14, 16, 18, 20, 24, 30 and 36.

## Spacing and shape

```meta
```

| Group | Values |
| --- | --- |
| `spacing` | `2xs` 2, `xs` 4, `sm` 8, `md` 16, `lg` 24, `xl` 32 |
| `radius` | `sm` 4, `md` 8, `lg` 16, `full` for a pill |
| `borderWidth` | 1, with 2 and 4 for emphasis |

| Element | Size |
| --- | --- |
| Row | 30 high, corner 6 |
| Button | 28 high, corner 6 |
| Filter chip | 26 high, a pill |
| Badge | 18 high, a pill |
| Card | corner 8 |

## The window

```meta
related: [.devbook/architecture/05-building-block-view.md#the-herdr-ide]
```

`layouts/backlog.json` sets the areas, from left to right under a top bar of 48:

| Area | Width | Limits |
| --- | --- | --- |
| Menu | 268 | 240 to 480 |
| Session | 3 parts of what is left | At least 521 |
| Tool panes | 2 parts of what is left | At least 280 |
| Queue | 260 | 220 to 420 |

- The Activity pane sits inside the Session area, 232 wide.
- Each area has a header of 28 and collapses to a rail of 36.
- The top bar is also the title bar: dragging its empty space moves the window.
