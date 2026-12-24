# Color Scheme

```meta
related: [".devbook/design/design-principles.md#dark-mode-only", ".devbook/design/accessibility.md#contrast", ".devbook/arc42/04-solution-strategy.md#technology-choices"]
```

```mermaid
flowchart LR
    palette["Palette<br/>color-*"]
    code["Code theme<br/>code-*"]
    band["Band identity<br/>color-band-1…5"]
    chart["Chart roles<br/>chart-*"]
    integration["Integration roles<br/>integration-*"]
    tones["Badge and chip tones"]
    palette -- "some runs by var()" --> code
    palette -- "color-primary" --> band
    code -- "four run hues" --> band
    palette -- "var() or color-mix()" --> chart
    band -- "chart-category-*" --> chart
    palette -- "var() or color-mix()" --> integration
    palette -- "inks, surfaces, edges" --> tones
```

> The materialized dark-mode color palette and semantic design tokens for the
> Backlog product. This file is the single source of token *values*; all other
> `.devbook/design` files and product code reference token **names** only.

## Provenance

```meta
```

- **Source:** the JSdotNet design style guide, document `01-color-palette`
  ("Style Guide: Color Palette"), imported 2026-08-27. This file is authoritative
  from that date.
- **Selection:** the org palette's dark-mode column only. The product is **dark
  mode only**, so the light column is intentionally dropped.
- **Unchanged:** brand, semantic and text tokens are the guide's values.
- **Deviation:** the surface and border ramps are deliberate project values, not
  the guide's. [Surface and Border Deviation](#surface-and-border-deviation)
  records them with the measured contrast pairs that the guide's
  `05-customization-guide` asks an override to show.
- **Contrast rules, elevation-by-color, and focus-ring rules** are also
  sourced from that guide and from `04-motion-and-interaction`.
- The palette **includes a defined dark mode**, so no draft/invented palette was
  needed; this file is `active`, not `draft`.

## Dark Palette

```meta
related: [".devbook/design/design-principles.md#dark-mode-only"]
```

