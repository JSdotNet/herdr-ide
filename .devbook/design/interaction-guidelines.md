# Interaction Guidelines

```meta
related: [.devbook/design/design-principles.md]
```

## Buttons

```meta
```

A view has at most one primary button, filled with `primary`. Every other button is outlined and has no fill.

## Buttons on hover

```meta
related: [.devbook/design/design-principles.md#state-never-hides]
```

| A button | Shows |
| --- | --- |
| An icon that acts on the one row, message, code block or section header it sits on | While the pointer is on that item |
| The same, while it has something to say: a tick, a spinner or its own open menu | Until that is over |
| One that answers something waiting on the person, such as Approve or Resume | Always |
| A `×` that removes, closes or dismisses | Always |
| A labelled button, a tab, a filter, a fold chevron, or a button of an area, a card or the top bar | Always |

At rest the button is transparent and keeps its place, its tooltip and its accessibility label. Nothing moves
when it shows. A mod gets this from `hoverItem` and `hoverButton`.

## Menus and pop-ups

```meta
related: [.devbook/design/component-libraries.md#gpui-kit-and-gpui-base]
```

Draw a floating menu as a `Popup` or `Popover` from `gpui-base`, never as an element with an absolute position.

**Why:** herdr passes a hover or a click on such an element on to what lies under it.
`tests/floating-menus.test.mjs` fails on one.

## Messages

```meta
related: [.devbook/design/color-scheme.md#message-tones]
```

An error, a warning or an information line in a pane is a `message`: a bordered strip with a round marker.

| Tone | Glyph |
| --- | --- |
| Error | ✕ |
| Warning | ! |
| Info | i |

The text comes after the marker, and an action such as Try again comes last.

## Selection follows the person

```meta
```

- The session picked in the menu is the one the Session area, the Activity pane and the tool panes show.
- Changing the menu's mode leaves the other areas as they were.
- A tab whose content is not known yet is not drawn, so no tab disappears when it is clicked.

## Keyboard

```meta
related: [.devbook/design/accessibility.md#known-gaps]
```

| Where | Keys |
| --- | --- |
| Message box | Enter sends, Shift+Enter starts a new line |
| The / menu | Up and Down move, Tab or Enter picks, Escape closes |
| Session menu | Up and Down move, Right opens a submenu, Left goes back, Enter picks, Escape closes |
| Window | Ctrl+Shift+L goes to herdr's next layout |

A new menu handles the same keys as the session menu.
