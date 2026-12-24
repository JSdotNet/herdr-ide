# ADR 0098: The desktop shell: stack, view switch and windows

```meta
date: 2026-12-23
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/arc42/02-constraints.md", ".devbook/arc42/04-solution-strategy.md", ".devbook/arc42/06-runtime-view.md#main-window-close-hide-and-quit", ".devbook/design/interaction-guidelines.md#shell-header", ".devbook/design/interaction-guidelines.md#workspace-panes", ".devbook/design/interaction-guidelines.md#group-shape-says-cardinality", ".devbook/design/interaction-guidelines.md#save-timing-and-debounce", ".devbook/design/component-libraries.md", ".devbook/design/accessibility.md#target-sizes-and-text", ".devbook/domain/work/features.task.md#search-filter-and-organize", ".devbook/domain/work/features.task.md#board-view", ".devbook/domain/work/features.plan.md#reading-and-rescheduling-on-a-timeline", ".devbook/domain/calendar/features.md#calendar-view", ".devbook/domain/sessions/features.md#session-inventory", ".devbook/domain/sessions/features.md#in-progress-by-task", ".devbook/domain/inbox/features.md#incoming-queue", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md#1-the-server-lives-in-the-desktop-process-on-loopback", ".devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md", ".devbook/arc42/adr/0097-goals-and-impediments-replace-sprints.md", ".devbook/arc42/adr/guidelines/0004-solution-structure.md#deviations-and-gaps"]
c4: [backlog.desktop, backlog.desktop.shell]
c4-touches: [backlog.mobile, backlog.cloud, backlog.desktop.inbox, backlog.desktop.devbook, backlog.desktop.work, backlog.desktop.sessions, backlog.desktop.insights]
```

The desktop channel is a .NET MAUI Blazor Hybrid app: Razor components in WebView2 inside the
WinUI 3 head. Its shell shows one **main view** or one **takeover** per window, and each module
brings its screens as **surfaces** registered in one catalog. Any surface can open in OS windows
of its own, as a page on the app's loopback listener, through the `open_window` tool or from a
`backlog://` link. Closing the main window hides the app in the notification area.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built. A **local** decision; every
bare ADR number below means the local one.

## Context

```meta
```

This record merges ADR 0001 (the desktop stack), 0022 (one main view picked by a view switch) and
0043 (a surface can open in its own window).

**The stack must be startable and testable like the rest of the system** while it stays
local-first (chapter 2): content on the local disk, native background workers holding local
credentials, full offline use. Plain WinUI 3 has no Chromium surface for Playwright and no Aspire
resource of its own. A browser app sandboxes storage and cannot host the workers.

**Several screens read the same tasks.** The Board, the Calendar and the Roadmap are readings of
the work, not places beside it. Side-by-side panes inside one window left each reading a slice of
the screen, and the repository owner did not want them.

**A person still wants two screens at once,** and agents need a link that shows the person a
screen. A second OS window answers both without side-by-side panes.

**A screen listed in the shell is a shell edit.** While the shell named every surface in an enum,
a module's new screen changed the shell, and every way to open a surface would have repeated the
list.

## Decision

```meta
```

```mermaid
flowchart LR
    Modules["Module .UI projects"] -- "register ShellSurface" --> Catalog["ISurfaceCatalog"]
    Catalog --> Home["Home: main view or takeover"]
    Catalog --> Window["SurfaceWindow (/window/{surfaceId})"]
    Catalog --> Web["Loopback page (/window/{surfaceId})"]
    Catalog --> Tool["open_window"]
    Catalog --> Link["backlog:// activation"]
    Tool -- "target: desktop" --> Window
    Tool -- "target: web" --> Web
    Link --> Window
```

### 1. The desktop channel is .NET MAUI Blazor Hybrid

```meta
```

`Backlog.Desktop` is a MAUI head on Windows, the WinUI 3 head, rendering `Backlog.Desktop.UI`'s
Razor components in WebView2. It runs as a full native process, so local files, background
workers and offline use hold as they would in plain WinUI 3. Interactive elements carry stable
`id` and `data-testid` attributes.

- **Aspire registers the head** as the explicit-start `desktop` resource, a `dotnet run` process,
  so a machine without the MAUI workload still starts the rest.
- **Playwright drives the same components** in `desktop-web-harness`, which hosts
  `Backlog.Desktop.UI` in a browser.
- **A Debug build opens WebView2's remote debugging port,** so the running app can be read over
  CDP (`.agents/skills/diagnose.md`).
- **A Release build is packaged as MSIX;** a Debug build runs unpackaged.
- **Every drag is built on pointer events.** WebView2 aborts a native HTML5 drag about five
  milliseconds after it opens, so a library built on drag events cannot run in the head
  ([component libraries](../../design/component-libraries.md)).

