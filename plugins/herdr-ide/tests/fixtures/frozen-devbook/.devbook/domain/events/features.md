# Features

```meta
type: features
```

> What Events lets the person do, in the context's own language. What each feature
> guarantees is in [`requirements.md`](requirements.md). The Events pane, prep tasks,
> the To Event route, the Calendar's events layer, the harvest task and Events on the
> phone are built. Every feature
> sits behind the [Events area](context.md#events-area) flag.

## Events pane

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#events-pane, .devbook/domain/events/domain.md#knowledge-event, .devbook/domain/events/requirements.md#requirement-an-open-pane-shows-a-change-made-elsewhere, .devbook/arc42/08-crosscutting-concepts.md#change-notices]
```

The desktop's place to keep track of knowledge events: add one, decide on it, and
link what it produced. The pane's left column holds the [Events map](#events-map)
above a list of the events by date, and picking an event opens it in the editor.

The list keeps [Upcoming, then Past, by date](requirements.md#requirement-the-pane-lists-events-by-date-upcoming-then-past),
whatever an event's state. Each row's mark shows the state's tone, and an upcoming
event on the map also shows its [Map number](domain.md#map-number).

[An event added or changed elsewhere shows in an open pane](requirements.md#requirement-an-open-pane-shows-a-change-made-elsewhere),
popped out or not: over MCP, through the To Event route, or in another window.

### Adding an event

```meta
type: sub-feature
```

The person [adds an event by its title alone](requirements.md#requirement-an-event-needs-only-a-title), and
fills in the rest when they know it. Dates typed here carry the date source Typed. Beside
the dates the pane shows where they came from, Typed or Event page, because a listing
and the event's own page can disagree.

### Events map

```meta
type: sub-feature
related: [.devbook/domain/events/domain.md#map-point, .devbook/domain/events/domain.md#address, .devbook/domain/events/domain.md#address-lookup, .devbook/domain/events/requirements.md#requirement-upcoming-events-on-the-map-are-numbered-in-date-order, .devbook/domain/events/requirements.md#requirement-a-numbered-event-out-of-view-shows-on-the-maps-edge, .devbook/domain/events/requirements.md#requirement-the-venue-field-says-where-the-event-is-on-the-map, .devbook/domain/events/requirements.md#requirement-an-address-is-geocoded-once-when-it-is-saved, .devbook/domain/events/requirements.md#requirement-the-map-says-when-it-is-offline, .devbook/domain/events/requirements.md#requirement-the-maps-place-in-the-pane-lasts-for-the-session, .devbook/arc42/adr/0101-events-its-own-context-and-its-map.md]
```

```mermaid
flowchart LR
    Save["The person saves a new or changed address"] --> Look["Geocode it once"]
    Look -->|found| Point["Store the map point on the event"]
    Look -->|not found| None["Store no point: Address not found"]
    Look -->|offline, no key or failed| Later["Store no point: Not looked up yet"]
    Later -->|next save or Look up now| Look
    None -->|Look up now| Look
    Point --> Draw["The map draws a pin from the stored point"]
```

A map of where the events are, above the list, so the person sees what comes next
and where. An upcoming event's [Map number](domain.md#map-number) shows on
[its pin and its row](requirements.md#requirement-upcoming-events-on-the-map-are-numbered-in-date-order),
and [picking either selects both](requirements.md#requirement-picking-a-pin-or-a-row-selects-the-event-in-both).
[A row says why its event has no pin](requirements.md#requirement-an-event-off-the-map-says-why),
and the editor offers to look its address up again.

### Add an event over MCP

```meta
type: sub-feature
depends-on: [.devbook/domain/events/features.md#adding-an-event]
related: [.devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md, .devbook/domain/events/requirements.md#requirement-an-assistant-adds-an-event-in-one-write, .devbook/domain/events/requirements.md#requirement-the-mcp-tool-is-withdrawn-while-the-area-is-off, .devbook/domain/inbox/features.md#work-the-queue-over-mcp, .devbook/domain/events/context.md#over-mcp]
tests: [unit:dotnet:Backlog.Modules.Events.UnitTests.Mcp.EventToolsTests, integration:dotnet:Backlog.Modules.Events.UnitTests.EventsPaneAddTests, integration:dotnet:Backlog.HostComposition.UnitTests.McpServerCompositionTests.An_event_added_over_mcp_reaches_an_events_pane_open_in_another_scope]
```

Let an assistant add an event it hears of, such as a conference named in a mail,
without the person opening the pane. It adds what [Adding an event](#adding-an-event)
adds, [in one write](requirements.md#requirement-an-assistant-adds-an-event-in-one-write),
while the [Events area](context.md#events-area) is on.

### Deciding on an event

```meta
type: sub-feature
related: [.devbook/domain/events/domain.md#knowledge-event-state, .devbook/domain/events/requirements.md#requirement-an-event-moves-forward-and-may-skip-states, .devbook/domain/events/requirements.md#requirement-skipping-asks-why, .devbook/domain/events/requirements.md#requirement-emptying-a-costs-currency-keeps-the-cost, .devbook/domain/events/domain.invariants.md#invariant-a-cost-is-not-negative-and-names-its-currency]
```

The person [moves an event forward](requirements.md#requirement-an-event-moves-forward-and-may-skip-states)
as they decide: Considering, Going, Attended, Harvested, skipping states at will.
[A Spotted, Considering or Going event can be Skipped](requirements.md#requirement-skipping-asks-why),
with a reason. Along the way they record what they want to learn, key dates, ticket,
cost and place, which puts it on the [map](#events-map).

### Removing an event

```meta
type: sub-feature
related: [.devbook/domain/events/requirements.md#requirement-an-event-added-by-mistake-can-be-removed, .devbook/domain/events/domain.invariants.md#invariant-only-an-event-with-no-harvest-task-is-removed]
```

The person [removes an event added by mistake](requirements.md#requirement-an-event-added-by-mistake-can-be-removed),
such as a second copy of an item routed To Event twice, once they confirm; its tasks,
notes and series stay. An event with a harvest task stays, because its harvest is
worth keeping, and a Going one that was called off is Skipped instead.

### Event series

```meta
type: sub-feature
related: [.devbook/domain/events/domain.md#event-series]
```

The person names the series an event belongs to, or starts a new one with its
name, organiser and link. An event opened in the pane lists the series' other
editions.

### Linking notes

```meta
type: sub-feature
related: [.devbook/domain/events/domain.md#note-link, .devbook/domain/brain/domain.md#knowledge-note, .devbook/domain/events/requirements.md#requirement-a-linked-note-opens-where-it-lives, .devbook/domain/events/requirements.md#requirement-the-note-picker-narrows-to-what-is-typed, .devbook/domain/events/requirements.md#requirement-a-moved-brain-note-shows-as-missing, .devbook/domain/events/domain.invariants.md#invariant-a-note-or-task-is-linked-once, .devbook/domain/events/domain.invariants.md#invariant-a-verdict-waits-for-the-event]
```

The person links the Brain notes holding the takeaways and the Talk notes taken on
the phone, so the event leads to what it produced. [Each link opens its note](requirements.md#requirement-a-linked-note-opens-where-it-lives),
a wrong one can be removed, and [a moved Brain note shows as missing](requirements.md#requirement-a-moved-brain-note-shows-as-missing).
Once the event is Attended, the person writes the [verdict](domain.md#verdict).

## To Event route

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#to-event-route, .devbook/domain/inbox/features.md#route-to-event, .devbook/domain/capture/features.md#event-page-monitor, .devbook/domain/events/requirements.md#requirement-a-found-date-that-breaks-a-rule-does-not-stop-the-route, .devbook/domain/events/context.md#interfaces]
tests: [unit:dotnet:Backlog.Modules.Events.UnitTests.SpotKnowledgeEventTests, unit:dotnet:Backlog.Modules.Events.UnitTests.EventsModuleRegistrationTests.The_published_contract_resolves_over_the_hosts_repositories]
```

Discovery runs through the Inbox. A capture source in Capture reads the event
pages it watches and brings each new edition into the Inbox as an item. In triage
the person routes it **To Event**, and Events makes it a Spotted knowledge event.

The event takes the item's title and link, and [the dates and place the capture found](requirements.md#requirement-found-dates-travel-with-the-item).
[A found date that breaks a rule does not stop the route](requirements.md#requirement-a-found-date-that-breaks-a-rule-does-not-stop-the-route).

The route is the Inbox's [Route to Event](../inbox/features.md#route-to-event),
which also picks the event's Series. The watched pages are Capture's
[event page monitor](../capture/features.md#event-page-monitor). Undoing the route
leaves the event it made, and the person [removes it](#removing-an-event) in the pane.

## Prep tasks

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#prep-tasks, .devbook/domain/events/domain.md#event-task-link, .devbook/domain/brain/features.md#brain-scope]
```

From an event the person files the work going takes: book the hotel, ask about the
training budget, pick the talks. A prep task is filed with no repository, so it
lands under the [Brain scope](../brain/features.md#brain-scope), and the event links
it by id. The person can also link a task that already exists.

[The event lists its tasks](requirements.md#requirement-the-event-lists-its-tasks-with-their-status), and
[the task shows nothing of the event](requirements.md#requirement-a-task-does-not-show-its-event).

## Harvest task

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#harvest-task, .devbook/domain/events/domain.md#harvest-task-policy, .devbook/domain/events/context.md#desktop-clock, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md, .devbook/domain/brain/domain.md#knowledge-note]
```

The day after a Going event ends, a task named Harvest and the event's title appears
under the Brain scope, linked to the event. It reminds the person to write up the takeaways.
Marking the event Harvested completes the task. No notification is raised: the
task is the reminder.

Marking the event Harvested also
[files its Talk notes into the Brain](requirements.md#requirement-harvested-files-the-talk-notes-into-the-brain)
When the Brain is tended later and a note is filed away, its link shows as
missing, as any moved Brain note does.

The [Harvest Task Policy](domain.md#harvest-task-policy) does the work. An event the
person marked Attended before its end day passed gets no harvest task in the first
version.

## Events on the Calendar

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#events-on-the-calendar, .devbook/domain/calendar/features.md#calendar-view, .devbook/domain/calendar/domain.md#calendar-layer, .devbook/arc42/adr/0099-the-calendar-reads-layers-on-its-own-grid.md]
```

The Calendar shows the decided events beside the tasks and plans, under a
**Show events** choice beside **Show plans**. Each event spans its days: filled
while Going or later, outlined while Considering. Its key dates mark their own day.
Spotted and Skipped events stay off it, so nothing reaches the Calendar unasked.

The events are the Calendar's Events [layer](../calendar/domain.md#calendar-layer),
read from Events' read contract through a port the Calendar owns.
The layer changes no event: an event is not dragged to another day there.

## Events on the phone

```meta
type: feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/events/requirements.md#events-on-the-phone, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md]
```

An **Events** tab appears once the phone holds an event, and leaves again when a
desktop turns the [Events area](context.md#events-area) off. A person still on the
Events list, or following a link to an event, then reads that Events are off. It lists the upcoming
events, soonest first, then the undated ones. Skipped and removed events, and those
whose last day has passed, stay off the list.

At the venue the person opens the event: its state, series, dates,
place, link, key dates, what they wanted to learn, and its notes. A Talk note the phone holds opens from the event. A Brain note
link reads as its title only, because the Brain stays off the phone.

### Attach a Talk note

```meta
type: sub-feature
related: [.devbook/domain/capture/features.md#talk-note, .devbook/domain/events/domain.md#attachment-request, .devbook/domain/events/requirements.md#requirement-a-talk-note-is-attached-through-a-desktop, .devbook/domain/events/requirements.md#requirement-the-events-page-says-where-a-request-stands, .devbook/domain/events/requirements.md#requirement-a-talk-note-names-the-events-it-is-attached-to]
```

From an event's page on the phone, the person attaches one of the phone's
[Talk notes](../capture/features.md#talk-note) or meetings to it, so what they noted
at a talk joins its event. The phone sends an [Attachment Request](domain.md#attachment-request),
and [the event lists the note once a desktop applies it](requirements.md#requirement-a-talk-note-is-attached-through-a-desktop).
Until then [the page says where the request stands](requirements.md#requirement-the-events-page-says-where-a-request-stands).
