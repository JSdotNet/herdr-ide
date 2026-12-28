# Colour Scheme

```meta
related: [.devbook/design/design-principles.md#one-dark-look, .devbook/design/accessibility.md#contrast]
```

Other chapters name a token and never repeat its value.

## Surfaces and borders

```meta
```

A higher surface is lighter. The step in colour shows the height.

| Token | Value | Use |
| --- | --- | --- |
| `background` | `#121214` | The window and the terminal |
| `backgroundAlt` | `#202023` | The top bar, the menu and cards |
| `backgroundRaised` | `#353539` | Pop-ups, and a hovered or selected row |
| `backgroundOverlay` | `rgba(0, 0, 0, 0.60)` | The layer behind a dialog |
| `border` | `#545459` | Dividers, cards and buttons |
| `borderStrong` | `#737379` | An input or an outlined button that must stand out |
| `borderFocus` | `#F2C14E` | The focused element |

## Text

```meta
```

| Token | Value | Use |
| --- | --- | --- |
| `textPrimary` | `#F8F9FA` | Body text |
| `textSecondary` | `#CED4DA` | Labels and section headers |
| `textDisabled` | `#6C757D` | Disabled text; herdr's name for it is `dim` |
| `textInverse` | `#212529` | Text on the brand colour or on a state colour |
| `textLink` | `#F2C14E` | Links |

## Brand

```meta
```

| Token | Value | Use |
| --- | --- | --- |
| `primary` | `#F2C14E` | The one primary action, and a selected filter |
| `primaryLight` | `#FFD166` | The same on hover |
| `primaryDark` | `#D4A72C` | A darker shade of the brand |
| `secondary` | `#ADB5BD` | A state herdr does not know |

## Session states

```meta
```

| Token | Value | Meaning |
| --- | --- | --- |
| `working` | `#7FD1C1` | The session is busy |
| `needsYou` | `#F0A868` | The session waits on the person; herdr calls it `blocked` |
| `done` | `#72C086` | The session finished |
| `idle` | `#8595AD` | Nothing happens; an unknown state gets this colour too |

The delivery states in the Devbook tab use the same four: Building, Drift, Built and Planned, in that order.

## Message tones

```meta
related: [.devbook/design/interaction-guidelines.md#messages]
```

A tone is a dark surface with a light ink on it. The surface colour is never used as ink.

| Tone | Surface | Ink |
| --- | --- | --- |
| Error | `error`, `#3D0A0D` | `errorText`, `#EC8E97` |
| Warning | `warning`, `#3D2E00` | `needsYou` |
| Info | `info`, `#0A2C31` | `working` |
| Success | `success`, `#1A3A22` | `successText`, `#72C086` |

The `message` helper knows the first three. `successText` is also the ink of added lines and approved remarks, as
`errorText` is of deleted lines.