### 2. A module registers its surfaces in one catalog

```meta
```

A module's `.UI` project registers a `ShellSurface` (`Backlog.SharedKernel`) in the container, as
it registers a `SettingsSection`. `ISurfaceCatalog` holds them, views first and each group by
`Order`, and leaves out a surface whose feature is off.

| Field | Holds |
| --- | --- |
| `Id` | A stable lower-case string, such as `devbook`: what a route, the tool and a link name. A second registration of one id is refused. |
| `Title` | Its name in the header and in its window's title. |
| `Group` | `View` or `Takeover` (§3). |
| `Order` | Its place within its group, lowest first. |
| `Component` | The component that renders it. |
| `FeatureKey` | The feature it is offered behind, or none. |
| `QueryKeys` | The query keys it accepts (§9). |
| `EscapeCloses` | Whether Escape closes it, false for a surface that keeps Escape for its own keys. |

`Home`, `SurfaceWindow`, the loopback pages, `open_window` and `backlog://` activation all read
this one catalog, so a module's new screen needs no shell edit. The id `proposals` is reserved for
the proposal queue's Review pane and answers "not available" until it registers.

A surface opened only from content, such as a click demo's window or the agent request window,
registers like any other but is never offered in the header: the shell's `PlacedTakeovers` list
leaves it out of the header's groups, and it opens on the thing it shows.

### 3. One main view, always; a takeover hides it

```meta
```

A window's workspace shows exactly one **view** surface: Goals, Tasks, Board, Roadmap, Calendar or
Changes. A view is never closed, only replaced by another view; pressing the pressed one changes
nothing, and neither Escape nor a resize closes it. Tasks is what the shell opens on when nothing
was remembered, and a view the catalog stops offering falls back to Tasks.

