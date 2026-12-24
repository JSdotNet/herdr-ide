# Interaction Guidelines

```meta
related: [".devbook/design/design-principles.md#no-save-buttons--auto-save-everywhere", ".devbook/design/accessibility.md", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync"]
```

> Binding interaction rules for the Backlog product:
>
> - auto-save
> - drag-and-drop reordering with keyboard equivalents
> - responsiveness
> - feedback and motion
> - the empty, loading and error states
> - the desktop shell, the phone tab bar and the phone Inbox
> - the combobox, popover button, action density and timelines
>
> Motion tokens and interaction patterns were adapted from the JSdotNet design style guide (`04-motion-and-interaction`,
> `09-interaction-patterns`). Conflict handling follows the last-write-wins rule in
> `.devbook/arc42/08-crosscutting-concepts.md#storage-and-sync`. Token names are
> declared in `color-scheme.md` and `typography-and-layout.md`.

## Auto-Save (No Save Buttons)

```meta
related: [".devbook/design/design-principles.md#no-save-buttons--auto-save-everywhere", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync"]
```

```mermaid
flowchart LR
    E[Edit] --> U[UI updates at once]
    U --> K{Kind of change?}
    K -- continuous text --> D[Debounce, or flush on blur, navigation or close]
    K -- discrete --> W[Write local Markdown]
    D --> W
    W -- written --> S[Background sync]
    W -- failed --> F[Roll back or error toast]
```

`design-principles.md#no-save-buttons--auto-save-everywhere` sets the rule that
the product has no save affordance.

### Save Timing and Debounce

```meta
related: [".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md"]
```

| Rule | Requirement |
|---|---|
| Text debounce | Continuous text edits MUST auto-save **500 ms–1000 ms** after the last keystroke (recommended default 750 ms). |
| Idle/blur flush | A pending save MUST be flushed immediately on field/editor **blur**, on navigation away, on app background or close, and when the main window hides to the tray, which flushes the same way a close does. |
| Discrete actions | Discrete changes (reorder, toggle, checkbox, metadata edit, drop) MUST save **immediately** (no debounce). |
| Max in-flight latency | If a save has no acknowledgement within ~5 s, the indicator MUST move from `Saving` toward `Offline`/retry. |
| Local-first ordering | Update UI (optimistic) → write local canonical Markdown → background sync; editing MUST NOT wait on sync. |
| Commit-on-leave text | A short entry that can be taken back — a rename, a margin remark — has no debounce. Enter, Tab or blur commits it; Shift+Enter adds a newline where the entry takes several lines; Escape reverts to the last committed text. A debounced save would leave Escape nothing to revert. |

The indicator must never look stuck while a save is in flight.

#### Margin remarks

A margin remark (local ADR 0087 §8) follows the commit-on-leave row: no Save, no
Cancel.

| Act | Result |
|---|---|
| Enter, Tab, or focus leaves the box | Commits; unchanged text writes nothing |
| Shift+Enter | Newline in the box |
| Escape | Reverts the box; the hosting pane stays open |
| Fresh draft closed empty or with Escape | Discarded |
| Existing remark cleared and committed | Deleted, never stored blank |
| Text selected in a block that takes remarks | A floating comment button beside the selection opens a draft on the block where the selection starts |
| A draft opened with words selected in its block | Keeps them as its quote, muted above the body and clamped to three lines |
| Ctrl+Alt+M with such a selection | The floating button's press, shown or not |

A remark's reply box keeps these keys with one exception: focus leaving it posts
nothing. Only one box, edit or reply, is open at a time.

| Act in a reply box | Result |
|---|---|
| Enter or Tab | Posts the reply last under the remark; its resolved state stays |
| Shift+Enter | Newline in the box |
| Focus leaves the box | Posts nothing; the box stays open with its draft |
| Escape | Closes the box, posting nothing; the hosting pane stays open |
| Enter or Tab with nothing typed | Closes the box; nothing is posted or deleted |

**Why:** a posted reply cannot be edited or deleted, so it is not an entry that can
be taken back, and the commit-on-leave row does not cover it.

### Optimistic UI

```meta
```

| Rule | Requirement |
|---|---|
| Immediate reflection | The UI MUST reflect the change instantly, before persistence completes. |
| Non-blocking | Auto-save MUST NOT block typing, navigation, or further edits. |
| Rollback on failure | A failed local write MUST be rolled back or flagged with an error toast, never silently dropped. |

### Save-State Indicator Vocabulary

```meta
```

A single, always-visible save-state indicator communicates persistence. The
vocabulary is **fixed and identical across all channels**.

| State | Label | Icon | Surface / color | Meaning |
|---|---|---|---|---|
| Idle / saved | `Saved` | `check-circle` | `color-text-secondary` on base surface | All changes persisted locally (and synced if online). |
| Kept as a draft | `Draft kept on this device` | as `Saved` | as `Saved` | The edit is kept on this device only, where nothing carries it on. |
| Saving | `Saving…` | `loader-2` (spin; static under reduced motion) | `color-text-secondary` | A write/sync is in flight. |
| Offline | `Offline — changes saved locally` | `cloud-off` | `color-info` surface | No connectivity; edits are safe locally and will sync on reconnect. |
| Conflict | `Conflict resolved` / `Review conflict` | `alert-triangle` | `color-warning` surface | A concurrent edit was reconciled (see conflict handling). |
| Error | `Couldn't save` + retry | `x-circle` | `color-error` surface | A local write failed; retry offered. |

Rules:

- The indicator MUST be visible without user action and MUST NOT be a button
  that triggers saving.
- `Saved` is the resting state; it MUST NOT nag (no persistent green banner) —
  it settles to a quiet `color-text-secondary` state.
- State transitions use motion per `#motion-and-reduced-motion`.
- Screen-reader announcements for save state are specified in
  `accessibility.md#screen-reader--announcements`.
