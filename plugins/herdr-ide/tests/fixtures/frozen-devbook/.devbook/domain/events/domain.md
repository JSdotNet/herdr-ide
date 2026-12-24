# Domain

```meta
type: domain
```

## Knowledge Event

```meta
type: aggregate
related: [.devbook/domain/events/domain.invariants.md#knowledge-event, .devbook/arc42/adr/0101-events-its-own-context-and-its-map.md]
aliases: [KnowledgeEvent, Events]
```

```mermaid
stateDiagram-v2
  [*] --> Spotted : added in the pane, or routed To Event
  Spotted --> Considering
  Considering --> Going
  Going --> Attended
  Attended --> Harvested : completes the harvest task
  Spotted --> Skipped : with a reason
  Considering --> Skipped : with a reason
  Going --> Skipped : with a reason
  Harvested --> [*]
  Skipped --> [*]
  note right of Going : a forward move may skip states
```

One edition of something the person attends to learn: a conference, a meetup, a
webinar, a workshop. It is never called an *event* alone, because that word means
a domain event, and Tasks has a [Usage Event](../work/domain.task.md#usage-event). The
app labels the area *Events*.

The knowledge event is the consistency boundary for its decision and its harvest.
It holds:

- a title, the only field a new event needs;
- the [Event Series](#event-series) it belongs to, by id;
- a start and an end, each an [Event Date](#event-date), and their
  [Date Source](#date-source);
- a [Place](#place), with its [Address](#address),
  [Address Lookup](#address-lookup) and [Map Point](#map-point) when it is in
  person, and a link to the edition's page;
- its [state](#knowledge-event-state), and a [Skip Reason](#skip-reason) once
  Skipped;
- what the person wants to learn, in free text;
- its [Key Dates](#key-date);
- a [Ticket State](#ticket-state) and a [Cost](#cost);
- its [Note Links](#note-link) and [Event Task Links](#event-task-link);
- a [Verdict](#verdict).

[Every field but the title is optional](requirements.md#requirement-an-event-needs-only-a-title). A dotNET Friday afternoon is entered in
seconds, while a three-day conference fills most of them. An event with a start and
no end lasts its start day.

Any of the person's desktops may change an event, and the latest write wins. The
phone writes none: it sends an [Attachment Request](#attachment-request). The rules
it holds are `### Invariant:` chapters in
[`domain.invariants.md`](domain.invariants.md#knowledge-event).

The person may remove an event added by mistake, unless it holds a
[harvest task](domain.invariants.md#invariant-only-an-event-with-no-harvest-task-is-removed).
The removed event stays as a tombstone, marked removed, so the removal reaches the
other devices like any other write, and every device leaves it out.

### Event Date

```meta
type: value-object
aliases: [EventDate]
```

A calendar date, plus a time of day and its UTC offset when they are known. A
conference listed as "26 - 28 OCT" has dates only. A meetup listed from 16:30 in
Nieuwegein has a time and the offset `+01:00`. Equality is by value.

### Place

```meta
type: value-object
related: [.devbook/domain/events/domain.invariants.md#invariant-a-place-is-a-venue-or-online]
```

Where the event happens: online, or in person. An in-person place has a venue
name in free text, such as "Kinepolis Antwerpen", an [Address](#address), or
both. A place with an address also holds its [Address Lookup](#address-lookup),
and the [Map Point](#map-point) when the lookup placed it. An online place has no
venue name, and [no address, lookup or point](domain.invariants.md#invariant-an-online-place-has-no-address-and-no-point).
Equality is by value.

The point is found by geocoding: the app sends the address to an online
geocoder [once, when the person saves it new or changed](requirements.md#requirement-an-address-is-geocoded-once-when-it-is-saved),
and keeps the answer on the event as its Address Lookup. The venue name is never geocoded. Why the address leaves the machine, and to
whom, is [the online map decision](../../arc42/adr/0101-events-its-own-context-and-its-map.md).

### Address

```meta
type: value-object
related: [.devbook/domain/events/domain.invariants.md#invariant-an-address-has-a-part]
```

Where an in-person event is held, in four parts: street, postcode, town and
country. Each part is optional free text, kept trimmed. "Kinepolis, Groenendaallaan
394, 2030 Antwerpen, Belgium" is a venue name with a full address; a meetup known
only to be "in Utrecht" has a town alone. Equality is by value, part by part.

### Address Lookup

```meta
type: enum
aliases: [AddressLookup]
related: [.devbook/domain/events/domain.invariants.md#invariant-a-point-exists-exactly-when-the-address-is-placed, .devbook/domain/events/domain.invariants.md#invariant-a-changed-address-is-not-looked-up-yet]
```

What geocoding answered for a place's [Address](#address):

- **Placed**: the geocoder found the address; the place holds its
  [Map Point](#map-point).
- **Address not found**: the geocoder looked it up and found no usable match.
  Only a changed address or the person's retry looks it up again.
- **Not looked up yet**: no answer came back, because the app was offline, had
  no map key, or the call failed. The next save of the event, or the person's
  retry, looks it up. When the person first saves the map key, that act looks up
  each address not looked up yet, once.

[A new or changed address starts Not looked up yet](domain.invariants.md#invariant-a-changed-address-is-not-looked-up-yet), until the save that carries
it gets the geocoder's answer.

### Map Point

```meta
type: value-object
aliases: [MapPoint]
related: [.devbook/domain/events/domain.invariants.md#invariant-a-map-point-lies-on-the-globe]
```

The spot on the map where an in-person event is held: a latitude and a
longitude in degrees. Only an [Address Lookup](#address-lookup) that Placed the
address sets it; the person never places it by hand. Equality is by value.

### Key Date

```meta
type: value-object
aliases: [KeyDate]
```

A date that matters before the event, with its label: early bird ends,
registration closes, call for speakers closes. A Key Date is a date only, with no
time. Equality is by value.

### Cost

```meta
type: value-object
```

What going costs, as one amount with its currency code, kept trimmed and upper-cased, such as
`EUR`. No list of currencies is checked. Nothing totals or reports it.
Equality is by value.

### Ticket State

```meta
type: enum
aliases: [TicketState]
```

- **Not bought**: the event needs a ticket the person does not have yet.
- **Bought**: the person holds a ticket or a registration.
- **Not needed**: the event is free and open, or needs no registration.

### Date Source

```meta
type: enum
aliases: [DateSource]
```

Where the event's dates came from:

- **Typed**: the person entered them.
- **Event page**: the capture read them from the edition's page.

The steps the capture source takes to read a page belong to that source in
Capture.

### Knowledge Event State

```meta
type: enum
aliases: [KnowledgeEventState]
```

- **Spotted**: found, from a watched page, a colleague or a link. Dates may be
  unknown.
- **Considering**: the person weighs what they would learn and what it costs.
- **Going**: decided. Ticket, travel and prep tasks follow.
- **Attended**: the person was there.
- **Harvested**: the takeaways are written up. Final.
- **Skipped**: decided against, or called off, with a reason. Final.

The diagram on [Knowledge Event](#knowledge-event) draws the moves. The rules they
keep are in [`domain.invariants.md`](domain.invariants.md#knowledge-event). A Going
event that is called off, or whose ticket the person gives up, is Skipped.
[An Attended one cannot be](domain.invariants.md#invariant-an-event-is-skipped-only-before-it-is-attended).

### Skip Reason

```meta
type: value-object
aliases: [SkipReason]
```

Why the person decided against an event, in their own words. It is plain text and
[never empty](domain.invariants.md#invariant-a-skipped-event-has-a-reason). Equality is by value.

### Verdict

```meta
type: value-object
```

Whether the event was worth it, in the person's own words. The person writes it
[once the event is Attended or Harvested](domain.invariants.md#invariant-a-verdict-waits-for-the-event). Equality is by value.

### Note Link

```meta
type: value-object
aliases: [NoteLink, NoteLinkKind]
related: [.devbook/domain/brain/domain.md#knowledge-note, .devbook/domain/inbox/domain.md#note, .devbook/domain/capture/features.md#talk-note]
```

A note the event points at, of one of two kinds:

- **Brain**: a [Knowledge Note](../brain/domain.md#knowledge-note), named by
  its path from the Brain's root, as `ItemTriaged.note_path` names it.
- **Talk**: an Inbox [note](../inbox/domain.md#note), named by its id, until the
  event is harvested. The [Harvest Task Policy](#harvest-task-policy) then writes
  it into the Brain and puts a Brain link in its place (local ADR 0085 §3).

The link also keeps the note's title as it read when linked, or none when it had none. The phone shows a
Brain note by that title only, because it cannot see the Brain. A Brain note moved
or renamed leaves a broken link, which the pane shows as missing. A missing link
can be pointed at the note's new path, in its place among the links. If the event
already links that note, the old link just goes.

A link can also be removed. A task link is not removed in the first version. Two links are equal
when they name the same note. A Brain path is compared whatever its case, and is stored without `./`
or empty segments, so `./Areas//Talk.md` and `areas/talk.md` name one note.

### Event Task Link

```meta
type: value-object
aliases: [EventTaskLink]
related: [.devbook/domain/work/domain.task.md#task]
```

A task the event points at, named by its id, with its [Task Purpose](#task-purpose).
[The task never names the event back](requirements.md#requirement-a-task-does-not-show-its-event). Two links are equal when they name the same
task.

### Task Purpose

```meta
type: enum
aliases: [TaskPurpose]
```

- **Prep**: a task the pane filed from the event, such as booking a hotel.
- **Harvest**: the task the [Harvest Task Policy](#harvest-task-policy) filed.
- **Linked**: an existing task the person linked.

## Event Series

```meta
type: aggregate
related: [.devbook/domain/events/domain.invariants.md#event-series]
aliases: [EventSeries, Series]
```

The organiser's recurring run of knowledge events: Techorama each year, dotNET
Friday each quarter. It holds a name, the organiser, and a link to the series'
page. Each edition is a [Knowledge Event](#knowledge-event) that names the series
by id.

A series watches nothing. The pages Capture monitors for new editions are Capture's
targets, and the series keeps only its link.

## Attachment Request

```meta
type: aggregate
related: [.devbook/domain/events/domain.invariants.md#attachment-request, .devbook/domain/events/features.md#attach-a-talk-note]
aliases: [AttachmentRequest, event-attachment-request]
```

What the phone sends to attach a Talk note to a knowledge event. It names the event
and the Inbox note, and carries the note's title as the phone showed it. It carries
no file: unlike an Inbox [Attachment](../inbox/domain.md#attachment), it is a
request, not content.

The phone writes it once through its device outbox, so a request made offline is
kept. It rides the person's task feed as a kind of its own. A desktop applies it by
adding a [Note Link](#note-link) to the event, which keeps that title, then retires
it with a tombstone. [A request for a note the event already links changes nothing](domain.invariants.md#invariant-a-note-or-task-is-linked-once),
so a second desktop applying it does no harm.

A desktop that does not hold the event yet keeps the request and tries again after
its next pull. A request for an event the person removed is retired unapplied, since
the note has no event to join. A desktop without Events, or with the `events` flag off, leaves the
request untouched until the flag is on.

## Harvest Task Policy

```meta
type: domain-service
related: [.devbook/domain/events/domain.invariants.md#harvest-task-policy, .devbook/domain/events/features.md#harvest-task, .devbook/domain/events/requirements.md#harvest-task, .devbook/arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md, .devbook/domain/brain/domain.md#knowledge-note]
```

```mermaid
flowchart TD
    Day["A new local day on a desktop"] --> Due{"Going, not removed, and its end day has passed?"}
    Due -->|no| Nothing["Nothing"]
    Due -->|yes, no harvest task yet| Held{"A task under the event's harvest id held here?"}
    Held -->|no| File["File 'Harvest &lt;title&gt;' under that id, under the Brain, link it"]
    Held -->|"yes, live or deleted"| Link["File nothing, link that id"]
    Mark["The person marks it Harvested"] --> Open{"A harvest task linked and still open?"}
    Open -->|yes| Complete["Complete the task"]
    Open -->|no| Talks
    Complete --> Talks{"A Talk note still open in the Inbox, with no files, and a Brain set?"}
    Talks -->|no| Stay["The Talk note and its link stay"]
    Talks -->|yes| Write["Write it into the Brain's inbox, words unchanged"]
    Write --> Relink["Link the event to that Brain path, in the Talk note's place"]
    Relink --> Archive["Archive the Inbox note"]
```

The policy closes the loop after an event, because the harvest is the step a
person forgets. [Only a Going event past its end day is due](domain.invariants.md#invariant-only-a-going-event-past-its-end-day-is-due).
It files one task `Harvest <event title>` with no repository, so it lands under the
[Brain scope](../brain/features.md#brain-scope). It links that task to the event as
its Harvest [Event Task Link](#event-task-link). Marking the event Harvested
[completes that task](requirements.md#requirement-harvested-completes-the-harvest-task), and
[raises no notification](requirements.md#requirement-the-harvest-raises-no-notification).

Marking the event Harvested also gives each Talk note one home, the Brain (local
ADR 0085 §3, ADR 0100), as
[the requirement](requirements.md#requirement-harvested-files-the-talk-notes-into-the-brain) says. A note is
open in the Inbox while Unprocessed or Deferred. It is written through the Brain's
note writer, as To Brain writes one, and its [Note Link](#note-link) becomes a Brain
link in the same place among the links.
[The Inbox note is archived only once that link is saved](domain.invariants.md#invariant-a-talk-note-leaves-the-inbox-only-once-its-brain-link-is-saved),
so a fault part-way leaves the words in the Brain or the Inbox, never in neither. A
Talk note already routed or archived, one the Inbox no longer holds, or one with a
photo or a recording attached keeps its link, because a Brain note would carry its
words and lose its files. A note that
`tend-brain` later files away from the Brain's inbox shows as missing, as any moved
Brain note does, and the person links it again.

Once per event holds across desktops because the task's id is derived from the
event's id, as [Occurrence Spawning](../work/domain.md#occurrence-spawning) derives a
successor's; the rule is the
[derived id invariant](domain.invariants.md#invariant-an-events-harvest-task-is-filed-under-the-id-derived-from-it).
Two desktops that both see the end day pass before they sync file the same task.
The task replica's latest write folds the two copies into one, and whichever copy
of the event wins links it. A deleted task is not filed again, because deleting it
is how the person drops the harvest. The id is a one-way hash, so nothing in Tasks
names the event.

Two windows are accepted. A desktop that files after the person deleted the task on
another, before the deletion reached it, brings the task back. A harvest task filed
before its id was derived carries a random id, and a duplicate made then stays.

It spans the event, a task in Tasks and the notes, which is why it is a service and
not a rule of the event. Tasks knows no event, so
[completing the task there leaves the event as it was](requirements.md#requirement-finishing-the-task-leaves-the-event).

Invocation semantics: scheduled by the [Desktop clock](context.md#desktop-clock)
for filing, and event-triggered policy on the Harvested transition for completing.

Its promises are in [`requirements.md`](requirements.md#harvest-task). The rules it
keeps itself are in
[`domain.invariants.md`](domain.invariants.md#harvest-task-policy).

## Ubiquitous Language

```meta
type: ubiquitous-language
```

### Talk

```meta
type: term
related: [.devbook/domain/capture/features.md#talk-note, .devbook/domain/events/domain.md#knowledge-event]
```

One talk given at a knowledge event. It is never a *session*, because Sessions is a
bounded context of its own. Talks are not modelled yet: the person keeps what a
talk said in a [Talk note](../capture/features.md#talk-note) linked to the event.

### Map number

```meta
type: term
related: [.devbook/domain/events/features.md#events-map, .devbook/domain/events/domain.md#map-point]
```

The number an upcoming event with a [Map Point](#map-point) carries in the Events
pane, the same on its row and its pin. The numbers run 1, 2, 3 in date order, so
they say which event comes first. The pane derives them each time it draws;
nothing stores them, and an event's number changes as others are added or pass.

### Not on the map

```meta
type: term
related: [.devbook/domain/events/features.md#events-map, .devbook/domain/events/domain.md#place]
```

An event the map cannot show, because it has no [Map Point](#map-point). It is
online, has no address yet, or its [Address Lookup](#address-lookup) reads
Address not found or Not looked up yet.
[The pane says which of the four](requirements.md#requirement-an-event-off-the-map-says-why).

### Talk picks

```meta
type: term
related: [.devbook/domain/work/domain.task.md#agenda-time, .devbook/domain/events/domain.md#knowledge-event]
```

The talks the person means to hear at a knowledge event with parallel tracks. It is
never an *agenda*, because Tasks has [Agenda Time](../work/domain.task.md#agenda-time).
Talk picks are not modelled yet.
