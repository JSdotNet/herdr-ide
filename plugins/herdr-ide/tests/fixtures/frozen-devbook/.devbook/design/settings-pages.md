# Settings Pages

```meta
related: [".devbook/design/interaction-guidelines.md#auto-save-no-save-buttons", ".devbook/design/interaction-guidelines.md#empty-loading-and-error-states", ".devbook/design/accessibility.md#keyboard-navigation", ".devbook/design/typography-and-layout.md#border-radius-and-width", ".devbook/design/color-scheme.md#badge-and-chip-tones", ".devbook/arc42/05-building-block-view.md"]
```

```mermaid
flowchart TD
  Panel["Panel"] --> Header
  Panel --> Menu["Menu of three groups"]
  Panel --> Page["Page, beside the menu"]
  Header --> Back["Way back"]
  Header --> Title["Eyebrow over headline"]
  Header --> Chip["Saved chip"]
  Header --> Search["Search"]
```

> The Settings screen is one panel. Its header names the group and says the
> page's state in one sentence. Every page has its own address, saves as you go, and declares the card titles
> the search reads. A module that registers a page follows this chapter, so its
> page reads as one of the screen's own.

This chapter records the pattern as it shipped. How the screen is built is in
[the Settings screen paragraph of the building block view](../arc42/05-building-block-view.md).

## Panel and Header

```meta
related: [".devbook/design/typography-and-layout.md#shadows-and-elevation", ".devbook/design/accessibility.md#target-sizes-and-text"]
```

The screen is drawn inside the Insights panel, so the two full-page surfaces
read as one family. The header runs from the way back on the left, through the
eyebrow over the headline, to the saved chip beside the search.

| Part | What it shows | Rule |
|---|---|---|
| Panel | `border-radius-lg`, `color-background-alt` mixed into `color-background`, `shadow-md` | A settings page MUST NOT draw a panel of its own inside the frame. |
| Way back | An arrow, 44 × 44 px, to the tasks | Its accessible name MUST be said in words (`Back to your tasks`); the arrow is `aria-hidden`. |
| Eyebrow | `Settings · <group>` | The group half MUST be the menu group's label, so the eyebrow and the menu never disagree. |
| Headline | The frame's `h1`, one sentence | See *Headline*. |
| Saved chip | A check and `Saved as you go` | Always drawn. It is the screen's statement that no save button exists. |
| Search slot | The search field | Drawn empty when nothing fills it, so the header keeps its shape. |

**Panel:** the page's region has no border, radius, padding or surface, so its
cards sit directly on the panel.

Rules:

- The page's own outline starts at `h2`. The frame owns the only `h1`.
- The header's right-hand cluster MUST wrap under the headline in a narrow
  panel rather than squeeze the sentence.

## Headline

```meta
```

The headline is one sentence that says the page's state, not its name. Examples
are how many features are on, which AI providers report usage, and how many
accounts this machine can speak as. A page that writes no sentence shows its
title. A page open but hidden behind another writes nothing.

Rules:

- A page that has a state worth counting MUST write a headline sentence. A
  page whose state is a list says how long the list is.
- The headline MUST be one sentence, computed from the store on each render, so
  it moves in the same render as the control that changed it.