- `Draft kept on this device` replaces `Saved` wherever an edit that landed is
  not on its way anywhere else: `Saved` would say it reached its destination.
  The Factory map is the first surface to use it ([Factory Map](#factory-map)).
  The shared `SaveIndicator` shows it as its `Saved` state with other words, so
  it adds no state to the ones TDR 0005 counts.

The shared `SaveIndicator` falls short of this vocabulary: see
[TDR 0005](../arc42/tdr/0005-the-save-indicator-builds-three-of-five-states-under-other-words.md),
[TDR 0006](../arc42/tdr/0006-the-save-indicator-has-no-offline-or-conflict-state.md) and
[TDR 0007](../arc42/tdr/0007-the-icon-set-has-no-size-tokens-and-lacks-the-status-icons.md).

### Undo and History

```meta
related: [".devbook/arc42/05-building-block-view.md#content-editing", ".devbook/arc42/tdr/0017-the-live-editors-undo-stops-at-a-task-checkbox.md"]
```

| Rule | Requirement |
|---|---|
| Undo always available | With no save gate, **undo/redo** (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z) MUST cover content edits and reorder actions. |
| Reorder is undoable | A drag-and-drop or keyboard reorder MUST be a single undoable step that restores the previous order. |
| History granularity | Undo history SHOULD be per-document and coalesce keystrokes into steps of about one word, as listed below. |
| AI edits reversible | AI-applied changes MUST be undoable like any other edit (see `design-principles.md#ai-first-surfaces`). The person restores an agent's change set ([ADR 0086 §9](../arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md)). |
| Version history | Each change set's prior documents are kept 90 days ([ADR 0086 §11](../arc42/adr/0086-local-persistence-sqlite-units-of-work-and-the-change-journal.md)); at minimum session-level undo MUST exist. |

In the live Markdown editor, one step lasts while the person keeps doing the same thing in
the same place. A new step MUST start:

- at a word start: a space or line break typed first in the block or after a character that
  is neither;
- when typing turns into deleting, or back;
- when a selection is typed over, and for what is typed after it;
- when the person types or deletes somewhere else in the block;
- for a paste, and for what is typed after it;
- after the caret leaves the block, or the block takes in a neighbouring one;
- for a ticked task, and after an undo or redo.

A step MUST NOT end on a clock. A pause would split a word typed slowly and merge a sentence
typed fast, while one undo is expected to take back about a word.

### Conflict Handling

```meta
```

This section follows the architectural rule that **new items always create and edits
are last-write-wins** (`.devbook/arc42/08-crosscutting-concepts.md#storage-and-sync`).

| Rule | Requirement |
|---|---|
| New items | Concurrent creation MUST NOT conflict — both items are created (always-create). |
| Edits | Concurrent edits to the same item resolve by **last-write-wins**; the most recent write is canonical. |
| Saves on one device | A save made on a version another writer on the same device has since replaced is refused, not written over it (`.devbook/domain/work/requirements.task.md#requirement-a-write-made-on-an-older-version-is-refused`). The editor MUST reload the item with the unsaved edit merged onto it and say so beside the editor; it MUST NOT read Saved. |
| Non-destructive surfacing | When last-write-wins discards a local change, the UI MUST surface the `Conflict` state, never silently losing edits. |
| Superseded version | The UI SHOULD offer access to the superseded version where available. |
| No blocking merge UI | Conflict handling MUST NOT block editing with a mandatory merge dialog; resolution is automatic, notification is passive. |
| Reorder conflicts | Concurrent reorders resolve by last-write-wins on the ordering metadata; the losing client re-renders the winning order. |
| Reorder conflict state | The losing client MAY show the `Conflict` state. |

## Drag-and-Drop Reordering

```meta
related: [".devbook/design/accessibility.md#keyboard-navigation", ".devbook/design/design-principles.md#keyboard-first"]
```

The product supports reordering of **two distinct things**, both with the same
affordance language and both with mandatory keyboard equivalents:

1. **Items:** files or entries in a list, such as tasks, inbox items and
   knowledge notes.
2. **Chapters:** headings and their sections *within a document*. Reordering a
   `##` section moves it with all its nested content.

### Drag Affordances

```meta
```

| Rule | Requirement |
|---|---|
| Visible handle | Each reorderable row/section MUST lead with a grip: the `⠿` glyph in `color-text-disabled`. |
| Press origin | A press anywhere picks up a task row; an item of any other list needs its grip. |
| Cursor | Pointer over a handle uses a grab/grabbing cursor. |
| Set-back feedback | On drag start, the dragged item stays in its place, set back; nothing lifts with a shadow. |
| Handle target | A whole-row press origin is itself the target; a lone grip has a minimum size. |

- **Visible handle:** the glyph turns `color-text-secondary` on hover. The grip
  is the pointer's affordance only (`aria-hidden`, no tab stop). The keyboard
  reaches the same move through the row's own commands
  (`#keyboard-accessible-reordering`).
- **Press origin:** a task row's press may land on its grip too. In other lists,
  such as a goal card or a No goal row, the rest of the item is a control of its
  own. A goal's head opens and folds it.
- **Set-back feedback:**
  - The dragged item is faded, its border or outline dashed in
    `color-border-focus`, and the drop indicator (`#drop-indicators`) says where
    it goes.
  - In a task list the other rows draw in and dim while it is in flight.
  - A board card lifts as a copy of itself that follows the pointer, slightly
    tilted, while the card stays faded in its column.
  - The slot in the column under the pointer opens to the card's height. On
    release the copy settles into the card's new place, or back into its old
    one, on the *Drop settle* motion.
  - Under reduced motion the copy still follows the pointer, untilted, and
    nothing unfolds or glides.
- **Handle target:** a grip that is the only press origin MUST be at least
  1.5rem (24 px) wide and 2.75rem (44 px) tall. That is the bounded exception in
  `accessibility.md#target-sizes-and-text`.

### Drop Indicators

```meta
```

| Rule | Requirement |
|---|---|
| Placeholder | During drag, a placeholder/insertion line MUST show the exact drop position, drawn in `color-primary` at `border-width-2`. |
| Valid vs invalid | Valid drop targets highlight; invalid ones MUST show a not-allowed cursor and no insertion line. |
| Nesting cue | For chapters, horizontal indentation of the insertion line MUST indicate the resulting heading depth (see nesting rules). |

### Reliable Drop Targets (Items)

```meta
```

> The drag handle and the drop target are not the same hit area. A handle
> sized for a dense row (`#drag-affordances`) is reliably graspable but too
> small to reliably *catch* a drop. The drop target must be sized for
> releasing, not for picking up.

| Rule | Requirement |
|---|---|
| Handle starts the drag only | The handle is the `dragstart` origin; it need not be the drop target. |
| Drop target covers the row | During a drag, each candidate row/card MUST expose a full-width drop target, split into "before" and "after" halves. |
| One scroller per column | A board scrolls sideways only; a long column MUST show exactly one vertical scrollbar. |
| Drop target covers the column | A status column that is a drop target MUST span the board's full height. |
| Cancel both dragenter and dragover | A drop target MUST prevent default on both `dragenter` and `dragover`. |
| Handle target size still applies | The handle target in `#drag-affordances` governs the handle whatever the drop target's size. |

- **Drop target covers the row:** the halves split by height. Releasing anywhere
  over the row commits to the nearer half, not just to the handle's footprint.
- **One scroller per column:** given a bounded height, the board fills it. Each
  column scrolls its own cards inside itself, never beside the board's or the
  pane's scrollbar.
- **Drop target covers the column:** the full height is the box the board is
  given when that has a height, else the tallest column. A card carried sideways
  from low in a long column arrives beside a short column's foot. That space MUST
  still belong to the short column; otherwise the drop silently writes nothing.
- **Cancel both dragenter and dragover:** a `drop` only fires where the
  immediately preceding `dragover` was cancelled. A target that only appears
  once dragging has started needs its `dragenter` cancelled too. Otherwise the
  first `dragover` over it can be missed.

### Keyboard-Accessible Reordering

```meta
```

Drag-and-drop alone is **not accessible**. A keyboard path is **mandatory** for
both items and chapters.

| Rule | Requirement |
|---|---|
| Grab/move model | Focus the handle; **Space/Enter** picks up, **Arrow Up/Down** moves, **Space/Enter** drops, **Escape** cancels and restores. |
| Explicit move commands | Also provide **Move up / Move down** (and **Move to top / bottom**) commands, mapped to keyboard shortcuts. |
| Command surfaces | The move commands appear in the item's context menu and the command palette. |
| Chapter indent | For chapters, **Arrow Left/Right** (or Tab/Shift+Tab while picked up) MUST change nesting depth within the allowed range. |
| Announcements | Every keyboard move MUST announce the new position via a live region ("Moved to position 3 of 8."). |
| Parity | Anything achievable by dragging MUST be achievable by keyboard, including cross-container moves. |

### Autoscroll

```meta
```

| Rule | Requirement |
|---|---|
| Edge autoscroll | Dragging near a scrollable container's top/bottom edge MUST autoscroll toward that edge at a bounded speed. |
| Board container | On a board the container is the column under the pointer. |
| Reduced motion | Autoscroll MUST remain functional but MUST NOT add parallax/decorative motion under `prefers-reduced-motion`. |
| Keyboard scroll | Keyboard moves MUST keep the moving item scrolled into view. |

### Cross-Container Moves

```meta
```

| Rule | Requirement |
|---|---|
| Item cross-move | Where the domain allows it, items MAY be dragged between containers (e.g. inbox → backlog list). |
| Invalid cross-move | An invalid cross-move MUST be rejected with a not-allowed cue, not a silent no-op. |
| Chapter scope | Chapters reorder **within one document** by default; moving elsewhere MUST be an explicit command, not a drag. |
| Keyboard cross-move | Cross-container moves MUST also be possible via the keyboard "move to…" command. |

### Nesting / Indent Rules (Chapters)

```meta
```

| Rule | Requirement |
|---|---|
| Depth reflects headings | A chapter's nesting depth maps to Markdown heading level (`#`=1 … `######`=6). |
| Level follows the move | Moving or indenting MUST update the moved section's level and keep its children's relative depth. |
| Legal depth only | Indent MUST NOT jump a level (`##` to `####`); clamp to a legal level in the drop indicator. |
| Content preserved | Moving or indenting a heading MUST move its body and descendants with it, intact (see `content-editing.md`). |
| Round-trip safe | The resulting document MUST round-trip losslessly to canonical Markdown. |

### Reorder × Auto-Save

```meta
```

| Rule | Requirement |
|---|---|
| Immediate persist | A completed reorder is a discrete change and MUST auto-save immediately, with no debounce. |
| Indicator | A completed reorder, by drag or keyboard, takes the save-state indicator from `Saving` to `Saved`. |
| Optimistic | The new order MUST render immediately; persistence happens in the background. |
| Undoable | A reorder MUST be a single undo step (see `#undo-and-history`). |
| Failure | If persistence fails, the order MUST visibly revert and surface the `Error` save state. |

## Responsiveness

```meta
related: [".devbook/design/interaction-guidelines.md#loading-states", ".devbook/design/interaction-guidelines.md#error-states", ".devbook/design/interaction-guidelines.md#motion-and-reduced-motion", ".devbook/design/accessibility.md#screen-reader--announcements", ".devbook/design/interaction-guidelines.md#auto-save-no-save-buttons"]
```

```mermaid
flowchart LR
    P[Press] --> A[Pressed state, within one frame]
    A --> Q{Work over ~300 ms?}
    Q -- no --> R[Result shown]
    Q -- yes --> B[Trigger busy, region loader]
    B --> R
    B --> E[Error toast or inline error, control restored]
```

A press is answered at once, whatever the work behind it costs. A part of the
screen that reloads shows its own loader, and the rest of the screen stays usable.

### Press Feedback

```meta
```

| Rule | Requirement |
|---|---|
| One frame | Every pressable control MUST acknowledge a press within one frame (≤ 100 ms) through its own visual state. |
| Pressed state everywhere | Every button variant, chip, toggle and pressable card MUST have an `:active` pressed state. |
| Acknowledge before work | A click handler MUST render its acknowledgement before any slow work. |
| No synchronous IO on the UI thread | A click handler MUST NOT do synchronous IO on the UI thread. |
| No double fire | A press repeated while the act is busy MUST be ignored. The act runs once. |

- **Pressed state everywhere:** a press that changes nothing visible still shows
  it.
- **Acknowledge before work:** in Blazor, set the state and yield
  (`await Task.Yield()`), or make the IO asynchronous or move it to `Task.Run`.
  Do this before any file, git, `gh`, network or process work.

### Busy Actions

```meta
```

| Rule | Requirement |
|---|---|
| When | An act whose work can take longer than ~300 ms MUST put its trigger into the busy state. |
| Busy state | The trigger uses `AppButton`'s `Busy`: a spinner replaces the icon, and clicks are blocked. |
| Busy semantics | `aria-busy="true"` is set, and the control stays focusable with its label so its width does not jump. |
| Set and clear | Busy MUST be set synchronously on the press and cleared in a `finally`. |
| Failure | A failed act MUST restore the control and raise an error toast, per the *Action* row of `#error-states`. |
| Success | A success that nothing else on screen shows MUST get an inline confirmation, per `#feedback-and-toasts`. |
| Stays in place | A busy act MUST NOT move while it runs, per *A running act is exempt* in `#action-density-and-overflow`. |

### Scoped Loading

```meta
```

| Rule | Requirement |
|---|---|
| Scope | A loader MUST cover exactly the region whose data is reloading, nothing larger. |
| Region size | A dashboard card, section, widget or pane gets its own loader; a whole page, only when it reloads. |
| Independent regions | Regions MUST load independently; one slow region never holds back the others. |
| First load | An empty region loading for the first time shows a content-shaped `Skeleton`. |
| Refresh | A populated region that refreshes MUST keep its content, show a header `Spinner`, and never blank. |
| Dimming | A refreshing region MAY dim its content. |
| Frame first | A navigation or takeover MUST open its frame at once and load its body inside it. |
| The frame | The frame is the header and title; a surface draws no close of its own (`#shell-header`). |
| Every region resolves | Each region ends in content, an empty state (`#empty-states`), or an inline section error with **Retry** (`#error-states`). |

### Timing

```meta
```

| Moment | Threshold | Why |
|---|---|---|
| Acknowledgement | ≤ 100 ms | Feels instant, per `#press-feedback`. |
| Region loader appears | After ~300 ms of waiting | A loader for a fast load is a flash. |
| Region loader stays | ≥ ~500 ms once shown | A loader that vanishes at once is a flicker. |
| Give up | > ~10 s | The region moves to its error with **Retry**, per `#loading-states`. |
| Reduced motion | Always | Spinners stop spinning, per `#motion-and-reduced-motion`. |

The 300 ms delay applies to a region loader that replaces or covers content. A
button's busy state MAY be set immediately, because it is the acknowledgement
itself.

### Accessibility

```meta
```

| Rule | Requirement |
|---|---|
| Busy region | A region MUST carry `aria-busy="true"` while it loads. |
| Announce on request | When a load the reader asked for (a **Refresh**) finishes, the region SHOULD announce it politely, once. |
| Background refresh | A background refresh announces nothing. |
| Focus stays | Focus MUST stay on the trigger through the busy state. |
| Tab order | A control blocked while busy MUST stay in the tab order, never natively `disabled`. |

## Feedback and Toasts

```meta
related: [".devbook/design/typography-and-layout.md#z-index-scale"]
```

| Rule | Requirement |
|---|---|
| Non-blocking | Toasts/snackbars are brief, non-blocking, and self-dismissing; they MUST NOT steal keyboard focus. |
| Placement | Prefer bottom-right on desktop/IDE, bottom-center on mobile; stack with `spacing-sm`; show ≤ 3 and queue the rest. |
| Roles | Use `role="status"` for success/info toasts and `role="alert"` for warning/error (see `accessibility.md`). |
| Dismiss | The dismiss control MUST have an accessible label ("Dismiss notification"). |
| No redundant save toasts | Routine auto-saves MUST NOT spam toasts, which are for failures and notable events only. |
| Inline confirmation | Prefer subtle inline confirmation over a toast for small edits. |
| Above an open dialog | A toast raised while a `Modal` is open MUST be seen above it. |
| One action | An offer MAY carry one button that names its act; the press runs it and takes the toast down. Dismissing never runs it. |

- **One action:** an offer the person can safely miss, because another screen
  lists the same thing, is the only kind. It keeps the longer dwell an error
  takes. The example is the roadmap's archive offer for a finished plan's project
  note (`.devbook/domain/work/features.plan.md#archiving-a-finished-plans-project-note`),
  which the weekly review lists again.

- **Inline confirmation:** an example is a brief saved-confirmation flash on a
  saved inline edit, per `#motion-and-reduced-motion`.
- **Above an open dialog:** a modal sits in the browser's top layer
  (`typography-and-layout.md#z-index-scale`). The tray is therefore lifted into
  that layer above each modal as it opens, and let down when the last one closes.
  The toast is visible, not interactive. The modal makes everything outside itself
  inert, so the dismiss control does not answer until the modal closes. The
  toast's own timer still dismisses it.

## Motion and Reduced Motion

```meta
related: [".devbook/design/typography-and-layout.md#shadows-and-elevation", ".devbook/design/accessibility.md#reduced-motion", ".devbook/domain/brain/features.md#lobes-atlas"]
```

Motion serves purpose only — to communicate a state change, direct attention, or
give feedback. Use the fixed duration/easing tokens.

| Duration token | Value | Easing token | Value |
|---|---|---|---|
| `transition-instant` | 0ms | `ease-linear` | linear |
| `transition-fast` | 150ms | `ease-in` | cubic-bezier(0.4,0,1,1) |
| `transition-base` | 250ms | `ease-out` | cubic-bezier(0,0,0.2,1) |
| `transition-slow` | 350ms | `ease-in-out` | cubic-bezier(0.4,0,0.2,1) |
| `transition-page` | 500ms | `ease-bounce` | cubic-bezier(0.34,1.56,0.64,1) |

Standard combinations:

| Interaction | Duration | Easing |
|---|---|---|
| Button/handle hover, focus ring | `transition-fast` | `ease-in-out` |
| Drag lift, card hover elevation | `transition-base` | `ease-in-out` |
| Drop settle | `transition-base` | `ease-out` |
| Dropdown / slash-command open | `transition-base` | `ease-out` |
| Modal / drawer enter | `transition-slow` | `ease-out` |
| Toast / save-state enter | `transition-slow` | `ease-out` |
| Saved-confirmation flash | `transition-base` | `ease-out` (see below) |

**Recorded deviation:** the org style guide pairs the saved-confirmation flash
with `ease-bounce`. The product uses a smooth `ease-out` instead, by explicit
decision. A bounce on every auto-save is a lot of movement for something that
happens continuously and unprompted. The desktop declares this as
`--ease-saved-flash` in `app.css`.

**Recorded deviation:** the [Lobes atlas](../domain/brain/features.md#lobes-atlas)
turns its brains slowly on their own after four seconds without input, about one
turn in a hundred seconds. The turn ramps in over `transition-slow` on
`ease-in-out`. It serves none of the three purposes the opening rule names. The
product keeps it by explicit decision, so the map reads as three-dimensional at
rest: the brains show their depth without anyone dragging them.

```mermaid
stateDiagram-v2
    [*] --> Still
    Still --> Turning: four seconds without input
    Turning --> Still: press or scroll on the map, or pointer resting on a mark
    Still --> Paused: Pause
    Turning --> Paused: Pause
    Paused --> Still: Pause again
```

- The turn never runs under `prefers-reduced-motion: reduce`, nor while the
  document is hidden. A page whose picture must be still turns it off, as a
  page-level switch, not a reader control.
- The reader stops the turn with **Pause**, beside Labels among the atlas's
  controls, to meet WCAG 2.2.2 (Pause, Stop, Hide). It is a toggle button that a
  keyboard and a pointer both reach, and it reads as pressed while the turn is held.
- Pause holds only the turn. A fling still slows to rest, and a drag and the zoom
  still move the map.
- The pause lasts while the atlas is open.
- Under reduced motion Pause stays enabled, and the brains still never turn.

Rules:

- Default to `ease-in-out`; use `ease-out` for entering elements, `ease-in` for
  exiting. `ease-bounce` is reserved for positive confirmations, never errors.
- Animate `transform`/`opacity`, not layout properties (`width`/`height`/`top`/`left`).
- Under `prefers-reduced-motion: reduce` (see `accessibility.md#reduced-motion`):
  - replace all translate/scale/rotate and slide effects with instant changes or
    opacity-only fades;
  - spinners stop spinning (show a static/indeterminate state);
  - autoscroll keeps working but no parallax.

## Focus and Selection

```meta
related: [".devbook/design/accessibility.md#focus-visibility", ".devbook/design/design-principles.md#low-chrome-content-first"]
```

| Rule | Requirement |
|---|---|
| Visible focus | Keyboard focus MUST use a `color-border-focus` outline at `border-width-2` with a 2 px offset. |
| Logical order | Focus order MUST follow reading order; modals/drawers trap focus and restore it to the trigger on close. |
| Selection distinct from focus | Selected list items use a `color-border-focus` border + optional `color-primary` accent strip, distinct from hover and focus. |
| Multi-select | Bulk selection shows a bulk-action bar with a live count and a clear-selection control. |
| Entering a multi-select | A row MUST NOT show a selection control until the reader presses the toggle entering the mode. |
| Modifier-click scope | A scope strip's chips are single-select on a plain press and additive with Ctrl (Cmd on macOS). |
| Reorder focus retention | After a keyboard reorder, focus MUST stay on the moved item's handle. |
| Leaving a multi-select | Escape MUST leave the mode from selection-only surfaces, never from a control owning Escape itself. |

- **Visible focus:** `outline` survives high-contrast. Never use `outline: none`
  without a compliant replacement.
- **Multi-select:** the count reads like "3 items selected". "Select all" uses
  the indeterminate state for partial selection.
- **Entering a multi-select:**
  - The toggle is a control such as a Select chip, and hover or focus alone is
    not asking. The controls leave again with the mode.
  - A reader scanning a list is not offered a selection they did not ask for.
    Selection never shares a paint with hover or focus (*Selection distinct from
    focus*).
  - This is `design-principles.md#low-chrome-content-first` one level down: the
    bulk-action bar and the row's checkbox are not on screen until selecting is.
    It overrides that chapter's *Progressive disclosure* allowance for hover and
    focus.
- **Modifier-click scope:**
  - A plain press selects this one chip, or none when it was already alone. Ctrl
    follows the file-manager convention.
  - When one consumer of the scope takes only one value (the Devbook pane reads
    one devbook), it follows the **anchor**. The anchor is the first chip taken,
    which stays put while others join.
  - The desktop header's Brain chip is a member like any other, so an anchor of
    Brain shows the Brain in the Devbook pane. With nothing pressed the pane
    shows the Brain too, because it is always there.
  - The anchor carries `aria-current="true"` and a layout-neutral mark, only
    while a second chip is pressed. The chip's tooltip names the modifier, since nothing else on screen does.
  - A plural scope exists only while a surface that can show several values is
    on screen. In the desktop shell those are the Tasks, Board, Calendar and
    Goals views and the Insights, Sessions, Pull requests, Inbox, Devbook,
    Notifications and Atlas takeovers.
  - On a screen that reads a single value (the Roadmap view, Tools), the scope
    collapses to the anchor and the modifier stops applying. An anchor of Brain
    reads there as nothing pressed.
- **Leaving a multi-select:** the selection-only surfaces are the toggle that
  entered the mode, the bulk-action bar, and any row's own line while the mode
  is on, picked or not. Where a bar holds a group trigger and the controls it
  opens, the trigger answers the key and the controls keep theirs.

## Empty, Loading, and Error States

```meta
```

### Empty States

```meta
```

| Rule | Requirement |
|---|---|
| Structure | Provide an `icon-xl`/`icon-2xl` illustration, a one-line explanation, and a primary CTA when the user can act. |
| Variants | First-use (create), filtered/no-results (Clear filters), permissions (no action), error (Try again), complete (no action). |
| Copy | Calm, human copy; no dead ends. |
| Title | The title is a short fragment with no closing period; a full sentence goes in the Description. |

- **Variants:** the CTA names the action in brackets. An empty inbox is one
  example of complete, and it is celebratory.
- **Title:** write "No open work", not "Nothing here yet.". The rule holds
  whether the title is a literal, an interpolation, or a branch of a condition.

### Loading States

```meta
```

Which region shows a loader, and when it appears, is `#scoped-loading`'s and
`#timing`'s. This table covers what the loader looks like.

| Rule | Requirement |
|---|---|
| Skeletons | Use content-shaped skeletons for lists/cards/tables, with a subtle 2 s pulse; fall back to error after ~10 s. |
| Spinner | Use for action-triggered ops and page-level loads with no layout preview, never where a skeleton fits. |
| Stale refresh | When refreshing a populated view, keep content visible and show a subtle `icon-sm` spinner in the header. |
| Local-first | Most views SHOULD render instantly from local storage; loading states are the exception. |

- **Skeletons:** the pulse is disabled under reduced motion.
- **Stale refresh:** see *Refresh* in `#scoped-loading`.

### Error States

```meta
```

| Level | Scope | Pattern |
|---|---|---|
| Page-level | Whole view unusable | Full-page error state with **Retry** + navigation escape (back/home). |
| Section | One widget fails | Inline error card within that section. |
| Action | A button/action fails | Error toast + restore control state so the user can retry. |
| Field | Validation | Inline error below the field, linked via `aria-describedby`, color + text + icon. |

### Offline

```meta
```

| Rule | Requirement |
|---|---|
| Persistent banner | Show a calm, persistent offline banner (`color-info` surface) at the top of the viewport; auto-dismiss on reconnect. |
| Editing continues | Reading and editing MUST continue offline; only genuinely network-only actions (e.g. GitHub sync) are disabled with explanation. |
| Save state | The save-state indicator shows `Offline — changes saved locally` (see `#save-state-indicator-vocabulary`). |
| Online map | Offline, the Events map shows a note in place of its tiles, on an opaque plate. The list below it keeps working, and picking a row still opens the editor (local ADR 0101). |

## Task Rows

```meta
related: [".devbook/design/typography-and-layout.md#metadata-lines", ".devbook/design/content-editing.md#task-structure", ".devbook/design/content-editing.md#inline-constructs", ".devbook/design/interaction-guidelines.md#auto-save-no-save-buttons"]
```

A task row is the product's densest composition. One line holds a completion
control, a title that can be renamed in place, a metadata line, badges and
actions. A list may hold hundreds of such rows.

| Rule | Requirement |
|---|---|
| Completion | The completion control is round and MUST remain a real checkbox to assistive technology. |
| No inert controls | A row with nothing listening MUST render its completion state as a labelled image, not a control. |
| Renaming | A rename happens where the title is; the row MUST NOT change height meanwhile. |
| Links in a title | A bare `http` or `https` address in a title reads as a link where it stands. |
| A title's links | The keyboard's and a screen reader's way to that address MUST be a real link beside the title. |
| Rename reporting | A rename is reported when it settles; empty and unchanged titles are not renames. |
| Escape belongs to the innermost draft | A field that abandons a draft on Escape MUST stop the key there. |
| Repeated renaming | Where retitling many rows is the task, finishing one rename MUST start the next. |
| Finished rows | A finished row joins a folded Completed section and MUST NOT be deleted or hidden. |
| Reorder | A finished row MUST NOT be draggable. |
| Kind mark | Where rows have kinds, each row's glyph comes **first on the metadata line, on every row**. |
| Blocked rows | A row that cannot start yet MUST render its completion as state and name its wait. |
| One next | Where an order is derived, exactly one row is marked as the one to start. |
| Recorded beats derived | A row somebody marked done is done, even with a step outstanding. |
| Following a dependency | A waiting-for name that resolves to a row MUST be followable: focus moves there and opens it. |
| Unresolvable dependencies | An id naming nothing in view keeps the row blocked and MUST be shown verbatim. |
| Cycles | A cycle is flagged on every row in it, and no edge is silently broken. |
| Bodies | A row may carry a body, folded by default, using the product's shared disclosure. |

- **Completion:** roundness is the one convention this shape has.
- **No inert controls:** a control that takes focus and then does nothing, or
  records something untrue, is worse than no control.
- **Renaming:** Enter commits, Escape abandons, and clicking away commits. There
  is no Save button, per `#auto-save-no-save-buttons`.
- **Links in a title:**
  - The address is found and ended as `content-editing.md#inline-constructs`
    says. The title stays verbatim, so the rename draft, the copy and every label
    built from it keep the raw string.
  - The title opens the row and the side panel's heading starts its rename, so
    the address inside either is no anchor and takes no tab stop.
  - A pointer click on it opens the address in a new browser tab, or in the
    system browser from the desktop head. That click MUST NOT open the row,
    start a rename or start a drag.
- **A title's links:**
  - On a row the link sits in the badge slot after the source badge. On the side
    panel it sits on the heading line after the source.
  - Each distinct address gets one link, in title order, labelled with the host
    and an arrow. Its accessible name is "Open" followed by the whole address.
  - A title with no address draws no link and no empty slot.
- **Escape belongs to the innermost draft:**
  - A row's rename, a list's add-row composer and the side panel's heading
    rename all stop the key. A surface whose own Escape dismisses something
    therefore never takes that decision out of the same press.
  - Closing the field is not containment. An event's path is fixed before the
    first handler runs, so a field that removes itself is still on the path the
    key climbs.
  - A row's line holds no draft, so Escape on it belongs to the surface around
    the list. That lets a list offer a way out of a selection mode without an
    abandoned rename discarding the picked set.
  - The boundary contains the framework's dispatch to the handlers above it, not
    the browser's own propagation. A document-level listener registered in script
    still hears the key, in either phase.
- **Repeated renaming:** the finishing keystroke is Tab down or Shift+Tab up.
  The field MUST arrive with the title selected so the first keystroke replaces
  it.
- **Finished rows:** the row leaves the open list, and the section sits behind a
  count. The record of what was done is the point, so the row MUST stay
  readable. Its place in the order stopped meaning anything, so it is not
  draggable.
- **Kind mark:**
  - A backlog's prompts, tasks, ideas and tests are one example of kinds. The
    glyph comes ahead of the list the row belongs to and ahead of a blocked
    row's wait.
  - A mark is only a mark if it is always in the same place. A reader scanning a
    column for the prompts finds it at the line's left edge.
  - The glyph stands alone. The word is the tooltip and a visually-hidden span,
    per `typography-and-layout.md#metadata-lines`. Both come from the host, since
    the kinds are its vocabulary.
  - The mark also stands in for the glyphs of the facts about the row's
    *content*, its step count and its note. These follow it directly, as words
    alone (`✨ 2 of 5 Note`), with nothing else between them.
  - Facts about time and a blocked row's wait keep their own glyphs, because
    those glyphs tell a deadline from an alarm.
- **Blocked rows:** the row refuses twice. The wait comes first among the facts,
  and only the kind mark's statement stands before it.
- **One next:** rows that are merely startable take a second, quieter marker.
  The vocabulary MUST NOT change with the count.
- **Following a dependency:** where a scope hides that row, only the scopes
  hiding it are widened. The entry never opens beside a list that does not show
  it. A name that resolves to nothing stays text.
- **Unresolvable dependencies:** dropping the id would report the row ready when
  the step it waits on is merely missing.
- **Cycles:** nothing is offered. Choosing which dependency is the wrong one is
  the author's decision.
- **Bodies:** a list of ten open bodies is not a list. The fold is not a second
  implementation of the disclosure.

Review surface: storybook → *Task list*, and *Task list* → **Prompt tasks**.

### Quiet Rows

```meta
related: [".devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md", ".devbook/design/interaction-guidelines.md#board-cards", ".devbook/design/color-scheme.md#badge-and-chip-tones", ".devbook/design/accessibility.md#target-sizes-and-text"]
```

The Tasks pane lists more rows than any other screen, so its rows end in two
small buttons (local ADR 0097 §13). The rows above
hold unchanged; these rules hold only where the host asks for the quiet look.

| Rule | Requirement |
|---|---|
| Only the Tasks pane | The quiet look is the Tasks pane's. Every other list keeps its plain row. |
| Status pill | The status keeps the same filled pill selector as every other row. |
| A plan row is a list row | A task row in a plan is drawn as a row without a plan: the card, the circle, the repository pill and the status pill. |
| Plan task row | A task row in a plan carries the completion checkbox and its latest pull request link, as a task without a plan does. |
| Trailing slot | After the badges the row ends in two 26px borderless icon buttons: copy, then queue. |
| Copy on demand | The copy shows on hover and on focus; where nothing hovers it stays shown. |
| Three queue looks | The queue button is idle, queued or inert for a plan entry, and its label names the act. |
| Everything else stays | Every other badge, the link handle and the repository edge stay as on any row. |

- **Status pill:** status as coloured text was tried and dropped: the pill
  reads faster down a long list and is the control people already know.
- **A plan row is a list row:** a plan view that looked unlike the list read as a
  second product. The plan state takes the status pill in the colour of the status
  it maps to, so done rows still stand out from open ones (local ADR 0097 §13):
  Done and Landed done, In plan session in progress, Ready and Queued with plan
  ready, Held for you blocked, Waiting and Left for you draft. The circle's edge
  wears the pill's colour, as on any row. The pill is not a picker: the
  checkbox, not the pill, changes the state, and the row button's accessible name
  carries the state the pill shows. A waves card holds its pills under its meta
  line, the column being too narrow for them beside the title.
- **Plan task row:** left to right, the completion checkbox, the row button with
  the title over a sub-line of type, points and dependencies or the session's
  stage, the session link, the pull request link in a column of one width, the
  repository pill in a plan across repositories, then the status pill (local
  ADR 0097 §13).
  - The checkbox is the one every task row has, per
    [Task Rows](#task-rows); a plan changes nothing about checking a task off.
  - The link names the latest pull request and its state, merged or open.
    More pull requests than one show as `+n` after it, with the rest on its
    tooltip.
  - The link sits beside the row button, never inside it: an interactive
    element nested in a button has no keyboard path of its own.
- **Copy on demand:** a row a pointer hovers shows the copy then; a keyboard
  reaching it shows it on focus. A copy refused on a blocked row stays dimmed,
  as on any row.
- **Three queue looks:**
  - *Idle* is muted, and a press queues a session for the row.
  - *Queued* is amber on a dark amber fill, and a press takes the row off the
    queue while its request is still Requested. Once a dispatcher has it, the
    button is refused with the request's state as the reason.
  - *Plan entry* is inert: a plan is queued only as a whole (ADR 0097 §14). The
    button stays in place, refused, with the plan's reason on its tooltip and
    to a screen reader, because a control that vanished would read as one the
    product cannot do.
  - A press on its way keeps the button focusable, marked busy, and the host
    refuses a second press.

Review surface: storybook → *Task list* → **Quiet row: in progress**,
**Quiet row: ready**, **Quiet row: draft**, **Quiet row: blocked**, and
**Queue button: idle**, **Queue button: queued**, **Queue button: plan entry**.

### Board Cards

```meta
related: [".devbook/design/typography-and-layout.md#metadata-lines", ".devbook/design/color-scheme.md#the-identity-edge", ".devbook/design/accessibility.md#iconography-accessibility"]
```

A board card stacks the same facts a task row lays along one line, because a
board column is narrow and tall where a list is wide and short. The rows above hold for the facts; these rules hold for the stack.

| Rule | Requirement |
|---|---|
| Line order | Top to bottom, with nothing absent drawn as a gap, in the order listed below. |
| Effort is always stated | Effort is the one fact a card draws when absent: `Not estimated`. |
| Quiet priority | Only **High** and **Critical** draw a mark, a small up-chevron; **Medium** and **Low** draw nothing. |
| One control | The whole card is one focusable control opening the entry, only while the host is listening. |
| Copy on the card | A card a board lays out carries the row's copy button at its top line's far end. |
| Badges are not the card | The work badges' slot MUST stop the press, the click and the key before the card hears them. |
| The identity edge is the host's | The repository edge is drawn only when the host passes it, on a list row's seam. |

Line order, top to bottom:

1. the kind, with the priority mark and the **My Day** marker beside it, and
   the copy button on that line's far end when offered;
2. the title;
3. `Waits on …` when the chain says the task cannot start, naming what it
   waits on rather than counting it;
4. the tags;
5. one quiet line, made of:
   - the repository;
   - the sub-items done of total;
   - the one date that matters (when it is due on an open task, when it was
     finished on a done one);
   - the work badges: the task's source, then the links to its title's
     addresses per *A title's links* above, then the host's;
   - the effort, on the far end.

- **Effort is always stated:** a column that sums its points makes an
  unestimated card worth stating.
- **Quiet priority:** the mark is named as its priority to a tooltip and to a
  screen reader, never only a shape. A mark on every card is a mark nobody
  reads.
- **One control:** the card opens on a click or on Enter or Space, per *No inert
  controls* above. The copy button, a pressable tag, the badges and the title's
  links are their own tab stops and never open it. An address in the title is no
  tab stop, and a pointer click on it opens the address, not the card, per
  *Links in a title* above.
- **Copy on the card:** the button copies exactly what the task's row copies, and
  is refused the same way on a task marked blocked. Its slot stops the press, the
  click and the key as the badge slot does, and a drag never starts from it.
- **Badges are not the card:** following a badge, usually a link, is not opening
  the card. Their slot works as the row's badge slot does, and a tag the host is
  listening to stops them the same way.
- **The identity edge is the host's:** a card and the row for the same entry
  therefore cannot disagree about it (see `color-scheme.md#the-identity-edge`).

Review surface: storybook → *Task list* → **Task card**.

## Shell Header

```meta
related: [".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md", ".devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md", ".devbook/domain/calendar/features.md#calendar-view", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/design/color-scheme.md#the-brains-accent", ".devbook/domain/brain/features.md#brain-scope", ".devbook/domain/brain/features.md#lobes-atlas", ".devbook/domain/work/features.goals.md#the-goals-view", ".devbook/domain/work/features.goals.md#the-weekly-review", ".devbook/design/interaction-guidelines.md#workspace-panes", ".devbook/design/interaction-guidelines.md#group-shape-says-cardinality", ".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/design/design-principles.md#low-chrome-content-first", ".devbook/design/typography-and-layout.md#iconography", ".devbook/design/accessibility.md#iconography-accessibility", ".devbook/design/interaction-guidelines.md#popover-button", ".devbook/arc42/adr/0102-the-repository-registry-accounts-credentials-archive-renames-and-pull-requests.md", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md#6-any-surface-pops-out-as-often-as-asked", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/design/component-libraries.md"]
```

The desktop shell's header is two regions in reading order, each answering one
question. Below it the workspace shows one **main view** or a **takeover**, as
local [ADR 0098 §3](../arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md)
decides; any surface can also open in its own window, as local
[ADR 0098](../arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md) decides.

| Region | Answers | Holds |
|---|---|---|
| Navigation | What am I looking at, over which repositories? | Left to right: **Inbox**, **Weekly review** (while its flag is on), the view switch, the repository scope, **Devbook**, **Calendar**, **Changes**, **Events** (while its flag is on), the Sessions group, the remaining takeovers. |
| Status | How is the workspace doing? | The GitHub check, only while a task view, Tasks or Board, is on screen. |

- **Repository scope:** a fused group of chips led by the **Brain** chip; see
  `#focus-and-selection`, *Modifier-click scope*. The repository chips follow
  the Brain chip. The scope renders always, with the Brain chip alone when no
  repository is configured (local ADR 0092 §9).
  - It sits in the navigation row but is not a destination: it filters what the
    views show, which is why it follows the view switch.
- **Status:** ambient, the quietest region. Its auto margin carries it to the
  right edge. The **Settings** gear is not in the header: it closes the footer
  band (*The gear holds the occasional switches*).

Besides the repository scope, the navigation region holds three kinds of
control, and each MUST look and act as its kind:

| Control | Members | Behaves as |
|---|---|---|
| View switch | `Goals`, `Tasks`, `Board`, `Roadmap` (while its flag is on) | Exactly one option is pressed while the workspace shows; a view is never closed. |
| Calendar tab | `Calendar`, after the Devbook | A view option standing alone: pressed while the Calendar is the main view, never closed. |
| Changes tab | `Changes`, after the Calendar | A view option standing alone: pressed while the Changes view is the main view, never closed. |
| Inbox toggle | `Inbox`, first, before the view switch | An on-or-off giving the Inbox the whole screen; pressed again, it returns to the view. |
| Weekly review toggle | `Weekly review`, after the Inbox, under `weekly-review` | An on-or-off giving the weekly review the whole screen; a second press or Escape returns. |
| Devbook toggle | `Devbook`, after the repository scope; `Brain` while the Devbook shows the Brain | An on-or-off giving the Devbook the whole screen; a second press or Escape returns. |
| Events toggle | `Events`, after the Calendar, under `events` | An on-or-off giving the Events pane the whole screen; a second press, its close button or Escape returns. |
| Sessions group | `Sessions`, `Pull requests`, each under its own flag | One fused group of takeovers: what the agents run and what they shipped; rendered while one of them is offered. |
| Remaining takeovers | `Dashboard`, `Notifications`, `Tools`, `Atlas` | A loose group, each under its own flag, rendered while one of them is offered. |

- **View switch:** a view is never closed (ADR 0098 §3). Work's [Goals
  view](../domain/work/features.goals.md#the-goals-view) leads it, always
  offered, because the plans and tasks the other options read are what reach a
  goal (local ADR 0097 §9).
- **Calendar tab:** the Calendar is a surface of its own, not a layout of the
  Tasks pane, so it stands outside the fused switch (local ADR 0099 §6). It acts
  as a view option does. Its `aria-controls` names the Calendar's own
  region. A stored last view of `calendar` reopens on it.
- **Changes tab:** the change journal read back (local ADR 0086 §7): who changed
  which documents, and each one's text before beside its text now. It reads what
  was written, not the tasks, so like the Calendar it stands outside the fused
  switch in the loose shape and acts as a view option does. A session's
  **Changes** action in the Sessions list opens it narrowed to that session.
- **Inbox toggle:** Escape stays the Inbox's own key
  ([ADR 0098 §3, Amendment](../arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md#3-one-main-view-always-a-takeover-hides-it)).
- **Devbook toggle:** see `#workspace-panes`. The toggle is named for what the
  Devbook shows. It reads **Brain**, in the Brain's accent
  (`color-scheme.md#the-brains-accent`), while the Devbook reads or would open
  on the Brain. That is nothing pressed, the Brain as anchor, or the Brain side
  of its `Brain | <repo>` switch. Otherwise it reads **Devbook**. The word changes, the
  control does not.
- **Sessions group:** it holds the Sessions context's session list and the pull
  requests those sessions shipped. Both act as takeovers.
- **Remaining takeovers:** **Atlas** is under `atlas-lobes` ([Lobes
  atlas](../domain/brain/features.md#lobes-atlas)). **Notifications** opens the
  notification centre and wears the count of questions waiting, in the
  question's gold, and no count while none wait. Each takeover a module
  registers that the header does not place itself draws after the Calendar, in
  its registered order. Today that is Events.

| Rule | Requirement |
|---|---|
| The workspace cluster sits close | The Inbox and Weekly review toggles, view switch, repository scope, Devbook toggle, Calendar tab and Events toggle MUST sit at the tighter `spacing-xs` gap. |
| A takeover hides, it does not close | Opening a takeover MUST hide the workspace and keep the main view underneath (ADR 0098 §3). |
| Every way back works | A takeover MUST close on Escape, a second press of its option, or a view option; the Inbox keeps Escape (ADR 0098 §3, Amendment). |
| A surface draws no close of its own | A surface MUST NOT draw a close (✕) button that leaves the surface itself, in the main window or a popped-out one (ADR 0098 §6). A close for something inside it — an entry panel, a dialog, a sheet — stays. |
| The atlas returns where it was opened | The **Atlas** takeover's Escape and second press MUST return to the surface it opened over. |
| Nothing reads pressed under a takeover | During a takeover, or while the Inbox has the screen, no view option reads pressed. |
| A surface pops out | Each header item a module registers as a surface MUST carry an **Open in new window** button (ADR 0098 §2 and §6). |
| A popped-out window has a slim header | A popped-out window MUST draw a slim header, with no view switch or takeover options. |
| A popped-out window is remembered by its bookmark | A popped-out window is not remembered unless its bookmark is pressed. |
| A docked window gives its rows to the list | A popped-out window narrower than 40rem is docked, and its layout tightens as listed below. |
| Takeovers are exclusive | Opening a takeover MUST replace any other takeover; a group of pressed states says so. |
| A switched-off view falls back | A view whose flag goes off MUST show Tasks, and come back with the flag (ADR 0098 §3). |
| The filter bar is the task views' | The Tasks filter bar MUST show on the Tasks and Board views, nowhere else. |
| A control acts on what is on screen | A header control whose target is off screen MUST NOT render. |
| The shell reopens where it was left | The main view, open takeover or Inbox or Devbook, and scope MUST return on a fresh shell (ADR 0098 §4). |
| The Brain chip leads the scope | The repository scope MUST start with the **Brain** chip, then a divider, then the repository chips. |
| The gear holds the occasional switches | The **Settings** gear MUST be a `#popover-button` named **Settings**, last in the main window's footer band. |
| Views and work lead with a glyph | Each view-switch option, the Calendar tab and each Sessions group member MUST lead with a decorative glyph before its word. |

- **The workspace cluster sits close:** the groups after it sit at the wider
  navigation gap, so the Inbox, the scope, the Devbook, the Calendar and Events
  read as belonging to the views.
- **A surface draws no close of its own:** a ✕ in the surface repeats a way
  back the shell already gives, and under a window's caption it reads as a
  second close.
- **The atlas returns where it was opened:**
  - It opens from its header option or the Devbook's own **Atlas** button, and
    returns to the main view, another takeover or the Devbook. Its tooltip names
    that surface.
  - A surface switched off since it opened is no way back: the atlas returns to
    the main view, and its tooltip names that view instead.
  - Its way back survives a trip to Settings, because the shell is rebuilt on
    every route change. So does the ghost scope a ghost devbook's **Register
    repository** leaves from.
  - A view option still closes it onto the workspace.
- **Nothing reads pressed under a takeover:** the Devbook counts as a takeover
  here, and nothing of the workspace is on screen.
- **A surface pops out:**
  - The ⧉ button hangs centred under its option, its top on the option's bottom
    edge. It covers none of the option (not its word, a folded option's glyph or
    the selected underline) and no fused neighbour.
  - It is placed absolutely, so showing it never moves the header or changes the
    width the fold measures. The option's top-right corner stays the feature
    flag's.
  - It MUST show on hover and while anything in the item has keyboard focus, and
    always where nothing can hover. There the header keeps clear the strip it
    hangs in, below itself and between the rows it wraps to.
  - It stays in the tab order, after its option. Its name is **Open <name> in a
    new window**, the option's own word, and the glyph is hidden from assistive
    technology.
  - A host that cannot open windows draws no button.
- **A popped-out window has a slim header:** it has no view switch and no Ask
  AI, which stays in the main window. How the window toggles act is ADR 0098 §7.

  ```text
  title bar   [window title] ............ [pin][bookmark][–][□][✕]
  slim header [surface title] [scope chips] .... [Show in main window]
  ```

  - The surface's title is the header's heading, and the scope chips lead with
    the Brain chip.
  - **Show in main window** switches the main window to this surface and closes
    this window.
  - Each ⧉ press opens another window, and the main window's header does not
    change while a surface is popped out.
  - The pin's tooltip is **Keep this window on top of other windows**, and it
    exposes its pressed state to UI Automation as a toggle.
  - A plain press on a chip scopes that one, and a press on the only one in scope
    clears it. The chips narrow this window alone, never the main window's scope.
  - A click demo's window draws the chips, but a press changes nothing it shows:
    the demo belongs to its page, so its repository travels under `repo`, which
    the chips do not rewrite (local ADR 0098 §9).
  - The title bar's colours come from `color-scheme.md`'s dark tokens, legible
    while the window is active and inactive.
  - The footer band and toasts MUST show in the window as in the main one, except
    in a docked window (local ADR 0098 §6 and §7). The **Settings** gear stays in
    the main window.
- **A popped-out window is remembered by its bookmark:**
  - The bookmark MUST be an icon-only toggle in the title bar, between **Keep on
    top** and the system's minimise button. It uses the Lucide `bookmark` glyph
    at `icon-sm`, which assistive technology does not announce, with the name
    **Remember this window** on the control itself.
  - It reads pressed while this window is remembered, and exposes that state to
    UI Automation as a toggle. Its tooltip says what the next press does:
    **Remember this window** or **Forget this window**.
  - Its target and **Keep on top**'s are the title bar's 32 px height, like the
    system caption buttons beside them. That is an exception to
    `accessibility.md#target-sizes-and-text`'s 44 px, recorded there.
- **A docked window gives its rows to the list:**
  - A docked window sits beside other work, such as a list for today on a side
    monitor.
  - Its header MUST put the title and **Show in main window** on one row and the
    scope chips on a row of their own. That row scrolls sideways rather than running off the
    edge.
  - **Show in main window** keeps only its glyph, and its name stays on the
    control.
  - The footer band MUST hide its controls, and its feedback dialog MUST still
    open.
  - Task rows MUST drop the grip, the **waits on** link handle and the work
    links, since the keyboard still reorders and links.
  - The main window keeps its layout at every width.
- **Takeovers are exclusive:** the pressed states take the place of
  `aria-expanded`.
- **The filter bar is the task views':**
  - Those views share the Tasks pane (ADR 0098 §3).
  - The Calendar carries no filter bar and no open task (local ADR 0099 §4).
    The repository scope narrows its Tasks layer, and its own layer choices,
    **Show tasks**, **Show plans** and **Show events**, switch what it draws. A
    filter set on Tasks leaves the Calendar unchanged.
  - The Board adds its **Columns** choice first on the bar. It is a select with
    no visible word beside it, because the grouping it shows says what the
    columns are. It is named `Columns` to assistive technology and in its tooltip.
  - The Roadmap view carries its own Planning heading row instead, and Goals
    carries its own iteration choice.
- **A control acts on what is on screen:** the GitHub check renders only beside
  a task view. While the Calendar shows, no task list is on screen, so there is
  no GitHub check. The view switch, the Calendar tab, the Inbox and Devbook toggles, the takeover groups and the repository scope stay on
  every screen, since they are the way to everything else.
- **The shell reopens where it was left:** this includes after Settings and
  back. The scope comes back in its order, so the anchor is still first and Brain
  is in its place when it was pressed. A repository no longer configured is
  dropped from it.
- **The Brain chip leads the scope:**
  - The chip MUST offer no remove control and MUST lead with a decorative brain
    glyph before its word.
  - It MUST wear `color-band-2` as its identity edge
    (`color-scheme.md#the-brains-accent`) whether or not the Colors switch is
    on.
  - It presses as a repository chip does, Ctrl included, and pressed alone it
    scopes every view to the tasks filed against no repository.
  - Until a Brain folder is set it reads **Set up your Brain**, still scopes,
    and its tooltip says where the folder is set.
  - No *No repo* chip appears anywhere else: Brain is the one place that says
    "no repository".
- **The gear holds the occasional switches:**
  - It sits after **Report issue** at the footer's trailing end. The Settings
    page and popped-out windows draw no gear.
  - **Why:** in the header it wrapped a whole row for one icon at common window
    widths, and that row came out of the list.
  - The panel opens upward and lines up with the gear's end edge. It MUST list
    the **Colors** switch, then the **Show archived** switch, then a **Settings**
    link to the Settings page.
  - Both switches are the shared `Toggle`, named by the visible word beside the
    track.
  - **Colors** is listed only while a repository is configured (local ADR 0092 §9);
    the Brain's edge is not one of its hues.
  - **Show archived** is always listed, so it can be found. While no repository
    is archived it is disabled and carries the note **No archived repositories**
    (local ADR 0102 §2).
  - Flipping either switch leaves the menu open.
  - Neither switch stands in the header row: both ask "is this layer on", narrow
    nothing, and are flipped too rarely to earn the width.
- **Views and work lead with a glyph:**
  - The glyphs are a list for Tasks, three columns for Board, staggered bars for
    Roadmap and a calendar for the Calendar tab. Goals takes a target (Lucide
    `target`), Sessions a terminal prompt and Pull requests a pull-request
    branch.
  - Each is a Lucide outline per `typography-and-layout.md#iconography`, hidden
    from assistive technology per `accessibility.md#iconography-accessibility`,
    so every option's name stays its word.
  - The Inbox toggle, the Devbook toggle and the remaining takeovers carry none.

Review surface: storybook → *App shell* → **Desktop header navigation**.

## Workspace Panes

```meta
related: [".devbook/design/interaction-guidelines.md#shell-header", ".devbook/arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md#3-one-main-view-always-a-takeover-hides-it", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/design/design-principles.md#low-chrome-content-first"]
```

The desktop shell has no side panes: the Inbox and the Devbook take the screen
as takeovers, and a link or the Brain badge opens the Devbook the same way
([ADR 0098 §3, Amendment](../arc42/adr/0098-the-desktop-shell-stack-view-switch-and-windows.md#3-one-main-view-always-a-takeover-hides-it)).

| Rule | Requirement |
|---|---|
| No modifiers | No modifier changes what a press does. |
| Never disabled | The Inbox and Devbook toggles MUST NOT be disabled. The shell showing neither is its ordinary state. |
| The tooltip says what the press will do | "Open the Devbook", or while it has the screen "Back to Tasks", naming the view underneath. |
| Brain and Inbox tooltips | *Brain* replaces *Devbook* while it shows the Brain; the Inbox reads the same way. |
| One width | The Devbook MUST fill the workspace's width. No edge sets its width, and the viewport counts no panes. |

## Phone Tab Bar

```meta
related: [".devbook/design/interaction-guidelines.md#shell-header", ".devbook/design/typography-and-layout.md#iconography", ".devbook/design/accessibility.md#iconography-accessibility", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/domain/work/features.goals.md#the-goals-view", ".devbook/domain/events/features.md#events-on-the-phone"]
tests: [unit:dotnet:Backlog.UI.Components.UnitTests.ShellTests.A_tab_given_a_glyph_draws_it_above_its_word_hidden_so_the_word_stays_its_name, unit:dotnet:Backlog.UI.Components.UnitTests.ShellTests.A_tab_without_a_glyph_is_its_word_alone, unit:dotnet:Backlog.UI.Components.UnitTests.ShellTests.An_icon_only_tab_shows_its_glyph_alone_and_is_still_named_by_its_word, unit:dotnet:Backlog.UI.Components.UnitTests.ShellTests.An_icon_only_tab_is_lit_on_its_route_like_any_other, unit:dotnet:Backlog.UI.Components.UnitTests.ShellTests.An_icon_only_tab_without_a_glyph_falls_back_to_its_word, unit:dotnet:Backlog.Mobile.UI.UnitTests.StandupScreenTests.Every_tab_leads_with_its_glyph_and_stand_up_wears_the_target, unit:dotnet:Backlog.Mobile.UI.UnitTests.NotificationScreenTests.The_tab_shows_once_the_phone_holds_a_notification, unit:dotnet:Backlog.Mobile.UI.UnitTests.NotificationScreenTests.The_tab_is_lit_on_the_notifications_screen_and_its_details, unit:dotnet:Backlog.Mobile.UI.UnitTests.EventScreenTests.The_tab_shows_last_once_the_phone_holds_an_event, unit:dotnet:Backlog.Mobile.UI.UnitTests.EventScreenTests.The_tab_follows_notifications_when_both_are_held, unit:dotnet:Backlog.Mobile.UI.UnitTests.EventScreenTests.The_bar_holds_five_tabs_when_stand_up_notifications_and_events_are_all_held, unit:dotnet:Backlog.Mobile.UI.UnitTests.ShellNavigationTests.A_paired_phone_opens_on_today_with_two_tabs_and_today_lit]
```

The phone's shell has no header navigation. Its destinations are a row of tabs
along the bottom, where a thumb already is:

- **Today**
- **Inbox**
- **Notifications**, once the phone holds a notification, icon-only
- **Stand-up**, once a desktop has sent the stand-up
- **Events**, once the phone holds a knowledge event

The phone has no Notes or Journal tab. Notes, meetings and today's journal are
in the Inbox, per `#phone-inbox`.

Each is a route of its own, so the bar is a nav of links, not a tablist. The tabs
are the phone's views, so they lead with a glyph as the desktop's views do
(`#shell-header`).

| Rule | Requirement |
|---|---|
| Five at most | The bar MUST hold no more than five tabs. A sixth destination goes to the app bar or into a page. |
| Every word whole | Each shown word MUST fit its column whole at `font-size-sm`, in the lit tab's weight, on a 360px screen. |
| Every tab or none | Each tab MUST lead with a decorative glyph, or none may. |
| Glyph above the word | The glyph of a worded tab sits above its word, at `icon-md` (20px), in the word's ink. |
| The bell fills its column | The icon-only tab's glyph MUST be drawn at `icon-lg` (32px), centred in the height its siblings' glyph and word take together. |
| The word is the name | The glyph MUST be hidden from assistive technology, so each tab is announced by its word. |
| Icon-only keeps its name | A tab that shows its glyph alone MUST keep its word as a visually hidden name and as its tooltip. |
| The target holds | Every tab stays at least 48px tall with its glyph, past the 44px minimum in `accessibility.md#target-sizes-and-text`. |
| Lit by more than colour | The current tab carries a top-edge bar and a heavier word, never its glyph's colour alone. |

- **Five at most:** Material 3's navigation bar and Apple's tab bar both stop at
  five. At 360px five tabs leave each word 68px, and six leave 56px, where
  Stand-up no longer fits. A phone that holds a stand-up, a notification and an
  event draws all five: Today, Inbox, Notifications, Stand-up and Events.
- **Every word whole:** a word MUST NOT be shortened or set smaller to fit, because
  `font-size-sm` is the floor. Notifications fits no column of a bar of more than
  four tabs, which is why its tab is icon-only. The ellipsis in `app.css` stays as
  the guard for a larger text scale. It keeps the name and cuts only the ink, and
  no layout may rely on it.
- **Every tab or none:** one tab with a picture beside tabs without reads as the
  one that is different. The glyphs are a sun for Today (the My Day glyph), an
  inbox tray for Inbox and a target (Lucide `target`) for Stand-up. Notifications
  takes a bell (Lucide `bell`) and Events a calendar (Lucide `calendar`). Stand-up
  and Notifications match the desktop's Goals and Notifications options.
- **Glyph above the word:** the lit tab's glyph lights with its word. The word
  stays, because a glyph alone is not a name. See
  `accessibility.md#iconography-accessibility`.
- **Icon-only keeps its name:**
  - Notifications is the one icon-only tab.
  - Its word stays in the link as visually hidden text, so the tab is announced
    and found as **Notifications**, as `accessibility.md#iconography-accessibility`
    asks of every icon-only control. A long press or hover shows it as the tooltip.
  - It takes a full column like its siblings, so no tab moves as it comes and goes.
    It is lit on the notification list and on any notification's detail.
  - The library's `NavItem` marks it `IconOnly`. Without a glyph the flag falls
    back to the word.
- **The bell fills its column:** with no word under it, a 20px bell would leave
  its column half empty beside tabs whose glyph and word stand 20px plus a line.
  At 32px it fills the column as they fill theirs, and it stays shorter than
  them, so it never sets the bar's height.

Review surface: storybook → *App shell* → **Tab bar with glyphs**, which draws four
worded tabs (Today, Inbox, Stand-up and Events), and **Tab bar with an icon-only
tab**, which draws all five with Notifications.

## Phone Inbox

```meta
related: [".devbook/design/interaction-guidelines.md#phone-tab-bar", ".devbook/design/interaction-guidelines.md#group-shape-says-cardinality", ".devbook/design/interaction-guidelines.md#task-rows", ".devbook/design/interaction-guidelines.md#action-density-and-overflow", ".devbook/design/accessibility.md#roving-button-groups", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/domain/inbox/features.md", ".devbook/domain/inbox/features.md#journal-on-the-phone", ".devbook/domain/inbox/features.md#notes-on-the-phone"]
tests: [unit:dotnet:Backlog.Mobile.UI.UnitTests.InboxJournalFieldTests.The_header_is_the_date_line_and_the_field_shows_the_time_now_and_names_its_controls, unit:dotnet:Backlog.Mobile.UI.UnitTests.InboxJournalFieldTests.Today_s_lines_are_read_only_newest_first_and_carry_their_marks, unit:dotnet:Backlog.Mobile.UI.UnitTests.InboxJournalFieldTests.The_journal_chip_narrows_the_stream_to_today_s_lines, unit:dotnet:Backlog.Mobile.UI.UnitTests.InboxJournalFieldTests.Earlier_days_waiting_captures_fold_into_a_tray_that_presses_captures, unit:dotnet:Backlog.Mobile.UI.UnitTests.PhoneInboxScreenTests.The_kind_chips_are_one_group_with_exactly_one_pressed_and_one_tab_stop, unit:dotnet:Backlog.Mobile.UI.UnitTests.PhoneInboxScreenTests.Captures_notes_and_meetings_share_one_list_each_marked_with_its_kind, unit:dotnet:Backlog.Mobile.UI.UnitTests.PhoneInboxScreenTests.There_is_no_add_bar_and_the_journal_field_offers_the_editor, unit:dotnet:Backlog.Mobile.UI.UnitTests.PhoneInboxScreenTests.Expand_opens_the_editor_as_a_new_journal_entry_carrying_the_typed_words, unit:dotnet:Backlog.Mobile.UI.UnitTests.PhoneInboxScreenTests.A_new_meeting_address_opens_a_meeting_with_its_recording_running_and_the_inbox_lists_it]
```

```text
 Friday 4 December                              (refresh)
[ 14:05  What's happening?__________  (expand) ]
[        ____________________________ (dictate)]   <- journal field
[        ____________________________   (^)    ]
[ All | Journal | Captures | Notes | Meetings ]
[ 2 from earlier days waiting for the desktop ]     <- tray, on All only
 13:40  Called the plumber                          <- journal line, inert
 (c) Buy filters                                    <- kind mark leads every row
 (n) Release plan
 (m) Weekly sync
   expand  -> notes/new                (editor, Journal type, the typed words)
   notes/new?kind=meeting              (a meeting already recording)
```

The phone Inbox is today's stream of every Inbox Item the phone holds: today's
journal lines, today's captures this phone made, and the synced notes and
meetings that changed today, newest first. Each row's kind is its Content Kind,
and the screen shows the kind's name. Triage stays on the desktop.

| Rule | Requirement |
|---|---|
| The date heads the page | The header MUST be the date line alone, with the refresh control; sync state shows once, in the app bar. |
| One field, for the journal | The page MUST hold one text field, today's journal field, under the date: the time now in front of it, and dictate, expand and send (↑) beside it. |
| Enter sends a line | Enter MUST send the line, stamped with the time now, into today's journal; Shift+Enter starts a new line. |
| Expand opens the editor | The field's expand control MUST open the note editor as a new entry of the Journal type, carrying the words typed so far. |
| Bare field tools | The field's tools, and Today's quick-add tools, MUST be bare icons: no ring and no fill, the pressed one in `color-primary`. Only send keeps its fill. |
| One filter, fused | The kind filter MUST be one fused group of five chips: All, Journal, Captures, Notes, Meetings. |
| Exactly one on | Exactly one chip is pressed; All is the default. |
| Every row is marked | Every capture, note and meeting row MUST lead its metadata line with its kind mark, on every filter. |
| Journal lines are inert | A journal line MUST show its time, its words and the marks it carries, and offer nothing to press. |
| Earlier captures fold into a tray | On All only, the captures of earlier days the desktop has not taken in MUST fold into one tray row above the stream; a tap on it presses Captures. |
| No add buttons | The page MUST offer no **Note** or **Meeting** button, no `+` and no menu. |
| Captures come from elsewhere | A capture comes from a share from another app, the launcher's **Capture** shortcut, Focus, or the editor's Capture type, never from a button on the Inbox. |
| A meeting starts recording | `notes/new?kind=meeting` MUST open a new meeting that is already recording; in the editor, a meeting records from its **Record** tool. |
| `/notes` is the Notes filter | The `/notes` route MUST open the Inbox with the Notes chip pressed. |
| Back closes the sheet | With a sheet or dialog open, Android Back MUST close it and leave the page where it is. |

- **One field, for the journal:** a line jotted down is the commonest thing
  done on the phone, so it gets the field and the top of the page. Which of the
  other kinds a thought becomes is chosen in the editor, not by a button here.
- **Enter sends a line:** the line is written on the phone first and heads the
  stream at once. Unsent words wait while another tab is open, for today only.
  The Journal widget opens the page with the focus in the field.
- **Expand opens the editor:** the editor's type switch turns the words into a
  capture, a note or a meeting instead, per
  `.devbook/domain/inbox/features.md#notes-on-the-phone`.
- **Bare field tools:** a ring or fill on each tool would draw four buttons
  around three lines of text, and the field would read as a toolbar. Each tool
  keeps the 44px target and its name, per
  `accessibility.md#target-sizes-and-text`. Send keeps `color-primary` as its
  fill because it is the field's one commit.
- **One filter, fused:** the chips are one set, drawn as the desktop's view
  switch is, per `#group-shape-says-cardinality`. The group is one
  `role="group"` named "Kind" and one tab stop, moved by the arrows as
  `accessibility.md#roving-button-groups` says. Each chip carries
  `aria-pressed` and keeps the 44px target.
- **Exactly one on:** a press on the pressed chip leaves it on. The five do not
  combine, so the Ctrl rule of the header's scope chips does not apply. The
  Journal chip narrows the stream to today's lines. The Captures, Notes and
  Meetings chips list every item of their kind, not today's alone.
- **Every row is marked:** the mark follows `#task-rows`. The glyph stands
  alone, and its word is the tooltip and a visually-hidden span. A mark
  that showed only on All would leave the reader unsure what a filtered list holds.
- **Journal lines are inert:** a line is marked as a task or a life line on the
  desktop, which owns the journal; the phone only writes it.
- **Earlier captures fold into a tray:** an old capture still on its way is not
  today's news, and mixing it into the stream would bury today. The tray names
  how many wait and their titles on one row.
- **Captures come from elsewhere:** the capture sheet, a share and the editor's
  Capture type are where a thought is set down for triage; the Inbox lists it.
- **A meeting starts recording:** opened by its address, the person meets the
  recording controls at once and does not press record a second time.
- **Back closes the sheet:** a sheet or dialog opens without a navigation, so
  the history does not know it is there. Back is offered to the topmost open
  layer first, which takes it as Escape; with nothing open, Back walks the
  history as before. A capture opened from the Inbox closes back to the Inbox,
  not to the tab before it.

Captures leave the list once the desktop takes them in. Notes and meetings stay
and sync both ways. Glyphs and the empty states per filter are [TODO: clarify].

## Group Shape Says Cardinality

```meta
related: [".devbook/design/interaction-guidelines.md#shell-header", ".devbook/design/interaction-guidelines.md#workspace-panes", ".devbook/design/interaction-guidelines.md#focus-and-selection"]
```

A group of pressable options in application chrome is drawn in one of two
shapes. The shape says how its options belong together, which is the one thing
about a group a reader can see before pressing anything. How many are on at once
is the pressed state's to say, not the shape's.

| Rule | Requirement |
|---|---|
| Fused means one set | Sibling options read as one control MUST draw flush inside one border, with hairlines between. |
| Loose means related only by kind | Options that merely share a kind MUST be standalone bordered controls with a gap, never fused. |
| Not one of a set at all | A control that is simply on or off MUST stand alone, outside every group. |
| Still one group | A loose group is still one `role="group"` with one label and one tab sequence; only the drawing changes. |
| Selected on the edge it has | A fused option selects on the group's shared bottom edge; a loose option on its own border. |

- **Fused means one set:** the desktop header has three examples:
  - the repository scope (several on with Ctrl, its leading Brain chip set off
    by a divider inside the same border);
  - the view switch (exactly one on);
  - the Sessions group (two lists, at most one on).
- **Loose means related only by kind:** the desktop header's Dashboard and
  Tools, two takeovers from two contexts. The Calendar tab is a view option in
  the loose shape, outside the view switch: the switch's options are readings of
  Work, its goals and the plans and tasks that reach them, and the Calendar is
  not one of them.
- **Not one of a set at all:** the desktop header's Inbox and Devbook toggles, in
  the loose option shape. Inside a fused group such a control would read as one
  more of its options and behave as none of them.
- **Selected on the edge it has:** the fused edge is an underline beside the
  tint, so neither is colour alone.

## Combobox

```meta
related: [".devbook/design/accessibility.md#keyboard-navigation", ".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/domain/calendar/features.md#planned-hours"]
```

A combobox is a text field with a list of suggestions under it. The reader may
type anything, or take a suggestion instead of typing, and typing never narrows
the list. It follows the ARIA 1.2 editable combobox with list autocomplete. The
planned-hours figure is its first use.

| Rule | Requirement |
|---|---|
| The focus stays in the field | The keyboard focus MUST stay in the text field while the list is open. |
| Opening the list | Down, Up and Alt+Down MUST open the list, and so does a click in the field. |
| Moving through it | While the list is open, Down and Up MUST move the active suggestion and wrap at either end. |
| Taking a suggestion | Enter on the active suggestion, or a click on one, MUST take it and close the list. |
| Escape | Escape MUST close an open list and keep the text; on a closed list it clears. |
| A key the list used is not the host's | A surrounding Escape or Enter host MUST NOT hear the key that closed or took from the list. |
| Tab | Tab MUST close the list without taking anything and move the focus on as usual. |
| One commit per value | A value MUST be committed once: by a pick, Enter, or leaving the field. |
| A refused value goes back | When the host refuses a committed value, the field MUST restore the last standing value. |
| Never clipped | The open list MUST be at least as wide as its field, and never clipped. |

- **The focus stays in the field:** the field carries `role="combobox"`,
  `aria-expanded`, `aria-controls` naming the list and
  `aria-autocomplete="list"`, and `aria-activedescendant` names the active
  suggestion. The list is a `role="listbox"` of `role="option"` items.
- **Opening the list:** Down opens on the suggestion matching the field, else
  the first. Up opens on the matching one, else the last. Alt+Down opens with
  none active.
- **Taking a suggestion:** Enter with none active MUST commit the typed text.
- **Escape:** with the list closed, a host listening around the field hears the
  Escape too.
- **A key the list used is not the host's:** an example host is an editor that
  cancels on Escape.
- **One commit per value:** the browser's change event after an Enter is not a
  second commit.
- **A refused value goes back:** the host says why beside the field.

Review surface: storybook → *Inputs* → **Combobox** (empty, a suggestion taken, a
figure typed, a figure refused).

## Popover Button

```meta
related: [".devbook/design/accessibility.md#keyboard-navigation", ".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/design/interaction-guidelines.md#shell-header", ".devbook/design/design-principles.md#low-chrome-content-first"]
```

A popover button shows a small panel of the host's own controls beside a button.
They are settings a reader flips now and then and would rather not see all day. It is a
disclosure, not a menu. The panel holds switches, buttons and links, not menu
items, so the arrow keys stay those controls' own. The footer's **Settings** gear
(`#shell-header`) and the narrow filter bar's **Filter** menu use it.
`PopoverButton` in the shared library builds it.

| Rule | Requirement |
|---|---|
| A disclosure, not a menu | The trigger MUST carry `aria-expanded` and `aria-controls`; the panel MUST be a named `role="group"`. |
| Named on the trigger | A glyph-only trigger MUST carry its name in `aria-label`, keep the glyph hidden, and show a tooltip. |
| Tab walks in | The panel MUST follow the trigger in the DOM, so Tab moves into and past its controls. |
| Escape returns to the trigger | Escape anywhere in the open popover MUST close it and put the focus back on the trigger. |
| Outside click only closes | A click outside the open panel MUST close it and do nothing else. |
| It stays open while used | Pressing a control inside the panel, such as flipping a switch, MUST leave it open. |
| Lined up with its trigger | The panel MUST line up with the trigger's start edge, or its end edge at a row's end. |
| Opens toward the room | The panel MUST open below the trigger, or above it when the trigger sits at the window's bottom edge. |

- **Named on the trigger:** the tooltip shows the name unless the host gives
  another.
- **Tab walks in:** the component moves no focus. Opening the panel leaves the
  focus on the trigger.
- **Outside click only closes:** the control under the click does not act, and
  the focus stays where the click left it. A second press of the trigger closes
  it the same way.
- **It stays open while used:** a link that leaves the page closes it by
  leaving. A control that moves the reader's attention elsewhere, such as a row
  that jumps to what it names, closes it through the host's `CloseAsync`, and the
  focus goes where the host puts it. A switch or a Cancel still leaves it open.
  When a press removes the control that held the focus and the panel has none
  left to give it, the host calls `FocusAsync`: the focus goes to the trigger and
  the panel stays open. The Tasks pane's session queue does both.

Review surface: storybook → *Overlays* → **PopoverButton** (closed, open, a switch
flipped with the panel still open) and **PopoverButton closed by the host**.

## Action Density and Overflow

```meta
related: [".devbook/design/typography-and-layout.md#density", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/design/design-principles.md#low-chrome-content-first"]
```

This section uses four words in a fixed sense:

- An **act** is one thing the product does on an external tool, drawn as a
  button or a menu item.
- The **act set** is every act a subject offers. A task, a devbook chapter, a
  roadmap bar and a menu show the same act set.
- The **visible budget** is how many acts a surface shows before the rest go into
  an overflow menu.
- A **primary** act is pinned visible at every density; a **standard** act fills
  the budget in the order it was given.

The act set does not change between surfaces. What changes is how many acts fit
the room available. Density selects a button shape, a size and a visible budget
**together**, as one choice rather than three, so the three cannot be set
inconsistently.

| Density | Shape | Visible budget |
|---|---|---|
| Toolbar | Label and glyph, default size | 4 |
| Inline | Label and glyph, small | 3 |
| Compact | Glyph only | 2 |
| Menu | Trigger only | 0 |

Rules:

- The budgets are deliberately smaller than the act set. A busy surface's resting
  state is a short row and a menu, which is what
  `design-principles.md#low-chrome-content-first` asks for.
- **A primary act is pinned and still counts.** It displaces a standard act rather
  than adding a slot, so the budget is the budget.
- **A copy is pinned and does not count.** A copy is served by the clipboard
  component, and a menu item has no clipboard interop. A copy in overflow would
  claim to copy and silently not.
- An act the host explicitly marked as overflow is removed unconditionally and is
  never pulled back out.
- **One item never gets a menu.** Where the rule would put exactly one act into
  overflow, it stays visible and no trigger is rendered. A menu holding a single
  item costs a click, hides a label, and buys nothing.
- **A running act is exempt.** Collapse is recomputed as state changes, and an act
  the reader has just pressed MUST NOT be moved out from under them.
- **Unavailability never affects placement.** An unavailable act occupies the slot
  it would have occupied, disabled, carrying its reason. A reader who never sees an
  act concludes the product cannot do it. They file that as a missing feature,
  not as an account they have not connected.
- In a menu a row has no room for a second line. There an unavailable act's
  reason MUST be folded into its label, and the item MUST be skipped by the arrow
  keys rather than focused to refuse.
- Icon-only means **visually** icon-only. Every control keeps its accessible name,
  and is padded to the ≥ 44 × 44 px target
  (`accessibility.md#target-sizes-and-text`) even where the glyph is 16 px. A
  compact cluster is the same touch target with less ink in it.

Review surface: storybook → *Integrations* → **Density and overflow**.

## Timelines and Roadmaps

```meta
related: [".devbook/design/color-scheme.md#chart-roles", ".devbook/design/interaction-guidelines.md#keyboard-accessible-reordering", ".devbook/design/accessibility.md#keyboard-navigation", ".devbook/domain/work/requirements.plan.md#reading-and-rescheduling-on-a-timeline"]
```

A roadmap is a plan drawn against a time axis. It is the one surface in the
product where position carries meaning in two dimensions at once:

- quarters run across the top;
- swimlanes run down the left;
- bars, milestones and dependency arrows sit by their dates.

| Rule | Requirement |
|---|---|
| What a bar means | A bar's horizontal extent is its dates, and its row carries no ordering claim. |
| Snapping | Every gesture snaps to the week. |
| Preview is the result | The bar mid-gesture MUST already sit where the drop will commit, not as a beside-it ghost. |
| Keyboard parity | Every gesture MUST have a key: pick up, move by week or row, pull an end, drop, cancel. |
| Announcements | Each keyboard step is announced through a live region, and focus returns to the bar after a drop. |
| Milestones | A milestone MUST NOT be a one-day bar: it takes a glyph on its own row. |
| Marker kinds | Kinds of marker differ by **shape** as well as colour; each carries a full text description. |
| Dependencies | An arrow is resolved from where its two ends are drawn *now*, including mid-drag. |
| Contradictions are drawn | Where dependent work starts before its prerequisite ends, the arrow MUST double back. |
| Tracing | Pointing at or focusing a bar or milestone MUST trace its whole chain, upstream and downstream, ring the rest of the chain, and dim what is neither on it nor a sibling part. A pin wins over a hover. |
| Pinning | The arrow-count badge (arrows in + out) is a toggle that pins the trace; a bar click still opens the bar. A bar too short to hold the badge leaves it off, and T still pins it. |
| Separated arrows | Arrows sharing a column or a return gutter MUST be drawn apart while a free place is left; a lone arrow keeps its plain path. A same-row detour steps down only, never through its bar. |
| Parts | A [part](../domain/work/domain.md#part) of a split plan MUST show an `N/M` chip and say `Part N of M · also in <repo>` in its description, naming only bands that are drawn; pointing at one part frames its siblings, dashed. |
| Refusals | An invalid drop is refused rather than ignored. |
| Locked bars | A committed bar loses its grips and refuses to be picked up at all. |
| Colour | Lanes and bars take the chart roles in `color-scheme.md#chart-roles`; the library ships no hues. |
| Empty plans | No lanes, or lanes with no rows, renders an empty state rather than an axis. |

- **Snapping:** a plan is not accurate to the day, and an axis ruled in quarters
  cannot show that it is.
- **Keyboard parity:** a chart that can only be dragged is a chart some people
  can read and nobody can edit. See `#keyboard-accessible-reordering`.
- **Milestones:** a milestone has no duration and no edge to pull. At a year's
  zoom a one-day bar is a sliver nobody can hit.
- **Marker kinds:** the description says what the marker is, which lane and row,
  and its date.
- **Dependencies:** an arrow is therefore never a stale line. An arrow with one
  end missing draws nothing.
- **Contradictions are drawn:** the arrow is not straightened. The detour is the
  reader's cue that the plan contradicts itself.
- **Tracing:** a slip travels the whole chain, so a trace that stops at the
  direct links hides what it moves. Something with no arrows dims nothing.
- **Pinning:** a hover is lost the moment the pointer moves to follow the chain.
  The badge carries no grip, so pressing it never starts a drag.
- **Separated arrows:** overlapping runs read as one arrow, and a reader cannot
  tell which bar it joins.
- **Parts:** one item is drawn as several bars, and the chip and frame say it is one
  piece of work. Ring, dashed frame and dimming differ by shape, so colour is
  never the only cue.
- **Colour:** a caller passing hues of its own owns them.
- **Empty plans:** an axis above nothing promises a plan that has not been made.

Review surface: storybook → *Roadmap*.

## Atlas Maps

```meta
related: [".devbook/design/interaction-guidelines.md#motion-and-reduced-motion", ".devbook/design/accessibility.md#keyboard-navigation", ".devbook/domain/brain/features.md#lobes-atlas", ".devbook/domain/brain/requirements.md#requirement-a-scroll-zooms-toward-the-pointer"]
```

An atlas is a map the reader turns and zooms, drawn full-window. The Lobes atlas is
the first.

**Floating layout.** The map fills the atlas and every other part floats over it:

- the title at the top left;
- the left panel, with the scope card under it;
- the picture's controls and chips at the top right;
- the list of marks down the right;
- the foot along the bottom.

A drag or a scroll that starts on a floating part leaves the camera alone. In a
window 60rem wide or narrower nothing floats: the parts stack in one column in the
order the keyboard meets them. That order is the title, the controls, the chips on
one row that scrolls sideways, one disclosure folding the panel and scope card
away, the map with its list under it, and the foot.

**Camera.**

| Rule | Value |
|---|---|
| A drag | Turns the map like a globe in the hand; a brisk one carries on after release and comes to rest within about a second and a half. |
| A scroll | Zooms toward the point under the pointer, easing to each step. |
| Zoom range | Half to 2.4 times; the foot reads it as a percentage. |
| A new layout | Eases the camera home to the default view, the short way round. |
| Reduced motion | The map holds still, and zoom and the default view arrive at once. |

Where the idle turn starts, stops and pauses is the recorded deviation in
[Motion and Reduced Motion](#motion-and-reduced-motion).

## Collapsible Side Panel

```meta
related: [".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository"]
```

A panel beside a map or diagram may fold away so the picture takes the full width. The
Factory map's settings panel is the first.

| Rule | Requirement |
|---|---|
| A disclosure | The hide button and the rail MUST carry `aria-expanded` and `aria-controls` naming the panel; the collapsed panel is `hidden`, so the reference still resolves. |
| A rail, not nothing | Collapsed, the panel leaves a rail at least 44px (2.75rem) wide whose label says what a press does: "Show settings panel". |
| Focus follows the press | Collapsing with the hide button moves the focus to the rail; reopening from the rail moves it to the hide button. A key from the picture: [Map Keys](#map-keys). |
| A selection reopens it | Picking something the panel edits opens it again; the view's own first selection does not. |
| Remembered per device | The choice is kept on the device, expanded by default. |

## Factory Map

```meta
related: [".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository", ".devbook/design/interaction-guidelines.md#collapsible-side-panel", ".devbook/design/interaction-guidelines.md#save-state-indicator-vocabulary", ".devbook/design/interaction-guidelines.md#focus-and-selection", ".devbook/design/interaction-guidelines.md#shell-header", ".devbook/design/accessibility.md#keyboard-navigation", ".devbook/design/accessibility.md#roving-button-groups", ".devbook/design/typography-and-layout.md#iconography", ".devbook/design/color-scheme.md#domain-view-element-tones"]
```

The Factory map edits a repository's `.devbook/factory.json` (ADR 0094 §23). An
edit that passes is proposed as a pull request, and one the checker refuses stays
a draft on this device. The blocks above the map say where the edits stand.

### Map Layout

```meta
```

```text
Factory map   [ Map | Grid ]   [ Horizontal | Vertical ]

Queue → start steps → ◇ Which lane?
                        ├ (route pill) Lane A   Plan  Implement  Review   …  (Ready ↺ 3)  Personal Validation
                        ├ (route pill) Lane B   Plan  ┆Implement┆ Review   …  (Ready ↺ 3)  Personal Validation
                        └ (route pill) Lane C   Plan  Drafting   Check review … ┆Ready check┆ Personal Validation
                                                └──── loop brackets, nested by track ────┘
Merge band, or the ship flow at Dark
```

The picture is Horizontal. Vertical turns it a quarter: the start runs top to
bottom above Which lane?, and the lanes stand side by side as bordered boxes, the
lane's name inside, steps top to bottom.

| Part | Rule |
|---|---|
| Orientation | A Horizontal / Vertical radio group beside Map / Grid, shown only in the Map view |
| Defaults | Map and Horizontal; the device remembers both ([ADR 0094 §23](../arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md#23-the-factory-tab-is-one-page-per-repository)) |
| Start | Queue and the start steps flow in the lanes' direction into Which lane? |
| Branches | One pill per lane names its route; its title holds the whole label |
| Slots | Every lane lays its steps on the same slots, one per role, in run order |
| Skipped role | A dashed slot carrying the role's name; not a card, not focusable |
| Scroll | Horizontal: a row never wraps, and the map scrolls sideways |
| Last | The merge band, or the ship flow at Dark |

- **Slots by role:** a role sits in the same column, or row, in every lane.
  Drafting takes Implement's slot and Check review takes Review's, so the spec lane
  lines up with the code lanes. An added gate, or a second phase of one kind, gets
  its own slot right after the step it follows, and the other lanes leave it blank.
- **Step card:** two lines.
  - Line one: the name, the step's note, and `↺ n` when it goes back.
  - Line two, on a phase: the runner's glyph ([Iconography](typography-and-layout.md#iconography)),
    then the agent or `/plugin:skill` in mono, cut off with its full value in the title.
    Unset, it reads *default agent* in italics.
  - A model · effort tag ends line two with only what is set, and is absent when
    neither is. Its title names both, an unset one as *default*.
- **Kinds:**
  - A phase a skill runs is a dashed card.
  - The ready check is a checkpoint pill, not a card: its name and `↺ n`, edged in
    the check blue ([tone](color-scheme.md#domain-view-element-tones)), still selectable.
  - A step the person answers, Personal Validation among them, is amber: a
    `color-warning` surface inside a `color-primary-dark` edge.
- **Loops:** each loop is a bracket from the step that goes back to the step it
  returns to. It sits above the row in Horizontal and along the lane's left edge in
  Vertical. A loop that overlaps a shorter one takes an outer track, so loops nest.
  The ready check's bracket takes the check blue, every other `color-border-strong`.
  Brackets are `aria-hidden`; the card's label says where it goes back and how many rounds.
- **The "+":** it sits in the gap between two steps and adds a gate there. It shows
  on hover, or while focus is inside the step's cell. Only its opacity changes, so it
  stays a button in the tab order.

### Pending Pull Request and Export

```meta
```

- **Pending band:** shown while the repository's edits wait in a pull request.
  Its heading names the pull request and its state, or "state not read" when
  GitHub did not answer. It says the map shows what the pull request proposes and the next edit that
  passes is committed onto its branch; with the state read, it adds that runs
  follow the committed file until it merges. A link opens it on GitHub.
- **Export callout:** offered while Backlog still keeps a configuration from
  before the file moved into the repository. It is offered only when nothing was
  exported, no pull request is pending, no draft is kept, and the repository
  commits no file. Its button opens a pull request that adds the file, and the
  person merges it. From then on the callout names that pull request and never
  offers the export again.

### Discard Draft

```meta
```

While the map draws a draft, the save indicator reads `Draft kept on this device`
([vocabulary](#save-state-indicator-vocabulary)), and a Discard draft button sits
under the problems list. A draft is kept when the checker refuses an edit, or when
no pull request could carry it.

Discard draft asks first, in a destructive confirmation: "Discard the draft?".
Confirming cancels an edit still being typed or waiting, throws the draft away,
and draws what the pending pull request proposes or the repository commits. The
problems, the button and the label go with it. Cancelling keeps all three.

**Why:** the draft is on this device alone, so nothing restores it once discarded.

### Map Keys

```meta
```

| Arrow on a step card | Horizontal | Vertical | Moves the focus to |
|---|---|---|---|
| Along the lane | ArrowLeft / ArrowRight | ArrowUp / ArrowDown | The previous or next card in the lane |
| Across lanes | ArrowUp / ArrowDown | ArrowLeft / ArrowRight | The lane before or after: its step in the same slot, else the nearest, the earlier on a tie |

| Other key on a step card | Does |
|---|---|
| Escape | Closes the open panel; with the panel closed, clears the selection to the route |
| Delete | Removes the selected gate, as its Remove gate button does |

- **Arrows:** they move the focus, never the selection, and stop at an edge
  without wrapping. A pair's two cards count as two cards in lane order. Across
  lanes they follow the role's slot ([Map Layout](#map-layout)), never the card's
  position, and a dashed slot is never a landing.
- **One tab stop:** the selected card holds the map's one tab stop, else the
  map's first card. The stop follows the selection, not the focus, so Tab
  returns to the card the panel edits. This differs from
  [roving button groups](accessibility.md#roving-button-groups), where the stop
  moves with the focus.
- **Escape:**
  - Closing the panel leaves the focus on the card, which is still there; this is
    the key case of *Focus follows the press* in
    [Collapsible Side Panel](#collapsible-side-panel). The next Escape clears the
    selection without opening the panel again.
  - An Escape the map takes goes no further. With the panel closed and the route
    selected the map takes none, so the shell closes the tab
    ([Every way back works](#shell-header)).
  - While Discard draft asks its question, the dialog owns Escape and the map
    takes no key. A field in the panel keeps its own keys, Escape included.
- **Delete:** acts only on a selected gate that can be removed. A phase, Personal
  Validation, or a gate that is not selected ignores it. Like the button, it asks
  no confirmation. The focus moves to the card before the removed gate, or after
  it when the gate came first.
- **Modifiers:** a key held with Alt, Ctrl, Meta or Shift is not the map's and
  passes through.
- **Discoverable:** each card names its keys in `aria-keyshortcuts` and in its
  title. A selected gate that can be removed adds Delete to both, and the Remove
  gate button's title reads "Or press Delete on the gate's card."
- **Known gap:** the arrows do not refuse the browser's default, so an arrow can
  also scroll a map that scrolls.

## Devbook Status Marks

```meta
related: [".devbook/design/accessibility.md", ".devbook/design/color-scheme.md", ".devbook/domain/devbook/features.md", ".devbook/domain/devbook/requirements.md#remarks-on-a-chapter", ".devbook/domain/devbook/requirements.md#requirement-a-card-carries-the-remarks-of-its-chapter"]
```

**Run-state dots.** A scenarios file's dot in the Devbook menu reads one of four
states by shape as well as colour: passed, failed, stale or never run. A
screen reader hears the state. A legend under the menu draws the four dots beside
their words, so the shapes need not be learned.

**Feature cards.** On a context's Features page a proposed feature's card is dashed.
The deprecated ones are gathered, struck through, in one box at the end of the last
column.

**Remark marks.** A Devbook menu row and an arc42 navigation row whose page has
remarks carry a mark at the row's trailing edge. While any remark is open it is a
filled brand pill with the open count; once all are resolved it is a hollow grey
ring with no count. The two differ by shape as well as colour. A folder, and an
arc42 chapter that holds a list, carries the mark of the pages beneath it, with
the open counts summed.

The drawing is hidden from a screen reader, which hears ", 2 open remarks" or ",
remarks resolved" after the row's label. Brain rows carry no mark.

In a Devbook menu whose area shows remarks, the open pill is a button of its own over
the row's end: it opens the page at its first open remark. Pressing the rest of the row
works as before. The resolved ring is never a button, nor is a pill in the arc42 navigation.

**Card remarks.** A Domain view card drawn from a chapter carries
[its chapter's remarks](../domain/devbook/requirements.md#requirement-a-card-carries-the-remarks-of-its-chapter)
as the same mark as a menu row, beside its heading and outside the card's button: a
feature card's sits at its top-right corner beside the Brain notes badge, a Behaviour
node's beside its fold's trigger line. In Always true a rule's mark ends its claim's
line, and a group's stays beside its heading while the about links keep the far edge.
A parent card counts its sub-chapters' remarks too, except those drawn as other cards on
the same page.

The thread opens under the card's body, or where its detail opens, `--spacing-sm` below
it like the From your Brain box. It lists only the remarked passages, with the read
view's controls. A remark shows in exactly one thread per
page: a parent's thread leaves out the sub-chapters that draw their own. In Always true
a group's thread holds its rules' remarks until "Show where each is enforced" opens one
under each row; a group with no chapter always does. A thread with no remarks is not drawn.

A remark starts from the read view's 💬, beside the card's heading and never inside
another button, named "Add a remark on" and the heading. It shows while its own card is
hovered, not a card nested in it, while it has focus, and always on touch; Tab reaches it
at any time. It is there only where the card's thread opens: not on a closed Behaviour
node, nor on a rule whose group holds its thread. A context's page has one, on its title.
It puts the remark on the chapter's heading, where As written draws it.

Selecting words in a card floats the same button beside them, as in the read view, also on
Ctrl+Alt+M. The remark then quotes the words and goes on the block that holds them, or on
the heading for words the page composed. The card's own 💬 does the same while words in
that card are selected. On an archived repository there is no icon and no floating button,
and the mark and thread only read.

## Materialization

```meta
related: [".devbook/design/README.md#living-reference-the-ui-storybook", ".devbook/design/accessibility.md", ".devbook/arc42/05-building-block-view.md#interaction", ".devbook/arc42/11-risks-and-technical-debt.md#technical-debt"]
```

Where these rules live in code is the [building block view](../arc42/05-building-block-view.md#interaction).
Where the code falls short is debt records 0005 to 0012 ([list](../arc42/11-risks-and-technical-debt.md#technical-debt)).
