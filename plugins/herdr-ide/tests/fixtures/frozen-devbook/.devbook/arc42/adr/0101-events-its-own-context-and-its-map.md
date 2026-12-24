# ADR 0101: Events: its own context and its map

```meta
date: 2026-12-23
related: [".devbook/arc42/09-architecture-decisions.md", ".devbook/domain/events/context.md", ".devbook/domain/events/context.md#events-area", ".devbook/domain/events/domain.md#knowledge-event", ".devbook/domain/events/domain.md#event-series", ".devbook/domain/events/domain.md#harvest-task-policy", ".devbook/domain/events/domain.md#place", ".devbook/domain/events/features.md#harvest-task", ".devbook/domain/events/features.md#events-on-the-phone", ".devbook/domain/events/features.md#add-an-event-over-mcp", ".devbook/domain/events/features.md#events-pane", ".devbook/domain/inbox/features.md#route-to-event", ".devbook/domain/capture/features.md#event-page-monitor", ".devbook/domain/calendar/features.md#calendar-view", ".devbook/domain/sync/context.md", ".devbook/arc42/02-constraints.md#technical-constraints", ".devbook/arc42/05-building-block-view.md", ".devbook/arc42/05-building-block-view.md#desktop-app", ".devbook/arc42/06-runtime-view.md#talk-note-attach", ".devbook/arc42/07-deployment-view.md#cloud-deployment-azure", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync", ".devbook/arc42/08-crosscutting-concepts.md#feature-enablement", ".devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md", ".devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0091-chapter-diagrams-are-mermaid-drawn-on-demand.md", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/arc42/adr/guidelines/0004-solution-structure.md", ".devbook/arc42/adr/guidelines/0013-resilience.md", ".devbook/arc42/adr/guidelines/0011-security.md", ".devbook/design/component-libraries.md#diagram-and-graph-strategy"]
c4: [backlog.desktop.events]
c4-touches: [backlog.desktop.work, backlog.desktop.brain, backlog.desktop.inbox, backlog.desktop.calendar, backlog.desktop.sync, azureMaps]
```

Events is a bounded context of its own for the knowledge events a person attends to learn
something, and their series. It owns its documents on a replica container of its own, names
Brain notes and tasks by id, one way, and sits wholly behind the `events` switch. Its map draws
Azure Maps tiles and geocodes an in-person event's address once, when the person saves it; the
point found is stored on the event.

## Status

```meta
```

Accepted, 2026-12-20, in plan `backlog-solution-refactor`, and built behind the `events` switch,
which still ships off and marked `DEV`. The context part was still proposed in ADR 0050, and this record takes it over as built; the
pull request that lands it is where the person accepts it. A **local** decision; every bare ADR number below
means the local one.

## Context

```meta
```

This record merges ADR 0050 (Events is its own bounded context) and 0061 (the Events map uses
online tiles and geocodes an address on save).

**A knowledge event is attended to learn something:** a conference, a meetup, a webinar or a
workshop. Its value is the decision before it and the harvest after it, which a date on a calendar
does not hold. A task holds work, the Calendar shows dates and a Brain note holds takeaways; none
held an event's dates, place, ticket and decision together.