All tokens below are the **dark-mode** values. These are the only color values
the product uses, beside the seven values
[Domain View Element Tones](#domain-view-element-tones) adds.

### Brand

```meta
```

| Token | Value (dark) | Usage |
|---|---|---|
| `color-primary` | `#F2C14E` | Primary actions, active links, key highlights |
| `color-primary-light` | `#FFD166` | Hover states, tinted backgrounds |
| `color-primary-dark` | `#D4A72C` | Pressed states, high-contrast variant |
| `color-secondary` | `#ADB5BD` | Secondary buttons, less prominent labels |

### Semantic (soft surface tokens)

```meta
```

Semantic colors are **surface and background tokens first**. Render readable
foreground text and icons on top of them. Do not treat them as strong standalone
UI colors, and do not invent a second, stronger semantic palette.

| Token | Value (dark) | Usage |
|---|---|---|
| `color-success` | `#1A3A22` | Success banners, confirmation panels, positive status surfaces |
| `color-success-text` | `#72C086` | Legible success text and icons, on `color-success` or on a confirmation line with no surface |
| `color-warning` | `#3D2E00` | Warning banners, caution panels, non-blocking alert surfaces |
| `color-error` | `#3D0A0D` | Error banners, validation summaries, destructive-status surfaces |
| `color-error-text` | `#EC8E97` | Legible error text, icons and input outlines, on `color-error` or with no surface behind them |
| `color-info` | `#0A2C31` | Informational notices, neutral announcement surfaces |

`color-error-text` and `color-success-text` are the two exceptions to "surfaces
only". A bare status line, a status icon or an input outline has no semantic
surface behind it, and without these two it would have no sanctioned colour.
Both are **foregrounds only**: neither is ever painted as a background. They do
not open the door to a second semantic palette, because they serve only the two
meanings that needed a foreground. `color-warning` and `color-info` get no
counterpart. No rule paints either as text, and a token nothing uses is a value
nothing measures.

Each foreground is a legibility correction to the colour already in use, not a
new colour. It keeps the hue and the saturation and lifts only the lightness,
until its [binding pair](#contrast-rules-wcag-aa-minimum) passes. The binding
pair is `color-background-raised` in both cases. It is the lightest surface
either ink sits on, and dropdowns, popovers and badges are built on it.

**`color-error-text`.** Before this token, the desktop stylesheet repeated a raw
`#E4626F`, and product code referenced a `--color-danger` that nothing declared.
This token is the sanctioned answer to both.

**The value is derived, not picked.** The incumbent `#E4626F` is
hsl(354, 70.7%, 63.9%). It measures 5.59:1 on `color-background`, 4.86:1 on
`color-background-alt` and **3.65:1** on `color-background-raised`, so it fails
the 4.5:1 this document requires of a foreground on a semantic surface.

No error message sits on a raised surface today, because dialogs and modals are
built on `color-background`. Keeping the incumbent and restricting it to the two
surfaces it clears was therefore an option, and it was rejected. The author of
every future error rule would have to honour the restriction, and nothing would
enforce it. The contrast table below also states the requirement for a
foreground on *any* semantic surface. The chosen `#EC8E97` is hsl(354, 70.7%, **74.0%**).

| Pairing | Required | `color-error-text` |
|---|---|---|
| on `color-background` | 4.5:1 | **7.91:1** |
| on `color-background-alt` | 4.5:1 | **6.87:1** |
| on `color-background-raised` | 4.5:1 | **5.17:1** |
| on the `color-error` surface | 4.5:1 | **7.12:1** |
| as a border vs `color-background` | 3:1 | **7.91:1** |
| as a border vs `color-background-alt` | 3:1 | **6.87:1** |
| as a border vs `color-background-raised` | 3:1 | **5.17:1** |

Every ratio is computed with the WCAG 2.1 relative-luminance formula. The
binding pair is the raised surface, as it was for the incumbent. The lowest
lightness that passes at all is 72% (`#EA858F`, 4.80:1 on raised). The token
uses 74% so its binding pair does not sit 0.3 above the threshold, where a later
surface adjustment would push it back under.

**`color-success-text`.** The success meaning had the same gap. The Settings
confirmation line (`.setting__status--ok` in the desktop stylesheet) was painted
in `color-success` itself, the surface token used as ink. That measures
**1.49:1** on `color-background`, 1.29:1 on `color-background-alt` and 1.03:1 on
`color-background-raised`. A near-black green on a near-black page is not a weak
colour choice; it is an invisible line. This token is the ink that rule uses.

**The value is derived, not picked**, the same way. `#72C086` is
hsl(135, 38.2%, **60.0%**), and `color-success` (`#1A3A22`) is
hsl(135, 38.1%, 16.5%): the same hue and saturation, with only the lightness
lifted.

| Pairing | Required | `color-success-text` |
|---|---|---|
| on `color-background` | 4.5:1 | **8.55:1** |
| on `color-background-alt` | 4.5:1 | **7.43:1** |
| on `color-background-raised` | 4.5:1 | **5.58:1** |
| on the `color-success` surface | 4.5:1 | **5.74:1** |
| as a border vs `color-background` | 3:1 | **8.55:1** |
| as a border vs `color-background-alt` | 3:1 | **7.43:1** |
| as a border vs `color-background-raised` | 3:1 | **5.58:1** |

The binding pair is again the raised surface, at 5.58:1. That keeps the same
margin above 4.5:1 that `color-error-text` was tuned for.

### Neutral / Text

```meta
```

| Token | Value (dark) | Usage |
|---|---|---|
| `color-text-primary` | `#F8F9FA` | Body text, headings, primary labels (content) |
| `color-text-secondary` | `#CED4DA` | Supporting text, metadata, placeholders, chrome |
| `color-text-disabled` | `#6C757D` | Disabled controls, non-interactive text |
| `color-text-inverse` | `#212529` | Text on brand / light-colored fills (e.g. on `color-primary`) |
| `color-text-link` | `#F2C14E` | Hyperlinks (same value as `color-primary`) |

### Background / Surface

```meta
```

| Token | Value (dark) | Usage |
|---|---|---|
| `color-background` | `#121214` | Primary page / panel background (base surface) |
| `color-background-alt` | `#202023` | Sidebar, card surface, alternating rows (surface +1) |
| `color-background-raised` | `#353539` | Elevated surfaces: dialog, popover, dropdown (surface +2) |
| `color-background-overlay` | `rgba(0,0,0,0.60)` | Modal backdrop / scrim |

### Border

```meta
```

| Token | Value (dark) | Usage |
|---|---|---|
| `color-border` | `#545459` | Default dividers, input outlines, card edges |
| `color-border-strong` | `#737379` | Emphasized borders, fallback focus ring |
| `color-border-focus` | `#F2C14E` | Keyboard focus ring (same value as `color-primary`) |

## Surface and Border Deviation

```meta
related: [".devbook/design/accessibility.md#contrast", ".devbook/design/design-principles.md#dark-mode-only"]
```

The org guide's `05-customization-guide` permits overriding brand and semantic
colors only, and lists `color-background-*` and `color-border-*` as
non-overridable. Its stated rationale is that those tokens are coupled to
contrast pairs validated for the default palette. **This product overrides them
anyway**, and discharges that rationale by re-validating every affected pair.

**What changed and why.** The guide's dark surfaces are a slate ramp
(`#0F172A` / `#1E293B` / `#334155`, borders `#475569` / `#64748B`). Slate has a
blue cast, so the background reads as tinted rather than neutral, and it tints
the whole product against a warm gold brand. The product uses a neutral grey at
a darker base instead. It keeps slate's rhythm: each surface has about 2.4 times
the luminance of the one below, so elevation by colour reads at the same
strength.

| Token | Guide (dark) | This product |
|---|---|---|
| `color-background` | `#0F172A` | `#121214` |
| `color-background-alt` | `#1E293B` | `#202023` |
| `color-background-raised` | `#334155` | `#353539` |
| `color-border` | `#475569` | `#545459` |
| `color-border-strong` | `#64748B` | `#737379` |

`color-background-overlay` and `color-border-focus` are unchanged.

**Measured pairs.** Every pairing the guide validates, measured against the
values above. Ratios are as reported by the Foundations page of
`Backlog.UI.Storybook`, which computes them from the live tokens.

| Pairing | Required | This product | Guide values |
|---|---|---|---|
| `color-text-primary` on `color-background` | 7:1 | **17.75:1** | 16.94:1 |
| `color-text-primary` on `color-background-alt` | 4.5:1 | **15.42:1** | 13.88:1 |
| `color-text-primary` on `color-background-raised` | 4.5:1 | **11.58:1** | 9.82:1 |
| `color-text-secondary` on `color-background-alt` | 4.5:1 | **10.88:1** | 9.79:1 |
| `color-primary` on `color-background` | 4.5:1 | **11.15:1** | 10.64:1 |
| `color-border-focus` vs `color-background` | 3:1 | **11.15:1** | 10.64:1 |
| `color-border-strong` vs `color-background` | 3:1 | **3.97:1** | 3.75:1 |
| `color-border` vs `color-background` | 3:1 | **2.49:1** ✗ | 2.36:1 ✗ |

Every pair improved on the guide's own values.

`color-border` misses 3:1, as it did under the guide's values; [TDR 0020](../arc42/tdr/0020-color-border-misses-the-3-to-1-boundary-contrast.md)
records the gap.

## Full Token Reference

```meta
```

The tables under [Dark Palette](#dark-palette) declare the whole colour palette,
each token once. Every other colour family in this file takes its values from
it, as the diagram at the top of this file shows.

The code theme spends a few hues of its own. The band set and the role tokens add
no value the palette and the code theme do not already carry. `components.css`
declares exactly the palette, plus:

- the code theme in [Syntax Highlighting Tokens](#syntax-highlighting-tokens);
- the band identity set in [Band Identity Tokens](#band-identity-tokens);
- the Domain view's element tones in [Domain View Element Tones](#domain-view-element-tones);
- the derived role tokens in [Role Tokens](#role-tokens).

Anything else in product code is a literal and MUST be replaced by a token.

## Syntax Highlighting Tokens

```meta
related: [".devbook/design/design-principles.md#dark-mode-only", ".devbook/design/content-editing.md#supported-constructs"]
```

`design-principles.md#dark-mode-only` requires syntax-highlight themes to be
authored for dark surfaces rather than borrowed from a light editor. The code
theme is therefore a token set of its own. It is a **theme, not a second semantic
palette**: each token names what a run of code *is*, never what a piece of UI
*means*. Nothing outside a code block may use one.

| Token | Value | Run |
|---|---|---|
| `code-plain` | `color-text-primary` | Everything unclassified |
| `code-keyword` | `color-primary` | Keywords — the "key highlight" the brand token is named for |
| `code-type` | `#7FD1C1` | Type names |
| `code-string` | `#9BD17F` | String literals |
| `code-number` | `#F0A868` | Numeric literals |
| `code-comment` | `#8595AD` | Comments |
| `code-operator` | `color-text-secondary` | Operators and punctuation |
| `code-tag` | `color-primary-light` | Markup tags |
| `code-attribute` | `#7FD1C1` | Markup attributes |
| `code-line-number` | `#7A8AA3` | Gutter line numbers |

Rules:

- Every value is measured against `color-background`, which is what a code block
  sits on. Runs of actual code clear 9.3:1. The two deliberately quiet greys
  still clear AA: the comment grey at 6.1:1 and the line-number grey at 5.3:1.
  These figures are against the neutral base in
  [Surface and Border Deviation](#surface-and-border-deviation).
- The hues here are ones the product palette does not otherwise spend, so no two
  kinds of run read as the same thing.
- A new language MUST map onto these tokens; it MUST NOT add a colour.

## Band Identity Tokens

```meta
related: [".devbook/design/design-principles.md#dark-mode-only", ".devbook/design/accessibility.md#contrast", ".devbook/domain/work/features.plan.md#repository-scoped-planning"]
```

A workspace holds several repositories at once. A reader needs to tell one
project's work from another's at a glance. That holds on a portfolio plan, in a
list of entries, and on the filter that scopes the whole app.

Like the code theme above, the band set is **a theme, not a second semantic
palette**. Each token names *which repository* something belongs to, an
identity, and never what a piece of UI *means*.

The set is the product's **repository identity**. Exactly these consumers may
use one:

| Consumer | Mark |
|---|---|
| Roadmap band label and its bars | the band painting below |
| Repository scope filter chip in the app header | the identity edge below, along the chip's bottom |
| An entry row whose area resolves to a repository | the identity edge below |
| An agent session row under such an entry | the identity edge below |
| The repository cell of a row in the Sessions area | the identity edge below |
| A repository's band in the dashboard's sessions-by-repository columns (`MetricStackedBars` with `IdentityOf`), while the header's Colors switch is on | the band painting below, as a fill |
| A repository box in the Inbox triage picker, "Move to backlog in" | the identity edge below, along the box's leading edge |
| The colour picker in Settings → Repositories | a solid swatch of the hue itself |
| The **Brain** chip leading the repository scope in the app header | the identity edge below, in `color-band-2`; see [The Brain's accent](#the-brains-accent) |
| The Brain's surfaces on the Devbook, on tasks and in its atlas, listed below | `color-band-2`, as [The Brain's accent](#the-brains-accent) paints it |

- **The dashboard band:** the fill matches the roadmap's bars, with the alias
  beside it in the legend, so the fill is never the sole carrier.
- **The Brain's surfaces:**
  - the header's Devbook toggle while it reads **Brain**
  - the **Brain** badge after the Devbook pane's title
  - the **From your Brain** box under a repository chapter
  - a Brain note's Properties panel
  - the **◆ n note** badge on a task row
  - a Brain note's edges in the Brain's atlas

The roadmap's bars, the dashboard's repository bands and the Settings picker
paint a hue as a fill; every other consumer takes the identity edge. The
picker's fill follows from the rules below rather than breaking them. A control
whose subject *is* the colour has to show the colour. A swatch that showed
band 3 as a 4px sliver would be a picker you cannot pick from. Every swatch is
labelled and the chosen one is marked, so the fill is still not the sole
carrier.

No other surface may use the set. A new consumer is a row added to that table,
argued here, and never a hue added to the set.

The triage picker earns its row because the reader decides there which
repository the entry will belong to. The box therefore wears the hue the entry
will wear afterwards. Each box is labelled with the alias; with the layer off the
picker reads as it does with the layer on, less the stripe.

**No new colour value is introduced.** Every value below already appears in this
document: one is `color-primary`, and the other four are hues the code theme
already spends. [Role Tokens](#role-tokens) are *derived* from palette tokens.
The band tokens are not derived, but they are not new either. The product's set
of colours therefore does not grow, and no value here can disagree with another.

They are token names of their own, not references to `code-type` and the
other code tokens, because nothing outside a code block may use a code token. The
rule reserves the code token names, not their values.

| Token | Value | Source in this file |
|---|---|---|
| `color-band-1` | `#F2C14E` | the same value as `color-primary` |
| `color-band-2` | `#7FD1C1` | the same value as `code-type` |
| `color-band-3` | `#9BD17F` | the same value as `code-string` |
| `color-band-4` | `#F0A868` | the same value as `code-number` |
| `color-band-5` | `#8595AD` | the same value as `code-comment` |

### Band painting

```meta
```

A band colour is painted three ways:

- a 4px left border on the band's own label;
- the label's surface, as `color-mix(in srgb, <token> 24%, color-background)`;
- `color-text-primary` on that surface.

A border is a non-text mark and owes 3:1. Ink on a surface owes the 4.5:1 in
[#contrast-rules-wcag-aa-minimum](#contrast-rules-wcag-aa-minimum).

| Token | Border vs `color-background` | Border vs `color-background-alt` | 24% label surface | `color-text-primary` on it |
|---|---|---|---|---|
| `color-band-1` | 11.15:1 | 9.68:1 | `#483C22` | 10.24:1 |
| `color-band-2` | 10.51:1 | 9.13:1 | `#2C403E` | 10.43:1 |
| `color-band-3` | 10.53:1 | 9.15:1 | `#33402E` | 10.41:1 |
| `color-band-4` | 9.36:1 | 8.13:1 | `#473628` | 10.91:1 |
| `color-band-5` | 6.15:1 | 5.34:1 | `#2E3139` | 12.34:1 |

Every ratio uses the WCAG 2.1 relative-luminance formula. The binding pair is
`color-band-5` as a border on `color-background-alt`, at 5.34:1. That is 1.78
times the 3:1 it owes. The margin comes from choosing the set from values already
measured against these surfaces, not from values picked for looks.

### The identity edge

```meta
```

Off the roadmap the hue is **additive only**. It is a 4px rule along one edge of
a control that was already there. The rule is painted as an inset shadow rather
than a border, so the element's own box, padding and alignment stay as they
were. Nothing is tinted or recoloured, and the control keeps every surface,
border and text token it already wore. A chip that read correctly before its
repository had a colour reads the same afterwards, with a stripe along its edge.

Each control takes the edge nothing else on it uses. A row takes its leading
edge. The header's scope chips take the bottom edge. They are fused into one
strip, so their leading edges are the hairlines between them. A 4px rule
against a 1px hairline reads as a thick border on some chips and not others. The
bottom is free, because the anchor's mark is an underline under the word rather
than on the box.

That restraint is the reason the set may leave the roadmap. A band is a region of
a chart and can afford a 24% wash. A filter chip and an entry row sit inside
dense chrome that already spends its contrast on status, priority and selection.
A wash there would put an identity hue in competition with colours that carry
meaning, which the rules below forbid.

The edge is a non-text mark and owes 3:1 against the control's fill. Two of the
fills it lands on are not in the table above. One is `color-background-raised`,
the resting scope chip and a selected entry row. The other is `color-primary`,
the active scope chip.

| Token | Edge vs `color-background-raised` |
|---|---|
| `color-band-1` | 7.28:1 |
| `color-band-2` | 6.86:1 |
| `color-band-3` | 6.87:1 |
| `color-band-4` | 6.11:1 |
| `color-band-5` | 4.01:1 |

`color-band-5` at 4.01:1 is the binding pair for the edge, a third above the 3:1
it owes.

**The active scope chip is the one case the ratio cannot answer.** It is filled
with `color-primary`, and `color-band-1` *is* `color-primary`, so a band-1 edge on
that chip would measure 1:1 and disappear. A 1px seam in `color-background`
therefore separates the edge from the fill. The seam clears 3:1 on both sides:
11.15:1 against `color-band-1` and 11.15:1 against `color-primary`. Only the
active chip draws the seam, because it is the only place two sanctioned colours
meet. The seam runs along whichever edge the mark took.

Rules:

- **Colour here is identity, never meaning.** A band's hue says which
  repository, never severity, status or priority. Priority on a roadmap is the
  ordinal shade ramp on the bars, which is one hue and stays that way.
- **Colour is never the sole carrier.** Every band is also labelled with its
  repository alias, written down its own side. Every bar names its band in its
  accessible name, and the repository filter lists repositories by full name. The
  band sidebar and every identity edge are `aria-hidden`. A reader who never
  sees a hue loses nothing, because each surface also writes the alias in words.
- **Colour never competes with meaning.** Status, priority, severity and
  selection keep the colours they have. An identity hue is only ever an edge
  beside them, never the fill behind them.
- **One choice, one place.** A repository's hue is chosen in Settings, and every
  surface reads that one answer. The same project is therefore the same colour on the
  roadmap, on the filter and on a row. A surface that picked its own hue would
  give a repository a second identity.
- **The layer is opt-in, and off is the default.** Whether the hues are drawn at
  all is a switch on the main page, off until somebody turns it on. It is
  separate from the Settings choice because the hue is set once and left alone,
  while the switch is about the screen in front of you. The consumer table says
  which surfaces *may* carry an identity, not which ones always do.
- **With the layer off, the alias is all that is left.** Each surface renders the
  uncoloured presentation it has for a repository with no colour, and the
  Settings picker still shows its swatches. Colour is never the sole carrier.
- **Hues are assigned by position** in the configured-repository list and wrap
  after five, so a sixth repository repeats the first hue. An explicit choice in
  Settings overrides the position. An automatic hue skips the hues already
  claimed. Two repositories may share a hue, because the label identifies a
  repository and the hue does not.
- A new consumer wanting categorical colour MUST justify itself against this
  section rather than adding hues. A new language likewise MUST map onto the
  code theme rather than adding a colour.

Provenance note: the organization's `01-color-palette` guide defines five token
groups (brand, semantic, text, background and border). It has **no categorical or
identity group** to conform to, so there was nothing upstream to adopt. Its
`05-customization-guide` makes colour the one thing a project may customize, and
this set stays inside that allowance. That guide's override rules ask for both
light and dark variants. The requirement does not apply here, because the product
is dark only and every value in the set is one this file already carries.

### The Brain's accent

```meta
related: [".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/design/interaction-guidelines.md#shell-header", ".devbook/domain/brain/features.md#brain-mode-of-the-devbook-pane", ".devbook/domain/brain/features.md#repo-links-and-backlinks"]
```

The person's [Brain](../domain/brain/domain.md#brain) sits in the repository
scope beside the repositories (local ADR 0092 §9). It therefore takes an identity from the
same set rather than a hue of its own: **`color-band-2`, teal `#7FD1C1`**. Gold,
`color-primary`, stays what marks a repository devbook.

Two devbooks can be on
screen at once: a Brain note and the repository chapter it links to. The two
colours tell them apart. Teal says *your own notes*, and gold says *a
repository's devbook*.

| Surface | Mark |
|---|---|
| The Brain chip in the header's repository scope | the identity edge along the chip's bottom, as a repository chip's |
| The header's Devbook toggle, which reads **Brain** while the pane shows the Brain | the identity edge along its bottom, pressed or not, plus the pressed treatment below |
| The Brain badge after the Devbook pane's title, while the pane shows the Brain | a badge in the band painting: 4px `color-band-2` leading border, its 24% surface, `color-text-primary` ink |
| The **From your Brain** box under a repository chapter | the band painting on the box's leading edge and surface |
| The **Brain** card on Settings › Storage | a 1px `color-band-2` border round the card and a 10px `color-band-2` swatch before its title, which reads *Brain* |
| The edge from a Brain note in the Brain's atlas | `color-band-2` stroke, solid when the link resolves and dashed when it does not |
| A resolved `repo:` link chip in a Brain note | gold: the `live` tone of [Badge and chip tones](#badge-and-chip-tones), by the followable-badge rule |
| An unresolved `repo:` link chip | the `quiet` tone inside a dashed `color-border-strong` edge, with *not on this machine* in words |
| A Brain note's **Tasks** section, and the **◆ n note** badge on a task row | the band painting: 4px `color-band-2` leading border, its 24% surface, `color-text-primary` ink |
| A task chip in a note's `tasks` row | gold, the `live` tone, when this backlog holds the task; otherwise the `quiet` tone |
| The **From your Brain** box under a unit, feature or glossary term of the Domain view, and the **◆ n note** badge on a model part or a glossary term | the band painting, as the box under a chapter and the badge on a task row; nothing else on the Domain view is teal |
| A task chip on a feature or requirement of the Domain view | as a task chip in a note's `tasks` row: gold when this backlog holds the task, dashed with *not in this backlog* when it does not |

- **The header's Devbook toggle, pressed:** `color-band-2` takes
  `color-primary`'s place on its border and a 16% fill, with
  `color-text-primary` ink.
- **Followable chips:** a resolved `repo:` chip opens a repository devbook, and a
  gold task chip opens the task. A `quiet` task chip sits inside a dashed
  `color-border-strong` edge, with *not in this backlog* in words. The **◆ n
  note** badge names the Brain notes that link to the task.

Rules:

- **No new value.** `color-band-2` already exists, as the code theme's
  `code-type`. The Brain spends nothing the palette does not already carry.
- **The Brain's accent is always drawn.** It does not wait on the header's Colors
  switch. It marks the Brain, a place that is always in the scope, and not a
  repository identity the person opted into. A repository chip keeps the
  switch's rule.
- **Never the sole carrier.** The chip reads **Brain**, sits first, and a
  divider sets it off from the repository chips; the badge and the box say
  *Brain* in words. Band 2 is shared: a repository whose hue is band 2 wears the
  same teal edge, and place, divider and word are what tell the two apart.
- **Gold is not a second identity.** The repository-link chip is gold because
  it is a followable badge, and the scope's active fill is gold because it is
  `color-primary`. Neither names which repository: the alias written on the chip
  does.
- **Teal stays the Brain's.** Outside a code block, teal `#7FD1C1` means the
  Brain or a repository's band 2 and nothing else. A view that colours its own
  elements, such as the Domain view's
  [element tones](#domain-view-element-tones), picks another value rather than
  borrowing teal.

## Domain View Element Tones

```meta
related: [".devbook/domain/devbook/features.md#domain-view-by-unit", ".devbook/arc42/adr/0090-devbook-views-c4-zoom-and-the-domain-view.md", ".devbook/design/accessibility.md#contrast", ".devbook/design/interaction-guidelines.md#map-layout"]
```

The [Domain view by unit](../domain/devbook/features.md#domain-view-by-unit)
marks each element the table below names with a tone of its own. These are the seven values this file adds outside the
palette. The kind's glyph and word
always say what the element is, and the tone only helps the eye group the same
kind across a diagram.

| Token | Value | Element | Against `color-background` / `-alt` / `-raised` |
| --- | --- | --- | --- |
| `color-domain-entity` | `#E5A15F` | Entity: its kind line and its card's top edge | 8.55:1 / 7.42:1 / 5.58:1 |
| `color-domain-value-object` | `#C3D96B` | Value object: its kind line and its card's top edge | 11.99:1 / 10.41:1 / 7.83:1 |
| `color-domain-core-line` | `#F0A33A` | A Context map line between two core contexts, a core context's card edge, and the words that say core on its card and over List's Core group; on Neighbours, the Partnership neighbours' drop, bar and risers, their heading, a partner card's edge and the legend's word *Amber* | 8.91:1 / 7.74:1 / 5.82:1 |
| `color-domain-requirement` | `#8FB4F0` | The requirement kind on Requirements: the summary card's top edge, the word SHALL, the open feature's edge and its tested bar; on Features, a card's requirement tally and the tested part of the detail's promises bar; on the Factory map, the ready check's pill edge and loop bracket | 8.87:1 / 7.70:1 / 5.79:1 |
| `color-domain-enumeration` | `#B39DDB` | An enumeration where a field takes one on Fields, and the Enums card's label | 7.81:1 / 6.78:1 / 5.10:1 |
| `color-domain-event` | `#EC8E97` | A domain event's name on Events: the index's Event column, the open contract's heading, the dashed *event* step and the picked row's edge | 7.91:1 / 6.87:1 / 5.17:1 |
| `color-domain-service` | `#86C98F` | A domain service's outlined square in the Domain page's chapter bar | 9.59:1 / 8.33:1 / 6.26:1 |

Value objects take `#C3D96B`, a yellow-green between `color-band-3` and
`color-primary`. Teal, the value the code theme spends as `code-type`, is not
available to it, because teal is reserved for [the Brain](#the-brains-accent).
Entities take `#E5A15F`, a clay that sits apart from the value objects'
yellow-green and from the root's `color-primary` gold, which the root card's
edge and the gold *owns* diamond keep. Every other model element keeps the
neutral `color-border-strong` edge.

The Context map's lines between two core contexts take `#F0A33A`, an amber of
their own. `color-primary` is the gold that says a thing is followable, and a
line is not a control; every other line on the map takes
`color-border-strong`. The card says core in words, in the same amber, and so
does the heading over List's Core group. The legend names both colours, so the
amber is never the only thing that says which contexts are core. The card a pick
would open says *zoom in* in `color-primary`, because that is followable.

A context's Neighbours board spends the same amber on the neighbours it works
hand in hand with: those whose `dependencies.md` row names a DDD pattern that
starts with *Partnership*. Their drop, bar and risers, the heading over them, a
partner card's edge and the legend's word take it; every listening line takes
`color-border-strong`. The legend says the colour in words, *Amber: the two work
hand in hand and keep only each other's ids*, so the amber is never the only cue.
The Context map and a context's Neighbours never show at once, so amber's two
meanings never meet on one screen. It is one token, not a second row.

The Requirements page marks the requirement kind in `#8FB4F0`, a soft blue of
its own. It colours the top edge of the card that says what a requirement is, the
word *SHALL* in each requirement's sentence, the edge of the open feature in the
feature list, and the tested part of each feature's bar. The Features page spends
it the same way: a card's *n req · m tested* tally, and the tested part of the
bar in the picked feature's *What it promises* pane. It is not gold, because
none of these is followable, and not teal, which is the Brain's. Each sits beside
the words *Requirement*, *SHALL*, *req* or *n / m* tested, so the blue is never
the only thing that says it.

The Factory map spends the same blue as its check edge: the ready check's pill
edge and its loop bracket ([Map Layout](interaction-guidelines.md#map-layout)), so
a check loop reads apart from the grey agent loops. The pill says *Ready check* and
`↺ n` in words, and the bracket is `aria-hidden` decoration, so the blue is never
the only cue. The Factory tab is a takeover and never shows beside the Domain view,
so the two uses never meet on one screen.

**Why:** the palette has no blue for lines, and the person chose to reuse this one
rather than add a tone.

The Domain page's chapter bar leads each aggregate with a square filled in
`color-primary`, the gold the Model diagram already gives an aggregate root, and
each domain service with a square outlined in `#86C98F`, a green of its own. It is
not `color-success-text`, which says something went well, and not teal, the
Brain's. The square sits beside the unit's name, which says what it is, so a
listener is not told the colour at all.

Model's Fields tab names an enumeration in `#B39DDB`, a lavender apart from the
entity clay, the value-object yellow-green and the gold. The Enums card beside it
names the same enumeration with its values, so the lavender is never the only
thing that says a field takes a fixed vocabulary. Events names each event in
`#EC8E97`, a rose, always in the mono face under the *Event* column or beside the
word *event*. It shares its value with `color-error-text` but never paints a
surface or an outline of an input, so it does not read as an error. A field's
rule count, its *date*, *instant* and *id* badges and the root's status are
information about the chapter, so they stay neutral outlines like the badges
below: *instant* on the raised surface inside its edge, *id* and the status
dashed.

**Information badges are neutral outlines.** These badges on the Domain view's
pages are information about the chapter, not something the product acts on:

- a chapter's date and its feature switch
- a feature's flag or setting chip and its *Proposed* or *Deprecated* mark, on
  Features
- a term's *proposed* or *deprecated* mark, on the Glossary
- a requirement's *Test linked* or dashed *No test linked* mark, on Requirements
- an event's *Documented* or *Emitted* mark, on Model's Events tab

Each is drawn as a neutral
outline: a transparent surface inside a 1px `color-border-strong` edge, with
`color-text-secondary` ink. The rule that filled means the product acts on it
([Badge and chip tones](#badge-and-chip-tones)) therefore holds on these pages
too.

Rules:

- **Never the sole carrier.** An element's tone always sits beside its type
  marker and its kind in words.
- **The Domain view only, with one exception.** These tones are for the Domain
  view behind the [New domain view](../domain/devbook/context.md#new-domain-view)
  switch, and the type marker stays monochrome everywhere else. The one exception
  is `color-domain-requirement`, also the Factory map's check edge.
- **A new tone is argued here.** A kind that needs a tone gains a row in the
  table above, with its contrast, and never borrows a band or a semantic token.
  It may share a row's value only where the two never show at once, and then
  widens that row, as Neighbours' partners widen `color-domain-core-line`.


## Role Tokens

```meta
related: [".devbook/design/design-principles.md#dark-mode-only", ".devbook/design/accessibility.md#contrast"]
```

Two component families need role names the palette does not provide. A chart
needs a series colour, a track, a gridline and a baseline. An integration
affordance needs three states (live, landed and quiet) and the two surfaces the
product acts on.

Like the code theme, these are **themes, not a second palette**. Unlike the code
theme, **every value below is derived.** Each is a `var()` of a palette token, or
a `color-mix()` of one against the surface it is drawn on. None holds a colour of
its own, so the palette does not grow and no value here can disagree with it.
[Dark Palette](#dark-palette) lists the palette, and the diagram
at the top of this file shows where each family takes its values from.

### Badge and chip tones

```meta
related: [".devbook/domain/work/requirements.plan.md#requirement-a-bar-whose-window-ended-with-its-work-open-is-drawn-as-an-alert"]
```

A badge is a value with a class on it, and the class is what says which family
the value belongs to. Each family maps its own vocabulary onto **one shared tone
scale**, so a reader learns the scale once and reads it in every family. The
vocabulary is always the caller's; the tone is always this file's.

`components.css` is the authority on which badge families exist, and this file
is the authority on what any of them may look like.

| Tone | What it means | Palette derivation |
|---|---|---|
| `quiet` | Nothing has happened to it yet — draft, proposed, unset | `color-secondary` ink on `color-background-alt` |
| `live` | In progress, and the product may act on it | `color-primary-light` ink, `color-primary-dark` edge |
| `alert` | Wants attention, but is not a fault | `color-warning` as a **surface** |
| `fault` | Failed, blocked, contradicted, or overdue | `color-error` as a **surface** |
| `settled` | Finished, and correct — done, merged, adopted | `color-success` as a **surface** |
| `archived` | Out of force, and spends no colour: a transparent surface inside a border | `color-border-strong` edge only |

Rules:

- A badge MUST take its tone from this scale. A family that needed a sixth tone
  would be a second palette, which `design-principles.md#dark-mode-only` does not
  allow.
- **Filled means the product acts on it.** `alert`, `fault` and `settled` are
  filled surfaces; everything else is outlined, so a filled chip in a list is
  always the one to look at. A state that is merely information MUST NOT be
  filled.
- **Overdue is a fault, not an alert.** Work still open after its committed
  window has ended is a broken commitment the reader must act on, so it takes
  `fault`. `alert` stays for what wants attention while nothing has been missed
  yet.
- A filled chip takes `color-border-strong` as its boundary rather than a mix of
  its own surface. The semantic tokens are 1.04:1 to 1.31:1 against the raised
  surface, so as boundaries they are invisible. [Integration roles](#integration-roles)
  records the same finding for state chips. The one exception is a `fault` chip,
  which may take its own ink, `color-error-text`, as its boundary. The ink
  already clears its surroundings, and the red edge keeps the chip loud where it
  sits on a coloured surface such as a roadmap bar.
- A badge's text is small, so it MUST clear the 4.5:1 that
  `#contrast-rules-wcag-aa-minimum` sets for supporting text. `color-text-disabled`
  is **not** available to a badge: an out-of-force value is information, not a
  disabled control, and takes `archived` instead.
- Colour MUST NOT be the only carrier. Every badge prints its value as text, and
  a badge carrying a glyph keeps the words beside it (see
  `accessibility.md#iconography-accessibility`).
- **A value in no vocabulary is flagged, not styled.** A folder or family may
  define a vocabulary. A value not in it MUST render verbatim, wear `archived`,
  and name the expected values on its `title`. Painting
  an unrecognised value like every other word would let a typo sit in a file
  indefinitely.
- A status that can be changed MUST be drawn as the same badge as one that cannot.
  A reader must never learn from a colour or a shape that an editable status is a
  different kind of status.
- **A badge that can be followed MUST say so at rest.** Some families draw the
  same value as a link in one place and as plain text in another. An example is
  an alias one host can resolve and another cannot. The followable one takes the
  `live` ink and edge, and the other keeps its quiet treatment. Hover and focus
  are not enough, because a reader who does not already suspect a link never
  finds out. The fill stays out of it: filled means the product acts on it, and
  following a link is the reader acting.
- **`gh` badges are exempt from that rule.** They are already anchors, and their
  state colours are the cue, which is why the rule is worded as it is.

Devbook chapters are the largest consumer of this scale: five folders spell
their lifecycles five different ways. `DevbookStatus`
(`src/Core/Backlog.UI.Components/Devbook/DevbookStatus.cs`) maps each folder's
words onto one set of status tones. Review surface: storybook → *Badges*, and
*Devbook* → **State**.

### Devbook subject states

```meta
related: [".devbook/domain/devbook/domain.md#subject-state", ".devbook/domain/devbook/domain.md#subject-kind", ".devbook/domain/devbook/requirements.md#requirement-a-records-state-is-shown-from-the-apps-store"]
```

The [state](../domain/devbook/domain.md#subject-state) of a decision, a debt record or a
proposal stands beside the chapter's own status, so both take the
[tone scale](#badge-and-chip-tones).

| Subject | `quiet` | `live` | `settled` | `archived` |
|---|---|---|---|---|
| Decision | unset, proposed | | decided | declined |
| Debt | unset, identified | planned, in-progress | resolved | |
| Proposal | unset, draft | approved | accepted | |

- **Approved is live, not settled:** an approved proposal is being built. Accepted is the
  end of it.
- **The kind decides with the word:** the same word may mean something else for another
  subject, so a tone is never taken from the word alone.

Review surface: storybook → *Chapter and file*.

### Impediment state tones

```meta
related: [".devbook/domain/work/domain.impediment.md#impediment-state", ".devbook/domain/work/features.goals.md#tracking-an-impediment", ".devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md"]
```

An [impediment](../domain/work/domain.impediment.md#impediment-state) wears one badge
for its state, taken from the [tone scale](#badge-and-chip-tones) above. The
scale gains no tone: the states map onto the tones it already has.

| State | Tone | Drawn as |
|---|---|---|
| New | `quiet`, plus a dot | Outlined, `color-secondary` ink, and a leading dot in `color-error-text` |
| Reported | `quiet` | Outlined, `color-secondary` ink |
| Escalated | `fault` | `color-error` surface, `color-error-text` ink and edge, and a leading up arrow |
| Being handled | `alert` | `color-warning` surface, `color-text-primary` ink, `color-border-strong` edge |
| Resolved | `settled` | `color-success` surface, `color-success-text` ink, `color-border-strong` edge |

Rules:

- The dot on **New** says nobody has been told yet. It is a non-text mark, and
  `color-error-text` clears the 3:1 such a mark owes on every surface it sits on
  (5.17:1 on `color-background-raised`, the lightest). The dot is hidden from
  assistive technology, because the badge's word already says New. The up arrow on
  Escalated is hidden the same way.
- Reported is outlined because nothing waits on the person: the impediment is in
  someone else's hands. Escalated, Being handled and Resolved are filled, since
  each is a state the person acts on or confirms.
- The state history in an impediment's detail draws each step's marker in the
  ink of its state's row above. A step not reached yet is an empty ring in
  `color-border`, and the word beside it carries the meaning.
- The stand-up's state picker wears the same badge as a read-only state, so an
  editable state and a shown one look alike.

Review surface: storybook → *Progress* → **Goals view**, in the stories
*Impediment New* through *Impediment Resolved* and in *Stand-up*. The phone's
storybook shows it on *Stand-up*, **Badges** and **State list**.

### Goal forecast badges

```meta
related: [".devbook/domain/work/domain.goal.md#goal-forecast", ".devbook/domain/work/features.goals.md#the-goals-view"]
```

A goal's forecast is one of two badges, from the [tone scale](#badge-and-chip-tones).

| Forecast | Tone | Drawn as |
|---|---|---|
| At risk | `fault` | `color-error` surface, `color-error-text` ink and edge |
| On track | `settled` | `color-success` surface, `color-success-text` ink, `color-border-strong` edge |

At risk takes its own ink as its edge, which the tone scale allows a `fault`
chip alone. On track takes `color-border-strong`, as every other filled chip
does, so the two badges differ by more than their hue.

Review surface: storybook → *Progress* → **Goals view** (*At risk*, *On track*).

### Pull request status marks

```meta
related: [".devbook/domain/work/features.goals.md#pull-request-status", ".devbook/domain/repositories/requirements.md#pull-request-status", ".devbook/design/accessibility.md#iconography-accessibility", ".devbook/design/typography-and-layout.md#iconography"]
```

Every pull request row carries two [status marks](../domain/work/features.goals.md#pull-request-status):
its checks and its approvals. Each mark is a Lucide glyph followed by a count,
and both take the mark's ink. A pull request that asks for the reader's review
follows the marks with a "your review" label.

| Mark | Variant | Glyph | Count | Ink |
|---|---|---|---|---|
| Checks | Passed | `circle-check` | `passed/total` | `color-success-text` |
| Checks | Running | `circle-dashed` | `passed/total` | `color-primary-light` |
| Checks | Failing | `circle-x` | `passed/total` | `color-error-text` |
| Approvals | Met | `user-check` | `approvals/required` | `color-success-text` |
| Approvals | Short | `user-check` | `approvals/required` | `color-primary-light` |

Rules:

- The words "checks" and "approvals" MUST NOT be printed on the row. Each mark
  carries them as visually hidden text, together with the variant. The visible
  count is hidden from assistive technology, so a screen reader hears one
  phrase: "9 of 14 checks running", "1 of 13 checks failing", "1 of 2 approvals".
  A failing mark's phrase counts the failed checks; its visible count stays
  `passed/total`, such as `12/13`.
- The glyph is decorative and hidden from assistive technology, per
  `accessibility.md#iconography-accessibility`. The count and the hidden words
  carry the meaning, so the ink is never the sole carrier.
- Running and Short share `color-primary-light`, the `live` ink, because both
  say that the pull request is still moving. A different glyph tells them apart.
- Every ink here measures at least 3:1 as a glyph and 4.5:1 as text on the
  surfaces a row sits on, per the
  [contrast rules](#contrast-rules-wcag-aa-minimum).
- A pull request with no checks, or whose checks total nought, draws no checks
  mark.
- A base branch no rule asks an approval of (required unset or nought) draws the
  `user-check` glyph and the received count alone, in `color-text-secondary`. It
  is spoken "n approvals, none required".
- Where the rules were not read, the count stands alone in the same ink, spoken
  "n approvals", with no verdict.
- Approvals not read at all draw no approvals mark.
- A merged pull request reads "merged" in `color-text-secondary` in place of
  both marks.
- An open or draft pull request requesting the reader's review ends on
  "your review" in `color-text-secondary`, after the approvals mark or where it
  would stand. It carries no glyph and no tone of its own, so the words carry
  the request; a screen reader hears "your review is requested". A merged,
  closed or unknown pull request never shows it.
- The line leads with the pull request's `#n` pill in the `gh` badge family
  ([badge tones](#badge-and-chip-tones)). A row that already names the number
  shows the marks alone.

Review surface: storybook → *Progress* → **Pull request status**.

### Calendar event tones

```meta
related: [".devbook/domain/events/features.md#events-on-the-calendar", ".devbook/domain/calendar/features.md#calendar-view", ".devbook/design/accessibility.md#contrast"]
```

A knowledge event on the Calendar is a bar over the days it spans, and its key
dates are diamonds on their day. Both spend the brand gold and nothing else, so
the calendar gains no colour.

| Mark | Drawn as | Against a day / weekend / outside / today / drop target |
|---|---|---|
| Decided event | `color-primary` fill and 1px edge, `color-text-inverse` ink, semibold | ink on the fill: **9.19:1**; fill: 11.15:1 / 10.68:1 / 11.43:1 / 10.06:1 / 8.83:1 |
| Tentative event | A transparent surface inside a 1px dashed `color-primary` edge, `color-primary` ink | ink and edge: 11.15:1 / 10.68:1 / 11.43:1 / 10.06:1 / **8.83:1** |
| Key date | A hollow diamond, a 2px `color-primary` ring with no fill, before its label in `color-text-secondary` | ring: 11.15:1 / 10.68:1 / 11.43:1 / 10.06:1 / 8.83:1; label: 9.92:1 or more |

The decided bar's words take `color-text-inverse`, the ink the
[contrast rules](#contrast-rules-wcag-aa-minimum) already name for a
`color-primary` fill. At 9.19:1 it clears the 4.5:1 a 12px label owes, so the
product needs no `color-on-primary` while it has one theme.

A tentative bar is the same gold as an edge and an ink, dashed, on no surface.
Decided and tentative differ by a fill and a dash, not a hue. Each bar's words
also say *Going* or *Considering*, so the shape is never the only cue.

A key date is the roadmap milestone's diamond, hollow. Its tooltip names it a
key date.

The binding pair is a tentative bar's ink on a drop target's 12% gold, at
8.83:1; on a plain day every gold here measures 11.15:1.

An event bar is not a badge, so
[*Filled means the product acts on it*](#badge-and-chip-tones) does not bind it.
The fill says the event is settled, as today's ring says which day is today, and
neither is followable.

Review surface: the Calendar in the desktop web harness, with Show events ticked. Its
grid is the Calendar module's, so it has no story (local
[ADR 0099](../arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md) §1).

### Events map marks

```meta
related: [".devbook/domain/events/features.md#events-map", ".devbook/design/color-scheme.md#calendar-event-tones", ".devbook/design/accessibility.md#contrast", ".devbook/design/component-libraries.md#diagram-and-graph-strategy"]
```

The [Events map](../domain/events/features.md#events-map) draws each event twice:
as a pin on the map and as a mark at the start of its list row. Pin and row mark
wear the same tone and, for an upcoming event with a point, the same number. The
tones are the [calendar event tones](#calendar-event-tones), so the map gains no
colour.

| Mark | Drawn as | Number |
|---|---|---|
| Going | `color-primary` fill | `color-text-inverse`, semibold |
| Spotted or Considering | No fill inside a dashed `color-primary` edge: 1px on a row, 2px on a pin | `color-text-primary` |
| Grey: past, Skipped, or Attended and Harvested while still upcoming | No fill inside a solid 2px `color-border-strong` ring | Only while upcoming, in `color-text-secondary` |
| Online | `◎` in `color-text-secondary`, row only | None |
| "No venue yet", a venue with no address, "Address not looked up yet", or address not found | `–` in `color-text-secondary`, row only | None |

A list row sits on `color-background-alt`, and a selected row on
`color-background-raised`. Every ratio is computed with the WCAG 2.1
relative-luminance formula.

| Pairing | Required | On a row | On a selected row | On a pin's plate (`color-background`) |
|---|---|---|---|---|
| `color-primary` fill or dashed edge | 3:1 | 9.68:1 | 7.28:1 | 11.15:1 |
| `color-text-inverse` number on the gold fill | 4.5:1 | 9.19:1 | 9.19:1 | 9.19:1 |
| `color-text-primary` number | 4.5:1 | 15.42:1 | 11.58:1 | 17.75:1 |
| `color-border-strong` ring | 3:1 | **3.45:1** | 2.59:1 ✗ | 3.97:1 |
| `color-secondary` ring, selected row only | 3:1 | — | 5.89:1 | — |
| `color-text-secondary` number or glyph | 4.5:1 | 10.88:1 | 8.17:1 | 12.52:1 |

Rules:

- **The tile colours are not ours.** A pin therefore never touches a tile
  directly. Its mark sits on a `color-background` plate: the plate fills a
  hollow mark, and it shows as a 2px ring around a filled one. Outside the plate
  runs a 1px `color-text-primary` ring. All ratios above are measured against
  that plate, never against a tile.
- **The two rings keep the pin at 3:1 on any tile.** `color-text-primary` and
  `color-background` measure 17.75:1 against each other. WCAG technique
  [C40](https://www.w3.org/WAI/WCAG21/Techniques/css/C40) shows that two colours
  at 9:1 or more guarantee one of them 3:1 against any solid colour. A tile is a
  patchwork of solid fills, so every stretch of the outline has a ring that
  clears 3:1 against the fill beside it.
- **The grey ring turns `color-secondary` on a selected row.** `color-border-strong`
  measures 2.59:1 on `color-background-raised`, below the 3:1 the mark owes. Its
  binding pair at rest is the row, at 3.45:1. Both values are grey, so selecting
  a row changes no tone.
- **"No fill" on a pin means the plate.** A Spotted or Considering pin shows
  `color-background` inside its dashed edge, so its number never sits on a tile.
- **A selected pin's outer ring grows** from 1px to 3px of `color-text-primary`.
  Width, not hue, says selected, and the list row is selected with it.
- **The focus ring is two-tone too.** It is the 2px `color-border-focus` ring with
  a 1px `color-background` ring outside it, 11.15:1 apart. A gold ring alone
  could vanish against a yellow tile.
- **An edge pill wears its pin.** A numbered event outside the view shows as a
  pill on the map's edge in its pin's tone, plate and rings. Grey events are
  unnumbered once past, so a past event never gets a pill.
- **Nothing else touches a tile.** The zoom and fit controls, the legend, the
  tile attribution and the offline note each sit on an opaque
  `color-background-alt` plate. Attribution in `color-text-secondary` measures
  10.88:1 there.
- **Colour is never the sole carrier.** Going and grey differ by a fill, and
  Spotted or Considering and grey by a dash. Every pin's accessible name carries
  its number, title, state, date and venue. The legend names each tone in words.
  The `◎` and `–` glyphs are hidden from assistive technology, because the words
  beside them, such as "Online · not on the map", carry the meaning.
- **Pins stack by weight.** Numbered pins draw above unnumbered ones, and the
  selected or focused pin above all, so a grey pin never hides a number.
- **Pins and edge pills keep out of the controls and the legend.** No pin or
  pill lands under their plates, and pills sit at least 44px apart. A pin that
  would fall under one is drawn as a pill instead.
- **A short map folds its legend.** Below 200px tall the legend card becomes a
  *Legend* button beside the controls, which shows the same words on demand,
  so Fit all keeps the whole map for the pins.
- **The press area outgrows the mark.** A pin presses across 44px while its
  mark draws at 1.75rem.
- **The tooltip stays inside the map.** It flips to the other side of its pin
  when the map's edge would cut it.

The palette gains nothing: every value above is a palette token, used as one.

Review surface: the storybook, Diagrams → **Tile map** (`/diagrams/tile-map`),
and the Events pane in the desktop web harness.

### Chart roles

```meta
related: [".devbook/domain/devbook/requirements.md#requirement-colour-follows-the-type-family"]
```

Measured on `color-background-alt`, which is the card a chart sits on.

| Token | Derivation | Measured |
|---|---|---|
| `chart-surface` | `color-background-alt` | — |
| `chart-series` | `color-primary` | 9.68:1 |
| `chart-ramp-1` | `color-primary` at 45% on the surface | 3.05:1 |
| `chart-ramp-2` | `color-primary` at 60% on the surface | 4.38:1 |
| `chart-ramp-3` | `color-primary` at 80% on the surface | 6.69:1 |
| `chart-ramp-4` | `color-primary` | 9.68:1 |
| `chart-track` | `color-primary` at 20% on the surface | 1.59:1 |
| `chart-grid` | `color-border` | 2.16:1 |
| `chart-axis` | `color-border-strong` | 3.45:1 |
| `chart-ink` | `color-text-primary` | 15.42:1 |
| `chart-ink-muted` | `color-text-secondary` | 10.88:1 |
| `chart-category-1` … `-5` | `color-band-1` … `-5` | as the band hues |

Rules:

- The palette carries exactly one saturated hue, so charts are **single-hue by
  rule**. Part-to-whole takes the ordinal ramp. Two measures or two providers are
  drawn as two charts, never as two series on one plot.
  [Band Identity Tokens](#band-identity-tokens) does not contradict this: that set
  colours an *identity*, which repository a row belongs to, and this rule is about
  a *measure*. A second hue on one plot would say that one quantity is a different
  kind of quantity, which is the claim the single hue exists to avoid.
- **Deviation: category hues on a stack.** A stacked chart whose bands are
  repositories or models, not measures, may ask for `chart-category-*` so each
  band's size reads against its neighbours. Shades of one hue stop doing that past
  two or three bands. Consumer: the dashboard's Sessions part
  (`MetricStackedBars` with `Categorical`).
  - The hues are the band identity set, reused by position, so the palette gains
    nothing.
  - They are drawn only while no band on the chart wears an identity. With the
    header's Colors switch on, a category hue beside a repository's would read as
    one more repository.
  - The legend names every band, so the hue is never the sole carrier.
- **Deviation: category hues on a map and a scatter.** The Technology views
  colour each technology by its type family, which is a kind and not a measure.
  The Clusters map and the Complexity scatter draw many families side by side,
  and shades of one hue cannot tell nine of them apart.
- **The Technology family hues.** Nine `--tech-family-*` aliases name the family
  hues, measured in the table after these rules. `devbook.css` declares them once,
  on `.tech-devbook-pane`, and every Technology view takes its family colour
  from them. Each alias derives from a chart role and never from a semantic
  token, so a framework never reads as an error or as primary. Five category
  hues cannot cover nine families. Three families therefore take a 50% `color-mix()` of
  two category hues, Protocol takes the muted ink and Other takes the axis grey.
  The palette gains nothing.
- On the Clusters map, the lines from a picked technology to what it sits on
  take `chart-series`, and the lines to what uses it take `chart-category-5`.
- Colour is never the sole carrier on the Technology views. A technology that is
  not adopted is drawn hollow, as a ring of its family hue. The map's legend
  names every family and the hollow dot in text.
  `TechnologyFamilyPaletteTests` fails when an alias is declared anywhere but on
  `.tech-devbook-pane`, derives from anything but a `chart-*` role, or a view
  grows a family set of its own.
- Every ramp step clears the 3:1 a non-text mark owes its background. The track
  is deliberately below it, because it is the absence of data rather than data.
- The baseline takes `chart-axis` rather than `chart-grid`, because a baseline
  carries meaning and a gridline does not.

The Technology family hues, measured on `color-background-alt` like the roles
above. A blend's value is the 50/50 sRGB mix of its two band hues. Every hue is
a non-text mark and clears the 3:1 it owes.

| Alias | Derivation | sRGB | Measured |
|---|---|---|---|
| `tech-family-framework` | `chart-category-2` | `#7FD1C1` | 9.13:1 |
| `tech-family-platform` | `chart-category-3` | `#9BD17F` | 9.15:1 |
| `tech-family-runtime` | `chart-category-4` | `#F0A868` | 8.13:1 |
| `tech-family-language-package` | `chart-category-3` and `-4`, 50% each | `#C6BD74` | 8.41:1 |
| `tech-family-library-tool-plugin` | `chart-category-5` | `#8595AD` | 5.34:1 |
| `tech-family-skill` | `chart-category-4` and `-5`, 50% each | `#BB9F8B` | 6.50:1 |
| `tech-family-agent-service-format` | `chart-category-2` and `-5`, 50% each | `#82B3B7` | 7.03:1 |
| `tech-family-protocol` | `chart-ink-muted` | `#CED4DA` | 10.88:1 |
| `tech-family-other` | `chart-axis` | `#737379` | 3.45:1 |

The binding pair is Other at 3.45:1. The weakest blend is Skill at 6.50:1. A
blend's sRGB value rounds each channel's half up, and its ratio is measured
before that rounding.

### Integration roles

```meta
```

Measured on `color-background-alt`, which is what a state chip sits on.

| Token | Derivation | Measured |
|---|---|---|
| `integration-surface` | `color-background-alt` | — |
| `integration-ink` | `color-text-primary` | 15.42:1 |
| `integration-ink-muted` | `color-text-secondary` | 10.88:1 |
| `integration-ink-quiet` | `color-secondary` | 7.83:1 |
| `integration-ink-off` | `color-text-disabled` | exempt |
| `integration-edge` | `color-border` | 2.16:1 |
| `integration-edge-strong` | `color-border-strong` | 3.42:1 |
| `integration-live` | `color-primary-light` | 11.27:1 |
| `integration-live-edge` | `color-primary-dark` | 7.19:1 |
| `integration-alert-surface` | `color-warning` | ink on it: 13.2:1 |
| `integration-fault-surface` | `color-error` | ink on it: 16.8:1 |
| `integration-ai-surface` | `color-primary` at 12% on the surface | ink on it: 12.9:1 |
| `integration-ai-edge` | `color-primary` at 55% on the surface | 4.1:1 |

Rules:

- `color-text-disabled` is **not** the quiet-state ink. It measures 3.43:1 here,
  and a closed pull request is information rather than an unavailable control, so
  quiet states take `color-secondary`. The disabled token stays on disabled
  controls, which is the one place `#contrast-rules-wcag-aa-minimum` exempts it.
- The two filled chips take `integration-edge-strong` as their boundary rather
  than a mix of their own surface. `color-warning` is 1.31:1 and `color-error`
  1.04:1 against this surface, so as boundaries they are invisible. The semantic
  tokens are backgrounds, as this file requires.
- `integration-edge` misses the 3:1 a component boundary owes its surface. That
  is the inherited `color-border` gap recorded in
  [TDR 0020](../arc42/tdr/0020-color-border-misses-the-3-to-1-boundary-contrast.md). It is acceptable
  in this family only because an edge is never a sole carrier. Every chip also
  has a stroked icon at or above 3:1 and a text label.
- `integration-ai-edge` is the tint that says a machine wrote something. It is a
  mix, not a new hue, because the palette carries one saturated hue and
  this file forbids inventing a second semantic set to get another.
- A provider mark MUST be drawn on an affordance exactly when the work it names
  leaves this application. That work is a hand-off to a Claude or GitHub Copilot
  session, or the session that comes back to be tracked.
- A provider mark MUST NOT be drawn on the product's own AI features, whose output
  is attributed to "AI" and to no vendor. The mark is the reader's only cue that
  something went somewhere; it is not a logo.

A new role token MUST be derived from a palette token. A family that needed a
value of its own would be a second palette, which
`design-principles.md#dark-mode-only` does not allow.

## Contrast Rules (WCAG AA minimum)

```meta
related: [".devbook/design/accessibility.md#contrast"]
```

WCAG 2.1 AA is the **minimum** bar; the org guide targets AAA for primary body
text. Every color pairing MUST be verified against these rules.

| Pairing | Minimum ratio | Notes |
|---|---|---|
| `color-text-primary` on `color-background` | **7:1** (AAA target) | Primary content must be maximally legible. |
| `color-text-secondary` on `color-background` / `color-background-alt` | **4.5:1** (AA) | Supporting text and chrome. |
| Foreground text/icons on any `color-*` semantic surface | **4.5:1** (AA) | Semantic surfaces are backgrounds; pick a passing foreground. |
| Large text (≥ 24 px, or ≥ 18.66 px bold) | **3:1** (AA) | Applies to headings only. |
| Focus ring (`color-border-focus`) vs adjacent background | **3:1** | Non-text contrast for focus visibility. |
| UI component boundaries (`color-border`) vs adjacent surface | **3:1** | Non-text contrast for perceivable controls. |

A token's **binding pair** is the pairing, among those it is measured in, with
the smallest margin over the ratio it owes. It fails first when a surface or the
token moves, so this file reports it and a change re-measures it.

Rules:

- `color-text-disabled` is **exempt** from contrast requirements — it
  intentionally signals unavailability.
- State MUST NOT be conveyed by color alone; always pair color with text, icon,
  or shape (see `accessibility.md`).
- On `color-primary` fills, use `color-text-inverse` for label text.

## Elevation by Color

```meta
related: [".devbook/design/design-principles.md#dark-mode-only"]
```

| Elevation level | Surface token | Typical use |
|---|---|---|
| Base (0) | `color-background` | Page / editor canvas |
| Raised (+1) | `color-background-alt` | Cards, sidebars, list rows, panels |
| Overlay (+2) | `color-background-raised` | Dropdowns, popovers, dialogs, command palette |
| Scrim | `color-background-overlay` | Behind modals and side drawers |

Rules:

- Elevated surfaces MUST use the raised surface token as the primary elevation
  cue. Shadows are secondary.
- Shadow tokens (see `typography-and-layout.md#shadows-and-elevation`) MAY be
  layered under overlays but MUST have reduced opacity in dark mode (~30% less)
  so they do not muddy the surface.
- Do not stack more than two surface steps in a single visual context; if more
  depth is needed, reconsider the layout.

## Per-Stack Token Mapping

```meta
related: [".devbook/design/component-libraries.md", ".devbook/arc42/04-solution-strategy.md#technology-choices"]
```

The **same logical token set** is the shared layer across all channels. Each
stack maps token names to its native theming mechanism. Names MUST match exactly
(kebab-case here; adapt casing per platform convention but keep the stem).

| Logical token | Desktop (.NET MAUI Blazor Hybrid, CSS custom property) | Mobile — .NET MAUI (Resources) | Web / webview (CSS custom property) |
|---|---|---|---|
| `color-primary` | `--color-primary: #F2C14E;` | `<Color x:Key="ColorPrimary">#F2C14E</Color>` in `Resources/Styles` | `--color-primary: #F2C14E;` |
| `color-background` | `--color-background: #121214;` | `<Color x:Key="ColorBackground">#121214</Color>` | `--color-background: #121214;` |
| `color-text-primary` | `--color-text-primary: #F8F9FA;` | `<Color x:Key="ColorTextPrimary">#F8F9FA</Color>` | `--color-text-primary: #F8F9FA;` |
| `color-border-focus` | `--color-border-focus: #F2C14E;` | `<Color x:Key="ColorBorderFocus">#F2C14E</Color>` | `--color-border-focus: #F2C14E;` |

Rules:

- **One source of truth:** a single token definition file per stack, generated
  from this table — do not scatter literals across components.
- **Dark only:** desktop's CSS custom properties and mobile's MAUI resource
  dictionary MUST define only the dark theme (or a single default dictionary);
  do not ship a `Light` theme.
- **No raw literals in components:** components reference the keyed resource /
  CSS variable, never the hex value.
- **Webview parity:** the VS Code / Visual Studio webview MUST expose the same
  `--color-*` custom properties so shared web components render identically. Where
  a webview also runs inside an IDE theme, product tokens take precedence over
  host theme variables for content surfaces.
- A build-time token pipeline (e.g. a shared JSON/Style Dictionary source
  emitting XAML + CSS) is the recommended mechanism to keep the three stacks in
  sync. Only the web stack has tokens today;
  [TDR 0023](../arc42/tdr/0023-the-per-stack-token-mapping-is-web-only.md) records the gap.

## Materialization

```meta
related: [".devbook/design/README.md#living-reference-the-ui-storybook"]
```

Where these tokens are declared and what checks them is in
[Colour tokens](../arc42/05-building-block-view.md#colour-tokens). The gaps are
debt records [TDR 0020](../arc42/tdr/0020-color-border-misses-the-3-to-1-boundary-contrast.md)
and [TDR 0023](../arc42/tdr/0023-the-per-stack-token-mapping-is-web-only.md).