- A page MUST NOT render a heading of its own that restates the headline.
- Navigation focuses the headline (`tabindex="-1"`) so a screen reader announces
  the page. The headline draws no focus outline for it: it is never a tab stop,
  and a ring would cover the eyebrow on every page load. This is a
  focus-visibility exemption under
  [Focus Visibility](accessibility.md#focus-visibility); every control on the
  page keeps its own ring.

## Saved as You Go

```meta
related: [".devbook/design/interaction-guidelines.md#auto-save-no-save-buttons", ".devbook/design/design-principles.md#no-save-buttons--auto-save-everywhere"]
```

Settings keep the product rule in `interaction-guidelines.md#auto-save-no-save-buttons`
with one sharpening: a typed field commits on **blur or Enter**, and a switch,
select or radio commits on change.

- A settings page MUST NOT draw a Save, Apply or Cancel button. Actions that do
  something other than store a value are allowed, such as Add account, Test
  connection and Remove repository.
- A field whose value is refused says so in a status line beside it
  (`role="status"`), with the input drawn in its error state. The value is not
  stored, and nothing else on the page changes.

## Menu Groups

```meta
related: [".devbook/design/interaction-guidelines.md#group-shape-says-cardinality"]
tests: [e2e:dotnet:Backlog.EndToEndTests.SettingsTests.A_page_opens_by_address_and_menu_back_returns_find_reveals_a_card_and_a_phone_gets_the_list]
```

The menu lists every page under one of three groups, in this order:

| Group | Holds |
|---|---|
| Workspace | What the whole app works with: Features, Storage & backup, Repositories, GitHub accounts. |
| AI | The providers the app reads usage and cost from, and the pages about pricing a run. |
| Product areas | One page per area of the product that has settings of its own. |

In AI and Product areas the app-wide pages come first, then the module pages in
their declared order. Events is the one app-wide page in Product areas: it holds
the Azure Maps key, which belongs to the map rather than a module.

Workspace merges the shell's pages and the module pages it holds by their
declared order, the shell's page first on a tie. Repositories and GitHub
accounts are module pages, Repositories', and keep their place after Storage &
backup, so the menu reads Features, Storage & backup, Repositories, GitHub
accounts.

Rules:

- A page about one area of the product MUST be in Product areas. A page MUST
  be in AI only when it configures a provider or the price of a run.
- A module page MAY be in Workspace only when it configures what the whole app
  works with, as the repositories and the GitHub accounts are.
- A group with no page on offer is not drawn.
- Every menu item is a link to the page's address, never a button. The page on
  screen carries `aria-current="page"` and the raised surface; on `settings`,
  where no page is chosen, see *Phone Width*.
- The group label is a paragraph the list names through `aria-labelledby`, not
  a heading, so the menu does not interleave with the page's outline.

## Badges and the Off State

```meta
related: [".devbook/design/color-scheme.md#badge-and-chip-tones", ".devbook/design/typography-and-layout.md#type-scale"]
```

A menu item may carry a short value on the right of its name: a count or a
state, drawn in `color-text-secondary` at `font-size-xs` with tabular figures.
It is text, not a pill.

| Page | Badge |
|---|---|
| Features | On over total, `9/19` |
| AI providers | Providers set up over the providers the page offers, `1/2` or `2/2`; page and badge absent while usage metrics are off |
| Repositories, GitHub accounts | The count, zero included |
| Storage & backup | None |
| Inbox | Routing rules, zero included |
| Connectors | Connected task sources, zero included |
| Model prices | Models with a price, zero included; none until the table is read |
| Devices | `Paired` or `Not paired`; a credential the service refused reads as `Not paired` |
| A module page whose feature is off | `Off` |
| Any other module page | Its own value, or none |

Rules:

- A badge MUST be a count, a fraction, a state of one or two words, or `Off`.
  It MUST NOT be a sentence; the headline is where a sentence goes.
- A count of zero is drawn as `0`: an empty list says so.
- A badge MUST count only what its page shows. The AI providers badge counts the
  providers the page draws a tile for under the features as they stand. It keeps
  the previous GitHub connection answer while a re-check runs.
- An empty badge draws nothing, not an empty pill.
- The menu follows a setting changed anywhere: this screen, another window or a
  sync.
- A module page whose feature is off MUST stay in the menu with the `Off`
  badge. Opening it shows one note in place of the page, with the link to
  Features: *<feature> is turned off. Turn it on on the Features page to use
  these settings.* Turning the feature back on starts the page afresh.
- `Off` wins over the page's own badge.
- AI providers is the exception: with usage metrics off it has nothing left to
  set, so the menu leaves it out rather than showing `Off`.

## Card Titles and Search

```meta
related: [".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/design/accessibility.md#keyboard-navigation"]
tests: [e2e:dotnet:Backlog.EndToEndTests.SettingsTests.A_page_opens_by_address_and_menu_back_returns_find_reveals_a_card_and_a_phone_gets_the_list]
```

The search narrows the menu to the pages whose title, or one of whose
**declared card titles**, holds what is typed, ignoring case. Only titles are
searched, never a field's label or what a page draws, so the search answers
without rendering a page.

- Every page MUST declare the titles of the settings cards it draws, in the
  order it draws them. A change that adds, renames or drops a card MUST change
  that list in the same change, and a test MUST prove the declared list equals
  the drawn titles.
- A page MUST declare only the cards it currently draws. A card a feature
  leaves undrawn is not declared while that feature is off, so the search never
  lists it and its `#card-<slug>` address names nothing.
- A switched-off page is matched on its title alone: it draws only the note, so
  none of its cards is there to reveal.
- While the search has text, a matched page lists the matched cards under its
  menu link, each a link to `settings/<page>#card-<slug>`. Following one opens
  the page, scrolls the card into view and lights its border in
  `color-border-focus` for a moment, with no fade under reduced motion.
- A search that keeps no page says `No setting matches "<text>".` in the menu's
  place, as a status.
- The search filters on every keystroke; Escape clears it.

## Settings Card

```meta
related: [".devbook/design/typography-and-layout.md#border-radius-and-width", ".devbook/design/accessibility.md#screen-reader--announcements"]
```

A page is a column of settings cards in a grid that wraps them into columns of
at least 22 rem and caps each at 640 px.

| Part | Rule |
|---|---|
| Title | `h2` by default. It MUST be one of the page's declared card titles. |
| Description | One or two sentences under the title saying what the card is for. |
| Action | One control for the whole card, in the header's corner: Add, Test connection, a count. |
| Body | The controls. |
| Surface | `color-background-alt`, `border-radius-md`, a hairline `color-border`. |

**Title:** it names the card's region, so a screen reader's landmark list reads
as the page's list of cards.

Rules:

- A settings page MUST draw its sections as the shared settings card, not the
  general card and not a hand-rolled section: the card's title is what the
  search reveals.
- A card's title MUST name the thing configured (`Claude usage API`,
  `Where the backlog is stored`), never an instruction.