**The event is needed most at the venue,** where the person holds only the phone, and the phone
does not see the Brain ([ADR 0092 §6](0092-the-brain-a-personal-devbook-and-its-own-context.md#6-a-brain-note-is-not-an-inbox-note)).

**The plain words are taken.** "Event" means a domain event in every context, "session" names the
Sessions context, and "agenda" sits close to Work's Agenda Time.

**Backlog is local-first.** Every core workflow runs offline and the cloud is additive
([Technical Constraints](../02-constraints.md#technical-constraints)). A record that lets data
leave the machine says what is sent, when, and what happens without the service, and a desktop
with no key configured sends nothing.

**What the providers publish,** read on 2026-11-24:

| Fact | Source | What it decides |
| --- | --- | --- |
| OSM's tile servers have "no SLA", "may block access, without notice", and forbid offline use | [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/) | Not a dependency for a shipped app |
| Nominatim allows "an absolute maximum of 1 request per second" across an app, and asks it be switchable without an update | [OSMF Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) | Not one either |
| Azure Maps Gen2 gives 5,000 free tile and 5,000 free Search transactions a month; fifteen tiles are one transaction; failed calls are not billed | [Azure Maps pricing](https://azure.microsoft.com/en-us/pricing/details/azure-maps/), [Understanding Azure Maps transactions](https://learn.microsoft.com/en-us/azure/azure-maps/understanding-azure-maps-transactions) | A personal map stays in the free tier, and a failure costs nothing |
| `eu.atlas.microsoft.com` keeps requests, input included, in the EU geography | [Azure Maps geographic scope](https://learn.microsoft.com/en-us/azure/azure-maps/geographic-scope) | The address stays in the EU |
| Get Geocoding takes a structured address and answers a point, a `confidence` and a type | [Search - Get Geocoding](https://learn.microsoft.com/en-us/rest/api/maps/search/get-geocoding) | The address parts map one to one, and a weak match can be refused |
| A shared key is the account's master key; a SAS token needs the management plane and lives at most 24 hours | [Authentication with Azure Maps](https://learn.microsoft.com/en-us/azure/azure-maps/azure-maps-authentication) | §9, and **Rejected** |
| MapTiler's free plan is for personal use and pauses the service when exceeded | [MapTiler Cloud pricing](https://www.maptiler.com/cloud/pricing/) | The runner-up |
| Leaflet is BSD 2-Clause and about 40 KB; MapLibre GL JS renders vector tiles on the GPU | [Leaflet](https://leafletjs.com/), [maplibre-gl-js](https://github.com/maplibre/maplibre-gl-js) | §8, and **Rejected** |

## Decision

```meta
```

```mermaid
flowchart LR
    Inbox["Inbox"] -->|"ItemTriaged: To Event"| Events["Events<br/>Knowledge Event, Event Series"]
    Capture["Capture"] -->|"event facts, through the Inbox"| Events
    Tasks["Work"] -->|"files and completes tasks, by id"| Events
    Events -->|"the events layer"| Calendar["Calendar"]
    Events -.->|"note links by id, one way"| Brain["Brain"]
    Sync["Sync"] -->|"Conformist: event replica"| Events
    Maps["Azure Maps"] -->|"geocodes on save, tiles"| Events
```

Each solid arrow is a contract, drawn from the source to what depends on it, as on the context
map; the dashed line is a reference by id.

### 1. Events is a bounded context, for knowledge events only

```meta
```

Events owns the [Knowledge Event](../../domain/events/domain.md#knowledge-event) and its lifecycle,
the [Event Series](../../domain/events/domain.md#event-series), the
[Harvest Task Policy](../../domain/events/domain.md#harvest-task-policy) and the Events pane. It is
a Supporting subdomain. Meetings, holidays and other appointments stay out.

Its language avoids the words other contexts hold: **Knowledge Event**, never "Event" alone (the
pane's label is "Events"); **Event Series**; **[Talk](../../domain/events/domain.md#talk)**, never
"session"; **[Talk picks](../../domain/events/domain.md#talk-picks)**, never "agenda". Talks are
terms only, not modelled.

### 2. Events owns its documents, on its own replica container

```meta
related: [".devbook/domain/sync/context.md", ".devbook/arc42/08-crosscutting-concepts.md#storage-and-sync"]
```

A knowledge event is a document of kind `knowledge-event` on the replica container
`knowledgeEvents`, set by `CosmosOptions.KnowledgeEventsContainerName`, beside kinds
`event-series` and `events-area` (§6), on the route `/api/sync/knowledge-events`. Sync stores and
carries them and reads no field, as for notifications
([ADR 0039 §3](0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md#3-notifications-get-their-own-replica-containers)).

- **Every desktop may write an event,** and the later stamp wins the whole document
  ([ADR 0087 §5](0087-multi-device-sync-the-replica-its-documents-and-its-identity.md#5-the-later-stamp-wins-the-whole-document-on-both-ends)).
  ADR 0039's single owner desktop is not adopted: an event is the person's, not one desktop's.
- **A removed event travels as its document marked removed,** so every device hides it.
- **The phone writes no event document.** To attach a Talk note it sends an
  `event-attachment-request` on the task feed, naming the event and the note, and a desktop applies
  it, as a viewer replies to a notification
  ([ADR 0039 §2](0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md#2-a-viewer-replies-by-writing-a-reply-document-and-the-owner-decides)).

### 3. Links to notes and tasks run one way, by id

```meta
```

The event holds its tasks' ids and its notes' links. Work and the Brain know no event: a task never
shows the event it serves, and a note never lists one.

- **A Brain note** is named by its path from the Brain's root. A moved note leaves a broken link,
  which the pane shows as missing.
- **A Talk note** is named by its Inbox note id until the event is harvested. Marking the event
  Harvested writes each open Talk note into the Brain's inbox with its words unchanged, relinks it
  by that path and archives the Inbox note, so a note has one home
  ([ADR 0085 §3](0085-solution-structure-modules-use-case-files-and-contracts.md#3-who-owns-a-shared-thing),
  ADR 0100). With no Brain set, the Talk note and its link stay.
- **A prep task** is filed under the Brain scope
  ([ADR 0092 §9](0092-the-brain-a-personal-devbook-and-its-own-context.md#9-brain-is-the-scope-of-everything-filed-against-no-repository)).

The phone shows a Brain note link by its title only and cannot open it.

### 4. Events are discovered through the Inbox

```meta
related: [".devbook/domain/inbox/features.md#route-to-event", ".devbook/domain/capture/features.md#event-page-monitor"]
```

An event page reaches the person as an Inbox item from a capture source, and the Inbox's
**To Event** route turns it into a Spotted knowledge event. Capture owns the pages it watches; an
Event Series keeps only its organiser's link and watches nothing.

### 5. The harvest task closes the loop

```meta
```

On the first local day after a Going event's end, Events files `Harvest <event title>` under the
Brain scope and links it by id, at most once per event however many desktops see it end, and raises
no notification. Marking the event Harvested completes the task if it is open; completing the task
in Work does not harvest the event. The
[Harvest task](../../domain/events/features.md#harvest-task) feature holds the promises.

### 6. The `events` switch withdraws the whole area

```meta
related: [".devbook/arc42/08-crosscutting-concepts.md#feature-enablement"]
```

The [Events area](../../domain/events/context.md#events-area), key `events`, off by default, gates
the Events pane and its map, the Events tool on the app's MCP server
([ADR 0093 §7](0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md#7-tool-groups-follow-feature-flags)),
the To Event route, the event page capture source, the events layer on the Calendar, and the Events
screen on the phone. Off, there is no map, no lookup and no tile request, and the harvest task is
not filed.

The flag is per device. The phone honours **the latest switch any desktop made**: a desktop whose
switch moves sends it as one `events-area` document, one per owner at a fixed id, stamped on that
desktop's clock, and the later stamp wins. The off switch is sent although the desktop then stops
sending events. A desktop's first sight of its switch after an upgrade sends nothing. The phone
shows the Events screen while it holds an event and its latest switch is not off; holding none
counts as on. A desktop reads no switch.

### 7. The code follows the module shape

```meta
related: [".devbook/arc42/05-building-block-view.md#desktop-app"]
```

The context is `Backlog.Modules.Events`, which holds its SQLite store, its sync answer, its MCP tools,
its task target and the Azure Maps adapter in folders of its own, with `.Contracts` for what it
publishes and `.UI` for its surface, in the shape
[ADR 0085 §5](0085-solution-structure-modules-use-case-files-and-contracts.md#5-a-modules-projects)
sets. It reaches another context, and another reaches it, only through `.Contracts`:

| Edge | Port | Answered by |
| --- | --- | --- |
| Events files and reads tasks | `IEventTaskTarget` | `EventsTaskTarget` in `Backlog.Modules.Events/FileSystem/`, over Work's contracts |
| Events reads and writes Brain notes | `IEventBrainNotes`, `IEventTalkNotes` | `EventsBrainNotes`, `EventsTalkNotes` in `Backlog.Modules.Brain` |
| The Calendar draws the events layer | `ICalendarEventReads`, over `ListDecidedEvents` | `EventsCalendarEvents` in `Backlog.Modules.Calendar/FileSystem/` |
| Sync replicates events | Sync's participant port | `Backlog.Modules.Events/Sync/`, per [ADR 0085 §11](0085-solution-structure-modules-use-case-files-and-contracts.md#11-sync-stays-apart-and-its-ports-carry-the-owners-decisions) |

The Calendar owns the events layer's port, as it owns every layer (ADR 0099).

### 8. The map is Azure Maps on the EU endpoint, drawn by Leaflet

```meta
related: [".devbook/domain/events/features.md#events-pane", ".devbook/design/component-libraries.md#diagram-and-graph-strategy"]
```

One Azure Maps Gen2 account serves both halves through `https://eu.atlas.microsoft.com`: Render's
Get Map Tile for 256-pixel raster road tiles, and Search's Get Geocoding with the structured
parameters. The endpoint, the tileset and both api-versions are settings, so a newer version is a
setting change.

Leaflet draws the tiles and handles panning and zooming. It is vendored under
`src/Core/Backlog.UI.Components/wwwroot/lib/leaflet/` with its `LICENSE` and a `README.md` naming
the version and the update steps, the way Mermaid is
([ADR 0091 §1](0091-chapter-diagrams-are-mermaid-drawn-on-demand.md#1-the-fence-is-the-whole-diagram)),
so it loads with the network down. Its 2.0 line waits until it is stable. Leaflet draws nothing the
person interacts with: the pins, the edge pills, the zoom and fit controls and the legend are the
component library's buttons, drawn by Blazor at the positions Leaflet projects.

### 9. What leaves the machine, and the key is the consent

```meta
related: [".devbook/domain/events/domain.md#place"]
```

| Sent to | What | When | Never |
| --- | --- | --- | --- |
| The geocoder | The street, postcode and town as typed, the country's ISO 3166-1 alpha-2 code, and the HTTP client's headers | When the person saves an address new or changed, retries, or first saves the key (§10) | The venue name, title, dates, state, notes or any other event |
| The tile service | The zoom and tile coordinates of the view, and the WebView's request headers | While the map is shown | Any event data: the pins are drawn locally |

A country the desktop cannot read as a code is left out; an address holding only such a country
sends nothing and is stored as not found. The person's IP address reaches Microsoft with every
request.

The desktop calls Azure Maps directly; the sync service plays no part, so the map works unpaired.
The person enters the account's key in Settings, and the desktop seals it through the OS-protected
envelope (ADR 0102). Entering the key is the consent: with no key the map shows a note pointing to
Settings, an address saves with no point, and nothing is sent.

- **The geocoder** sits behind `IAddressGeocoder` in the module. Only its Azure Maps adapter knows
  the provider, and it sends the key in the `subscription-key` header, never in the URL.
- **The tiles** are requested by the WebView, so the key rides in the tile URL template
  (`IEventMapTiles`), which stays inside the person's WebView and is never logged.

### 10. A lookup runs once per saved address

```meta
```

```mermaid
stateDiagram-v2
    [*] --> NoAddress
    NoAddress --> Placed: save, a match is found
    NoAddress --> NotFound: save, no usable match
    NoAddress --> NotLookedUp: save, offline, no key or the call failed
    Placed --> Placed: save with the address unchanged
    Placed --> NoAddress: address cleared or place set online
    NotFound --> Placed: address changed, or retry, a match
    NotLookedUp --> Placed: next save or retry, a match
    NotLookedUp --> NotFound: next save or retry, no usable match
```

- **Only a changed address is looked up;** a save that leaves the parts alone sends nothing. The
  map never geocodes while it draws.
- **A usable match** is the first answer of `High` or `Medium` confidence finer than a province.
  Its `Display` point is stored on the event.
- **A failure stores no point:** offline, no key, a timeout, a `429` or a `5xx` is not "not found".
- **Nothing retries in the background.** The next save of that event, or the person's retry, sends
  it again, so a long offline spell ends in no burst of calls.
- **The key's first save looks up what waits:** each address not looked up yet, once, one call at a time,
  one pass at a time. It is the person's act, so the rule above holds.
- **Resilience** sits on the adapter's `HttpClient`
  ([guideline ADR 0013](guidelines/0013-resilience.md)): 10 seconds for a lookup,
  at most one retry, on a `408`, `429` or `5xx`, and a circuit breaker.
- **Nothing personal is logged.** Telemetry carries the outcome, the status code and the duration,
  never the address or the point; the client's request logging is off, and no enricher may add one.

### 11. Caching, attribution, limits and offline

```meta
```

- **Tiles** are cached by the WebView's HTTP cache. Nothing prefetches, and there is no offline
  download.
- **A point is its own cache:** stored on the event and replicated with it (§2), so no desktop asks
  for the same address again.
- **Attribution** is one fixed line at the map's bottom right, always visible: "© Microsoft Azure
  Maps and its data providers". The tile source holds only a URL template and knows no view to ask
  Get Map Attribution about.
- **A `429`** is a failure like any other: missing tiles stay blank, a lookup stores no point.
- **Offline,** the map shows a note that it needs a connection; the list, the editor and every
  stored point work.
- **The phone** shows no map and looks nothing up.

## Why

```meta
```

- **The decision and the harvest have one home,** beside the event's dates.
- **The phone has the event at the venue:** it reads the replica and attaches Talk notes without
  seeing the Brain.
- **Work and the Brain keep their models,** because the links run one way.
- **A stored point keeps the map local-first:** the address leaves once per change, and drawing
  needs only tiles.
- **Azure Maps is a provider Backlog already pays and administers,** with an EU endpoint, a free
  tier one person stays inside, and one key for tiles and lookups.
- **Blazor-drawn marks keep every interactive mark a real button.**

## Rejected

```meta
```

| Option | Why not |
| --- | --- |
| Events as part of the Brain | The phone does not see the Brain, the Brain holds nothing until a folder is chosen, and a state change would become a file edit synced by OneDrive |
| Events as part of the Calendar | A view owns nothing, so it has nowhere to keep why the person goes; Events shows on it as a layer |
| A task type | An event is not work: its dates, place, ticket and lifecycle would sit beside every task's status |
| A roadmap item | An event's dates are its organiser's; it carries no effort and no pace places it (ADR 0096) |
| One switch document per desktop, shown while any is on | A desktop retired with the flag on would keep the screen on the phone for good |
| OSM's own tile servers, or Nominatim on OSM's servers | No SLA, blocking without notice, one request a second per app, and a remote off switch Backlog lacks |
| MapTiler | A vendor and bill outside Azure, paused for the month once exceeded; the runner-up if Azure Maps' terms on keeping geocodes rule it out |
| OpenFreeMap | No SLA and no geocoder, so a second provider anyway |
| MapLibre GL JS | Needs WebGL and weighs far more; raster tiles and Blazor pins need none of it |
| A SAS token minted by the sync service | The map would need a paired, redeployed service, and minting needs `Contributor` on the account; revisit if the shared key proves too broad |
| Proxying tiles and lookups through the sync service | Every tile would cross a scale-to-zero service doing more than coordination |
| A bundled gazetteer and an offline outline map | It places a venue only by town, with no streets |
| Geocoding while the map draws | Every draw would send every address, and the map would break offline |

## Consequences

```meta
```

- **More to build and run:** a module, a document kind and a replica container.
- **An offline edit can be lost:** two desktops editing one event apart keep only the later write.
- **A Brain note link breaks when the note moves,** a harvested Talk note's too once `tend-brain`
  files it; the person relinks it.
- **Two close switches on desktops whose clocks disagree** may be ordered wrongly, as two edits of
  one event may.
- **An address and the view leave the machine,** to Microsoft in the EU geography.
- **The shared key is the account's master key,** sealed on the desktop; a dedicated account limits
  what it reaches.
- **No map offline:** the pins have nothing to stand on until the connection returns.
- **Update the desktops together.** A desktop on an older build drops the address, lookup and point
  fields when it rewrites an event, and under §2 its write then wipes them everywhere.
- **Open: keeping geocodes.** A Microsoft Q&A answer reads the product terms as allowing geocodes
  kept in Azure while the account is active, and outside Azure only for the response's validity or
  six months ([Microsoft Q&A, 2024-09-23](https://learn.microsoft.com/en-us/answers/questions/2076846/can-i-store-geocode-data-forever-in-my-database)).
  The local store is outside Azure. The current Product Terms are not verified; the decision owner
  is the person.
- **Open: who provisions the account.** It is not in `infra/`. Recommendation: by hand in `JS-AI`,
  West Europe ([Cloud Deployment](../07-deployment-view.md#cloud-deployment-azure)), then in
  `infra/`.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-23 | §7 names the module's projects and folders as built: `.Contracts` and `.UI`, its adapters inside the module. | Plan `backlog-solution-refactor`, entry `reimport-renumbered-guidelines`: the module's `.Abstractions` was renamed and its `.Adapters` folded in. |
| 2026-12-20 | One record for Events and its map, merging ADRs 0050 and 0061. The context is taken over as built; its code is the module shape of ADR 0085 with an `.Adapters` project, which now holds the Azure Maps adapter, once its own `Backlog.Infrastructure.AzureMaps`. | Plan `backlog-solution-refactor`. |
| 2026-12-15 | The map no longer leans on the Foundry key and the records of the model calls (was ADR 0061). | Foundry was removed (ADR 0095 §1). |
| 2026-11-26 | A Talk note is linked from the Inbox only until the harvest, which files it into the Brain's inbox and archives the Inbox note (was ADR 0050). | ADR 0085 §3 gives a Talk note one home. |
| 2026-11-25 | The map built, and the record amended to it: the country as its alpha-2 code or not at all, one fixed attribution line, the key's save looks up waiting addresses; accepted (was ADR 0061). | The person amended the record to the built code at Spec Check. |
| 2026-11-24 | The Events map: Azure Maps tiles and a geocode on save (was ADR 0061). | The person chose a street map with online tiles over an offline outline. |
| 2026-11-18 | The MCP tool `add_knowledge_event` joins the gated surfaces; a removed event travels marked removed; the phone honours the latest `events-area` switch any desktop sent; the status lists what is built (was ADR 0050). | ADR 0093 §7; a removal had no way to reach other devices; the phone showed events a desktop had withdrawn. |
| 2026-11-17 | The events layer's port moves to the Calendar, `ICalendarEvents`, over the unchanged read contract (was ADR 0050). | The Calendar's Events layer was built (ADR 0099). |
| 2026-11-11 | The container `knowledgeEvents`, its route and kinds named, and the phone's attachment request on the task feed (was ADR 0050). | The record left the names to the code. |
| 2026-11-10 | Events, its own bounded context (was ADR 0050). | No context held an event's dates and decision together, and the phone needs it where the Brain is out of reach. |
