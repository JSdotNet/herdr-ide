# Accessibility

```meta
related: [.devbook/design/color-scheme.md, .devbook/design/interaction-guidelines.md#keyboard]
```

The limits below are those of WCAG 2.2, level AA: 4.5 to 1 for text, and 3 to 1 for the edge of a control.

## Contrast

```meta
related: [.devbook/design/color-scheme.md]
```

Measured from the tokens on 2026-12-28:

| Ink | On `background` | On `backgroundAlt` | On `backgroundRaised` |
| --- | --- | --- | --- |
| `textPrimary` | 17.8 | 15.4 | 11.6 |
| `textSecondary` | 12.5 | 10.9 | 8.2 |
| `primary` | 11.2 | 9.7 | 7.3 |
| `working` | 10.5 | 9.1 | 6.9 |
| `needsYou` | 9.4 | 8.1 | 6.1 |
| `done` | 8.6 | 7.4 | 5.6 |
| `idle` | 6.2 | 5.3 | 4.0 |
| `textDisabled` | 4.0 | 3.5 | 2.6 |

- `textInverse` reaches at least 5.0 on the brand colour and on every state colour.
- Every [message tone](color-scheme.md#message-tones) reaches at least 5.7 with its own ink.
- Use `textSecondary` for text a person has to read. Keep `textDisabled` for what is disabled.

## Names for screen readers

```meta
```

- An icon button has an accessibility label that says what it does, also while it is transparent.
- A count says what it counts, such as *Notifications, 4 waiting*.

## Known gaps

```meta
```

These rules do not hold everywhere yet:

| Gap | What is there now |
| --- | --- |
| Faint text | The mods use `textDisabled` for small headings and hints too, below 4.5 to 1 |
| Idle on a raised row | The `idle` ink reaches 4.0 to 1 there |
| Focus ring | `borderFocus` is defined, and no mod draws it |
| Keyboard | Only the chat, New session, the session menu, Changes and Agent Usage handle keys themselves |

Nobody has tried the IDE with a screen reader, or gone through it with the keyboard alone.