- A card SHOULD hold one subject. Two vendors, two credentials or two failure
  modes are two cards, each with its own status line.

## Figure Tiles

```meta
related: [".devbook/design/typography-and-layout.md#type-scale"]
```

A page whose state is a few figures shows them first, as a row of the shared
figure tile before any card. Features has two tiles: Turned on, and Unfinished
and on. AI providers has one tile per AI provider, Claude usage and GitHub Copilot usage, and the Backup card shows
its figures in a grid of tiles.

- A figure MUST be the shared figure tile; a page MUST NOT draw a figure in a
  card's prose.
- Each tile carries a label, the figure, and at most one footnote or trend line.
  The figure MUST be named by its label, so nothing is carried by colour.
- Tiles repeat what the headline counts at a glance; they MUST read the same
  store, so the headline and the tiles never disagree.

## Lists That Expand in Place

```meta
related: [".devbook/design/interaction-guidelines.md#action-density-and-overflow", ".devbook/design/accessibility.md#keyboard-navigation", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md"]
```

A setting that is a list of things each with its own settings, such as
repositories or GitHub accounts, shows one row per thing. It opens that thing's
editor in place, under its row.

| List | Row | Opens with |
|---|---|---|
| Repositories | A table row: alias with its colour mark, folder, devbook, account | An `Edit` button in the row, which reads `Done` while open |
| GitHub accounts | The whole row is a button: avatar initial, login, a meta line | The row itself |
| Agents (MCP server) | A grant row: name, a role · source · last-used line, scope chips | An `Edit scopes` button in the row, which reads `Done` while open |
| Paired devices (Devices) | A grant row without scope chips: name, then a line of `This device` (on its own row) · `Registered with GitHub sign-in`, `Paired by this device`, `Paired by <name>; revoke it there` or `Paired by a device that is no longer listed` · the date added | No editor; `Revoke` only, on the rows this desktop paired |

Rules:

- The row MUST say what each thing is without opening it: where it lives, what
  it reads, which account it uses.
- A row's state MUST be the one its open editor would report. An account row
  reads `Active`, `Signed in` or `Not signed in` from the same credential check
  the account's card makes. The page's headline counts only the accounts whose
  credential resolves: a login added that this machine cannot sign in as is
  listed, but not counted.
- At most one row is open at a time; opening one closes the other.
- The opening control carries `aria-expanded`, and `aria-controls` naming the
  editor while it is open.
- The editor opens directly under its row, spanning the row's full width, as a
  card with its own title and its destructive action in the header. The action
  that keeps everything comes first (Rename), and the one that keeps nothing
  comes last (Remove repository, Forget this account).
- Opening or closing the editor MUST NOT resize a row. A list laid out as a
  grid keeps one column template in both states. The GitHub accounts list is
  `repeat(auto-fill, …)`, never `auto-fit`. A lone account is therefore one
  track wide whether its card is closed or open.
- A table that is too wide scrolls sideways inside its own frame; the page never
  scrolls sideways.
- A list with nothing in it says so in a sentence, and what happens meanwhile,
  not with an empty table: *No account yet. Every call goes out as whichever
  account this machine is signed in as.*
- The Agents card bends the editor rule: its editor is the agent's switches alone,
  with no title of its own, and Revoke stays in the row's actions. A row's whole
  editor is one set of switches, and the row already names the agent. The built-in
  Unauthenticated row, last on the card, has no Revoke: it holds no token, and
  switching every scope off closes it (local ADR 0093 §13).
- The Paired devices card bends the editor rule the way the Agents card does, with
  no editor at all. Revoke appears only where the sync service would accept it:
  never on this device's own row, and never on a row another device paired, whose
  line names that device instead. One row asks at a time. While one revocation
  runs, every other row's Revoke is drawn disabled. A failed revocation says why
  in its own row (local ADR 0093 §17).
- A destructive act on a row MUST be confirmed in place, in the row's own actions:
  the sentence says what happens, then the act again and Keep. The Agents card's
  Revoke asks *Revoke <name>? Its sessions lose access now.* The Devices card's
  Revoke asks *Revoke <name>? It can no longer sync your backlog.* No dialog opens.