A **takeover** surface — the Inbox, the Devbook, Sessions, Pull requests and the rest — hides the
workspace and keeps the main view underneath, so closing it shows that view as it was. One takeover
at a time. Escape closes a takeover unless it registered `EscapeCloses: false`, as the Inbox does,
whose Escape leaves triage. Routing an Inbox item reloads the task list's data and changes neither
the view nor the takeover. The header's groups, order and ways back are the
[shell header](../../design/interaction-guidelines.md#shell-header)'s. The shell has no side panes.

### 4. The shell's choices are stored as surface ids, and older names still read

```meta
```

`shell-navigation.json` holds `lastView` and `lastSurface` as surface ids, written on every change,
beside each view's own choices such as `boardColumns` and `calendarPlansShown`.
`ShellNavigationStore` reads an older file into this shape, so no path brings back a retired one:

| The file holds | It reopens as |
| --- | --- |
| No `lastView` | The Tasks view |
| `lastSurface: Roadmap` | The Roadmap view, over the workspace |
| A `ShellView` member name, `InProgress` included | That view's id; `InProgress` reads as `goals` |
| A `WorkspaceSurface` member name | That takeover's id; `Workspace` reads as no takeover |
| An id no surface offers | The workspace, on the stored view or Tasks |

The retired names are kept as a read-only map, never written again.

### 5. A jump goes through the navigator of its window

```meta
```

A surface jumps to another, as "Open task" or "Open in Devbook" do, through the
`ISurfaceNavigator` scoped to its window: `Show(surfaceId, query)`. The jump stays in the window it
was clicked in, and that window's title follows.

### 6. Any surface pops out, as often as asked

```meta
```

Any registered surface opens in another OS window from the main window, each press another window,
so one surface can be open in the main window and in several of its own. The trigger and the
popped-out window's slim header are the
[shell header](../../design/interaction-guidelines.md#shell-header)'s.

The desktop head draws two icon-only toggles as native controls in the trailing content of MAUI's
`Window.TitleBar`, left of the caption buttons, which the system still draws: **Keep on top**, and
**Remember this window** (§7). A host with no OS windows draws neither. No surface draws a close
of its own in a popped-out window: the window hands it no close callback, and the OS close button
closes it.

The title bar's title follows the surface. A surface may name its own window instead, through the
window it renders in: a click demo's window reads the demo's file name, such as
`features.demo.html`, so several demo windows can be told apart in the taskbar. In the main window,
and in a tab no head names, the surface title stays.

### 7. Each window keeps its own view state, and a window reopens only when remembered

```meta
```

`WindowStateLifetime` is `Scoped` in both heads: one scope per MAUI window, one per circuit in the
harness. Data and change signals stay singletons, so a task saved in one window reloads in the
others. A Debug build validates scopes, so a captive dependency fails at start.

Nothing reopens by default. **Remember this window** marks one popped-out window to reopen at the
next start, after the main window, on what it last showed and at its own last bounds. Quitting
keeps it remembered; closing the window, **Show in main window** or a second press of the toggle
forgets it. A remembered surface the catalog no longer offers is dropped, and a missing or corrupt
store opens nothing extra. A window not remembered opens where its surface's last window stood,
kept on top if that one was.

`shell-windows.json` holds the per-surface bounds under `surfaces`, the kept-on-top surfaces under
`onTop`, and the remembered windows under `remembered`.

### 8. Closing the main window hides it in the notification area

```meta
```

Closing the main window flushes the navigation and window stores and hides it to a tray icon; the
process, the MCP listener and the popped-out windows keep running. The tray's **Quit**, sign-out,
shutdown and an MSIX update end the app. A second launch, a `backlog://` link, a toast press or
**Show in main window** brings the main window back. The states are drawn in the
[runtime view](../06-runtime-view.md#main-window-close-hide-and-quit).

Two per-machine switches on the MCP server settings page govern it: **Keep running in the tray
when closed**, on by default, and **Start Backlog when I sign in**, off by default, an MSIX
`StartupTask` that starts straight to the tray and is disabled in an unpackaged build. When Windows
reports the startup task disabled by the person or by policy, the switch is disabled and points to
Task Manager's Startup apps.

### 9. A window's route is `/window/{surfaceId}`, with the keys its surface registered

```meta
```

A popped-out window renders `/window/{surfaceId}`, and the query takes only the keys its surface
registered. Among them:

| Key | Surfaces | Opens |
| --- | --- | --- |
| `plan=<tag>` | Tasks, Board, Roadmap | On that plan. |
| `entry=<id>` | Tasks | That entry in its editor, widening the window's scope to its repository. |
| `chapter=<path>`, optional `scope=<owner/name>` or `scope=brain` | Devbook | That chapter, or that Brain note (ADR 0092 §9); without `scope`, in the window's repository scope. |
| `repo=<owner/name>` or `repo=brain`, `page=<path>`, `demo=<path>`, optional `place=<address>` | Devbook demo (`devbook-demo`) | The demo `demo` names, only when it is one the Domain page `page` offers in that repository, at `place` when the demo names it, else at its first place. The repository key is `repo`, not `scope`: the window's scope chips rewrite a surface's `scope`, and a demo belongs to its page, not to the window's scope. |

### 10. The surfaces are served as web pages, opened by `open_window` and `backlog://`

```meta
```

- **The web harness** opens a pop-out in a new browser tab.
- **The installed app serves `/window/{surfaceId}`** as an interactive server page on its loopback
  MCP listener (ADR 0093 §1), and no other page of the shell. A web link carries a single-use
  token valid for 10 minutes; the first load exchanges it for an HttpOnly, `Secure`,
  SameSite=Strict cookie, which expires after 8 idle hours. A refused load answers 401 with a page
  asking for the window to be opened again.
- **`open_window(surface, target, plan?, entry?, chapter?, scope?)`** refuses a surface or a key
  the catalog does not offer. `target: "desktop"` opens a native window and says whether one
  opened; `target: "web"` returns a tokenized link and opens nothing. Both answers carry the
  matching `backlog://window/{surfaceId}?…` link. The tool needs the `ui:open` scope, and every
  minted link is logged without its token (ADR 0093 §11).
- **The installed app registers the `backlog` protocol.** A `backlog://window/…` link opens a
  native window in the running app. It carries no token, so a brief or a digest read days later
  still opens it.
- **No feature flag** gates pop-out, the routes or the tool; a surface's own flag hides it
  everywhere the catalog is read.

## Why

```meta
```

- **One stack runs, tests and ships the desktop:** Aspire starts it, Playwright drives its
  components, and the WinUI head keeps every native guarantee. The mobile channel is MAUI too.
- **A view is a reading, not a place.** Exactly one is on screen, so the shell can never render
  empty, and a new reading costs one registered surface.
- **A takeover is somewhere a person goes and comes back from,** with the view waiting underneath.
  Triage and a chapter read full width.
- **A second window gives two screens at once** without side-by-side panes inside a window.
- **One catalog keeps every way in agreeing:** the header, a window, a page, the tool and a link.
- **A stored name is never rejected:** a person reopens on the screen they left.
- **A `backlog://` link stays valid** because the protocol opens only the installed app; a web
  link must be short-lived because the listener serves full UI access.
- **The app outlives its main window,** so a session keeps the `backlog` tools after the window
  closes.

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| Plain WinUI 3 | No Playwright, and only a generic executable in Aspire. |
| A standalone Blazor WebAssembly PWA | Sandboxed storage and no native background workers. |
| Board, Calendar or Roadmap as side panes | They would sit beside the list they replace. |
| Board, Calendar or Roadmap as takeovers | Escape would close the person's working view. |
| Side-by-side panes inside one window | Each reading had a slice of the screen; the owner removed them. |
| Keep the surface enums and list each surface in the shell | Every window, page, tool and link would repeat the list. |
| Reject or reset an older `shell-navigation.json` | The person loses the screen they left. |
| One window per surface, focused on a second press | A person may want one surface twice, on two plans or two chapters. |
| Restore the whole window layout at start | A layout across changed monitors is more often wrong than right. |
| A remembered window that stays remembered once closed | It would come back unasked. |
| Tokens in `backlog://` links | A 10-minute token is dead in a digest read the next morning. |
| A feature flag for pop-out | The surface's own flag already decides where it appears. |
| The toggles among the caption buttons | Windows keeps that area for its own buttons. |
| A title bar drawn by Blazor | Drag regions would be re-sent on every layout and DPI change. |
| A surface's own ✕ in a popped-out window | It repeats the OS close button. |

## Consequences

```meta
```

- **The MAUI workload, Blazor Hybrid wiring and WebView2 are moving parts** plain WinUI 3 did not
  have.
- **End-to-end tests run the components in a browser, not the head.** The title-bar toggles, the
  tray and the startup task are MAUI code no test project references, checked by a unit model and
  by hand.
- **Exclusivity is no longer free.** The group field and the catalog keep one view or one takeover
  on screen, and tests have to.
- **A scoped window state can be captured** by a root-resolved worker; Debug scope validation
  catches it at start.
- **The loopback listener serves interactive pages,** guarded by a token and a cookie besides
  ADR 0093 §1's `Origin` check.
- **The retired enum names stay in a read map,** so an older file still reads.
- **A chapter cannot be read beside the task list in one window;** a second window does that.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-23 | Carried from ADR 0043 as amended on `main` (`3571e4e7c`, PR #2843, for the code of PR #2842, landed by `25b511199`). §2: a surface opened only from content, the click demo's window and the agent request window, is not offered in the header. §6: a surface may title its window, the demo's file name. §9: the `devbook-demo` surface's `repo`, `page`, `demo` and `place` keys. | The repository owner wants a demo beside its chapter in a window of its own, told apart by its file name; the record lagged the code. |
| 2026-12-20 | One record for the desktop shell, merging ADRs 0001, 0022 and 0043. Dropped: the side panes and their `lastEnabledPanes` migrations, removed since; the Roadmap's feature switch, which no longer gates it; Playwright attaching to the head over CDP, since the tests drive the web harness. Kept: routing an Inbox item reloads the task list in place (§3), and a startup task Windows disabled locks the switch (§8). | Plan `backlog-solution-refactor`. |
| 2026-12-03 | The header grouping, the pop-out trigger and the slim header moved to the shell header's design chapter. | A record keeps the architecture; the shell's layout is the design chapter's. |
| 2026-12-01 | The `inbox-pane` flag is retired; the Inbox is always offered. | The Inbox is finished. |
| 2026-11-19 | The side-pane migrations are removed; `lastEnabledPanes` is no longer read. | Every install had already rewritten its file. |
| 2026-11-18 | The Calendar leaves the view switch for a tab of its own and stays a view (ADR 0099). | The Calendar owns its grid. |
| 2026-11-11 | **Keep on top** and **Remember this window** move into the native title bar; no surface draws a close of its own in a window. | The owner wants them beside the system buttons and no second ✕. |
| 2026-11-11 | `open_window` needs `ui:open`, the link cookie expires after 8 idle hours, and every minted link is logged (ADR 0093 §11). | Any holder of the shared token could mint full UI access. |
| 2026-11-10 | Closing the main window hides it to the tray; **Quit** quits; keep-alive and start at sign-in are switches. | Closing the window stopped the MCP listener. |
| 2026-11-04 | A person can remember a popped-out window, and each surface remembers **Keep on top**. | The owner wants chosen windows back without the app guessing a layout. |
| 2026-10-29 | Pop-out windows accepted as built; the link cookie is `Secure`. | The plan built every part. |
| 2026-10-28 | Modules register surfaces in one catalog, the enums retire, and any surface pops out (was ADR 0043). | Two screens at once without side-by-side panes, and links for the bots. |
| 2026-10-17 | In progress becomes the Goals view (ADR 0097 §9). | Goals replace sprints. |
| 2026-10-15 | The Devbook takes the whole screen as a takeover, and the side panes go. | Side by side, each had half a screen. |
| 2026-10-13 | The repository scope gains the Brain (ADR 0092 §9). | The Brain is the scope of what no repository holds. |
| 2026-10-12 | The Inbox takes the whole screen, and keeps Escape. | Triage wants the whole screen. |
| 2026-10-07 | One main view picked by a view switch; takeovers replace it (was ADR 0022). | The Board, Calendar and In progress read the same tasks. |
| 2026-08-05 | .NET MAUI Blazor Hybrid replaces plain WinUI 3 (was ADR 0001). | Aspire must start the stack and Playwright must drive the UI. |
