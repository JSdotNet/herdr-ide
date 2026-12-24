# Capture

```meta
type: features
```

> Features and sub-features this bounded context supports, described in
> business/ubiquitous language rather than implementation terms.

## Mobile capture

```meta
type: feature
related: [".devbook/arc42/05-building-block-view.md#mobile-app"]
```

Frictionless capture from a phone while away from the desktop, offline first.

A capture needs only a title and where it came from. Everything else is optional:

- a Markdown body;
- tags;
- the one person it is about or from;
- files: pictures, PDFs, text and Office documents that travel beside the capture.

The phone names every capture before the first send, so
[a resent capture is delivered once](requirements.md#requirement-a-resent-capture-is-delivered-once).
One-tap entry uses the body, tags and person, offline-first sync uses the name,
and [Notes](#talk-note) use the files.

### One-tap entry

```meta
type: sub-feature
related: [.devbook/domain/capture/requirements.md#one-tap-entry, .devbook/domain/capture/scenarios.md#capture-on-the-phone-and-find-it-on-the-desktop]
```

Set a thought down in a few taps and carry on. The capture sheet opens from the
launcher's **Capture** shortcut, from Focus or from the editor, and asks where the
thought goes: the Inbox, a [note](../inbox/features.md#notes-on-the-phone), or
[today's tasks](../work/features.task.md#my-day).
[A save leaves the sheet open](requirements.md#requirement-a-save-leaves-the-sheet-open-for-the-next-thought)
for the next thought.

### Speech-to-text capture

```meta
type: sub-feature
related: [.devbook/domain/capture/requirements.md#speech-to-text-capture, .devbook/arc42/adr/0095-model-calls-and-audio.md, .devbook/arc42/05-building-block-view.md#mobile-app]
```

Speak instead of typing: the capture sheet, the Notes editor and a notification's
answer boxes take dictation. The phone's own recognizer hears it, and Backlog
sends the audio nowhere; what was heard is added to the field, so nothing goes out
unread.

### Offline-first sync

```meta
type: sub-feature
related: [.devbook/domain/capture/requirements.md#offline-first-sync, .devbook/domain/capture/scenarios.md#capture-on-the-phone-and-find-it-on-the-desktop]
```

```mermaid
stateDiagram-v2
    [*] --> Waiting: capture made, kept on the phone
    Waiting --> Waiting: send fails, retried on its own
    Waiting --> TapToRetry: retries used up
    TapToRetry --> Waiting: tap, app reopened, or network back
    Waiting --> Sent: the service takes it
    Sent --> [*]: the desktop takes it in
```

Capture with no signal and lose nothing. Each capture is kept on the phone, shows
in the Inbox at once, and leaves
[in the order it was made](requirements.md#requirement-captures-leave-in-the-order-they-were-made)
when the network allows. A failed send retries on its own, then waits for a tap.
The Inbox holds this phone's captures until the desktop decides them:
[triage stays on the desktop](../inbox/features.md#triage-stays-on-the-desktop).

### Talk note

```meta
type: sub-feature
related: [".devbook/arc42/06-runtime-view.md#talk-note-upload", ".devbook/arc42/06-runtime-view.md#mobile-note-sync", ".devbook/domain/inbox/features.md#notes-on-the-phone", ".devbook/domain/inbox/domain.md#note", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/domain/events/features.md#attach-a-talk-note"]
```

Keep what a conference talk gave you: what was said, the slide photo, the handout.
A talk note is a [note](../inbox/domain.md#note) written on the phone with
dictation, photos and files, and it saves on its own.
[Pictures leave small and without their location](requirements.md#requirement-a-picture-leaves-the-phone-small-and-without-its-location).
A knowledge event's page [attaches the note](../events/features.md#attach-a-talk-note)
to that event.

### Meeting recording

```meta
type: sub-feature
related: [".devbook/domain/capture/features.md#talk-note", ".devbook/domain/inbox/domain.md#meeting", ".devbook/domain/inbox/requirements.md#recordings-on-a-note", ".devbook/arc42/06-runtime-view.md#meeting-recording", ".devbook/arc42/adr/0095-model-calls-and-audio.md", ".devbook/tech/mobile.md#android-mediarecorder"]
```

Record a meeting on an Android phone with the screen off, and find the audio on
the desktop. A [Meeting](../inbox/domain.md#meeting) records from **Record** in
its editor while typing and photos go on. The recording stays attached to the
note untranscribed, and its Transcribe button is disabled with the reason "No
transcription service is set up":
see [Recordings on a note](../inbox/requirements.md#recordings-on-a-note).

### Share-sheet and shortcuts

```meta
type: sub-feature
```

Another app hands its content to Capture through the phone's share sheet or a
shortcut, without opening the capture sheet first.

The launcher icon's **Capture** shortcut hands over no content: it only opens the
capture sheet, as [One-tap entry](#one-tap-entry) describes.

## Automation capture

```meta
type: feature
```

Unattended monitors that watch external sources and create captures on a
configurable schedule, with retry/backoff and failure logging.

### Run capture now

```meta
type: sub-feature
related: [.devbook/domain/capture/requirements.md#run-capture-now, .devbook/domain/capture/domain.md#source-adapter, .devbook/domain/inbox/features.md#incoming-queue]
```

Run the monitors from the Inbox when you want, instead of waiting for a schedule.
The Sources panel beside the button switches each source on and names what it
watches. A run reports per source
[what it delivered, or why it could not look](requirements.md#run-capture-now).
Each row shows its last run, above a short log of earlier ones.

### YouTube monitor

```meta
type: sub-feature
```

Polls a subscribed channel's video feed for new videos. The channel is given as
a feed URL, a channel id, or a handle, user or custom page that resolves to one.

New videos go straight into the Inbox. There is no folder filing and no
auto-tag yet.

### Website monitor

```meta
type: sub-feature
```

Watches a URL for a feed it can find and delivers new entries into the Inbox. It
looks for a feed the page announces, a feed link on the same host, or a
well-known path. A site with no feed is not watched yet, and there is no folder
filing or auto-tag yet.

### Event page monitor

```meta
type: sub-feature
feature-flag: .devbook/domain/events/context.md#events-area
related: [.devbook/domain/capture/requirements.md#event-page-monitor, .devbook/domain/capture/domain.md#event-facts, .devbook/domain/capture/context.md#capture-sources, .devbook/domain/events/features.md#to-event-route, .devbook/domain/inbox/features.md#route-to-event]
```

```mermaid
flowchart TD
    Page[A watched event page] --> S1{Upcoming schema.org event on the page?}
    S1 -- yes --> Dates[Item with dates and place]
    S1 -- no --> S2{Upcoming schema.org event one registration link away?}
    S2 -- yes --> Dates
    S2 -- no --> S3{Upcoming date pattern in the page text?}
    S3 -- yes --> Dates
    S3 -- no --> Any{Did any step read a date?}
    Any -- yes --> Passed[No item: the run says the edition passed]
    Any -- no --> Link[Item with the page link only]
```

Follow the events you care about without checking their sites. The monitor
watches the pages where organisers announce them and brings each new edition into
the Inbox, to route [To Event](../inbox/features.md#route-to-event). It reads
pages [by fixed rules](requirements.md#requirement-the-monitor-asks-no-ai-model),
[skips a passed edition](requirements.md#requirement-a-past-edition-is-skipped),
and [delivers each edition once](requirements.md#requirement-an-edition-is-delivered-once).

### News email ingestion

```meta
type: sub-feature
```

Polls an email inbox over IMAP (the Internet Message Access Protocol) for
newsletters and summaries, and tags each capture with its sender.

### Scheduled scans

```meta
type: sub-feature
```

The monitors run on a schedule the reader sets, so nobody has to press Run
capture now.

### Composable monitors

```meta
type: sub-feature
related: [.devbook/domain/capture/domain.md#source-adapter, .devbook/domain/insights/features.md#personal-productivity-dashboard]
```

Compose a monitor from a trigger, a condition and the capture it makes, instead of
choosing only from the shipped ones. It would run on the same schedule, retries
and failure log, and its source credentials would stay on the machine. This is a
possibility prompted by [xyOps](https://github.com/pixlcore/xyops), not a
commitment. Signals about the product's own health are
[Insights'](../insights/features.md#personal-productivity-dashboard).

## Web clipper capture

```meta
type: feature
```

A browser extension or bookmarklet clips web content:

- the URL;
- the title;
- the selected text;
- the page metadata.

It converts the clip to markdown and keeps the source link.

## IDE capture

```meta
type: feature
```

An adapter lets an IDE-class host capture selected code or text, or a session
note. The capture carries context metadata: the file path, line number and
branch, or the session and worktree. It covers editor extensions (VS Code, Visual
Studio) and agentic session tools (GitHub Copilot App).

### Copilot App session capture

```meta
type: sub-feature
related: [.devbook/domain/capture/domain.md#source-adapter]
```

Let a GitHub Copilot App session capture a backlog idea, follow-up, or knowledge
note from its agent conversation. The capture carries the session
id, the local worktree path, and the current branch. It runs
against the local worktree only, so no source credential leaves the machine. The desktop's source monitors work
under the same local-first rule.

## Manual import

```meta
type: feature
```

The reader drags and drops files or pastes content directly. The product converts
it to markdown (MarkItDown or equivalent) and extracts tags, links, and source
metadata automatically.

### Import manifest

```meta
type: sub-feature
related: [.devbook/arc42/adr/0100-inbox-capture-and-clarify.md, .devbook/domain/capture/domain.md#capture-source, .devbook/domain/inbox/domain.md#inbox-list, .devbook/domain/capture/requirements.md#import-manifest, .devbook/domain/capture/context.md]
```

```mermaid
flowchart LR
    E[Another tool's export] --> S[import-inbox skill]
    S --> M[Manifest]
    M --> R[Import file… row]
    R --> I[unprocessed Inbox Items, source import]
```

Bring another tool's open items into the Inbox, starting with Microsoft To Do. A
skill outside the product turns the export into a manifest; drop it on the
**Import file…** row of the Sources panel.
[A second import adds only what is new](requirements.md#requirement-an-import-adds-only-the-items-not-already-there),
and [an unreadable item is skipped and named](requirements.md#requirement-an-unreadable-item-is-skipped-and-named),
because manifests get edited by hand.

## Normalized delivery

```meta
type: feature
related: [.devbook/domain/inbox/features.md#incoming-queue]
```

Every capture source produces a standard Inbox Item (title, body, source, tags,
capture time) and delivers it to the Inbox's
[incoming queue](../inbox/features.md#incoming-queue), preserving the original
source link and capture timestamp.

## In-app feedback capture

```meta
type: feature
related: [.devbook/domain/repositories/features.md#github-access-resolution]
```

Report a problem from inside the app, at the moment it happens.
The report carries a title, optional detail, and the area of the screen the
problem concerns. The product attaches a picture of the current screen. The report is filed
as an issue against the product's own repository. A failed screen capture
is stated in the report.