## Phone Width

```meta
related: [".devbook/design/typography-and-layout.md#layout-grid-and-breakpoints", ".devbook/design/accessibility.md#target-sizes-and-text"]
tests: [e2e:dotnet:Backlog.EndToEndTests.SettingsTests.A_page_opens_by_address_and_menu_back_returns_find_reveals_a_card_and_a_phone_gets_the_list]
```

The menu and the page sit side by side while the panel has room for both. Below
`50.25rem` the screen shows one of them, and the address decides which. That
width is the menu's `13.75rem` basis, the `spacing-lg` gap and the page's `35rem`
basis. The width is the frame's own, never the window's: Settings beside an
open pane is as narrow as on a phone.

| Address | Below `50.25rem` the screen shows |
|---|---|
| `settings` | The grouped list, with `Settings` as the `h1`; details below. |
| `settings/<page>` | The page alone at full width, with no menu and no search. |

- **`settings`:** each group's pages sit in one rounded card on
  `color-background-alt`, with rows divided by a hairline. The rows are 52 px,
  with the badge and a chevron. The search has a row of its own above the groups.
  The header reads `Settings` in the `h1` with no eyebrow, in place of the
  default page's headline and group. No row is marked current, by surface or by
  `aria-current`.
- **`settings/<page>`:** the way back goes to `settings`, named
  `Back to all settings`, in place of the way back to the tasks.

Rules:

- A module page MUST lay out within the page column at any width down to the
  phone's, with no fixed width; use the wrapping card grid.
- The switch is CSS only: both ways back are in the markup and the stylesheet
  shows one, so a hidden link is out of the tab order too.
- A matched card under a row is a 44 px target of its own.
- On `settings` no menu link carries `aria-current`, at any width: the list
  heading's swap is CSS, an attribute is not. Wider, where Features sits beside
  the menu, its link keeps the raised surface and names itself current in a
  `sr-only` note the phone-width rule hides.
- The list's `Settings` is the text of the one `h1`, swapped for the default
  page's headline by the same rule, never a second `h1`. Navigation focuses the
  first `h1` in the document, and a hidden one would take that focus nowhere.
- Below 720 px an open editor's header stacks its title over its actions, each
  as tall as its content and aligned to the start. It has no fixed height and
  no flex basis on the title side, which a column reads as one.

## Addresses

```meta
related: [".devbook/design/interaction-guidelines.md#shell-header"]
tests: [unit:dotnet:Backlog.Desktop.UI.UnitTests.SettingsSearchMatchingTests.Every_card_has_its_own_fragment_on_its_page, e2e:dotnet:Backlog.EndToEndTests.SettingsTests.A_page_opens_by_address_and_menu_back_returns_find_reveals_a_card_and_a_phone_gets_the_list]
```

Every page has an address, `settings/<page>`. Choosing a page navigates, so Back
returns to the page before and any part of the app can link to a page.

| Address | Opens |
|---|---|
| `settings` | Features beside the menu; the grouped list at phone width |
| `settings/<page>` | That page |
| `settings/<page>#card-<slug>` | That page with the named card brought into view. |
| `settings?page=<page>` | That page; the older link form, still honoured |
| A page nothing offers | Features |

**`settings/<page>#card-<slug>`:** the slug is the card title in lower case,
every run of other characters one hyphen.

Rules:

- A page's address MUST be stable and lower-case. It MUST NOT take one of the
  app-wide or Workspace pages' (`features`, `ai`, `storage`, `accounts`,
  `repositories`), which win a collision and leave the other module page out.
- A link to a page MUST use the address above, never the query string.
- Two cards of one page MUST NOT make the same `#card-<slug>`, or the second could
  never be revealed.
- A page opened once stays alive, hidden, while another is on screen, so a
  half-typed field survives a move. It is not redrawn while hidden.

## Registering a Page

```meta
```

A module's page meets each of these, from the sections above; how it registers
is in [the Settings screen paragraph](../arc42/05-building-block-view.md):

1. A stable lower-case address, a title and a menu group.
2. Its card titles, equal to the cards it draws.
3. A headline sentence when its state is worth counting.
4. Settings cards in the wrapping grid; figures as the shared figure tile; a
   list of things as rows that expand in place.
5. No save button; fields commit on blur or Enter.
6. A badge of an allowed shape, when the menu should show a count or a state.

## Materialization

```meta
```

Where the pattern lives in code is in [the Settings screen paragraph](../arc42/05-building-block-view.md)
and [UI Components](../arc42/05-building-block-view.md#ui-components). The storybook's
*Settings frame*, *Settings menu*, *Settings card* and *Agents* pages show these
parts, and each links back to its sections here.
