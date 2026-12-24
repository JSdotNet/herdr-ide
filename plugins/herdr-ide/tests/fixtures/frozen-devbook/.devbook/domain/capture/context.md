# Capture

```meta
index: root
type: context
c4: [backlog.desktop.capture]
related: [.devbook/arc42/05-building-block-view.md#desktop-app]
code: [src/Modules/Capture]
```

Capture owns **how items enter the system**. Once an item reaches the
[Inbox](../inbox/domain.md#inbox-item) as an Inbox Item, Capture's responsibility ends. The
sources are:

- mobile devices;
- automated monitors;
- email subscriptions;
- web clippers;
- IDE-class hosts: IDE extensions, and agentic session tools such as the GitHub
  Copilot App;
- manual import.

Outside it: triage, routing, and everything that happens to an item after it
arrives, which the [Inbox](../inbox/domain.md#inbox-item) answers. In-app feedback
is the one capture that does not reach the Inbox: it is filed as an issue on the
product's own repository.

```mermaid
flowchart LR
    S[Source] -->|raw content| C[Capture: acquires and normalizes]
    C -->|delivers| I[Inbox Item]
```

**On the phone.** The capture sheet is the route `/capture`, a bottom sheet over the screen it was
opened from; `capture?from=…` names that screen, Today when it names none. A save
from Focus returns to Focus; Cancel, a tap behind or Escape go back. Android's
launcher shortcut opens it over the Inbox with Inbox chosen, and the intent is
followed once, so a reopen from Recents does not bring it back. Today takes text
only; Inbox and Note also take dictation and photos.

The sync service takes body, tags and person beside title and source, each
optional and bounded. The person travels as the person, not as a tag, and becomes
the desktop item's source person; tags are stored bare and once each.

The phone's own recognizer hears dictation, and Backlog sends its audio nowhere (local ADR 0095 §3).

The outbox retries a failed send with exponential backoff and parks it after five
attempts as `Waiting — tap to retry`; a parked capture holds the ones behind it.
A capture reads `Sent` once the service takes it and stays listed until a pull
brings it back. The Inbox tab streams today's captures, folds earlier waiting ones
into one tray row, and lists all on the Captures chip; a row shows time, kind,
first body line and status, and a tap opens the edit sheet. The list refreshes on
pull, the refresh button and return to the app; an unreachable service keeps the
last list with a line saying why.

A note is an item of kind `note` that stays on the phone, editable on both sides,
with no speaker, tags or send button; a talk note an older build left in the
outbox goes as a capture. Cloud sync takes pictures, PDFs, text, Office files and
AAC audio up to a per-file limit; any other file stays off the note with the
reason under it. Files upload before the note that names them, once each. An
untitled note takes its body's first line, else "Photo · <date>", else the first
file's name.

A meeting starts recording from **Record** on the Meeting type or the address
`/notes/new?kind=meeting`; a note keeps its type, so only a meeting records. The
first press asks for the microphone, and for notifications on Android 13 and
later. A recording bar and an ongoing notification carry the timer, **Pause** and
**Stop**; there is no consent prompt beyond that notification and Android's
microphone dot. **Stop** attaches "Recording · <duration>", which stays on the
note untranscribed. The desktop shows its Transcribe button disabled with the
reason "No transcription service is set up" (local ADR 0095 §6).

**Event page reading.** The source kind is `event_page`. A registration link points at an Eventbrite host
or its text says *register*, *registreer* or *tickets*. The text step reads English
and Dutch month names, ranges such as `26 - 28 OCT 2026`, and a dated day first or
month first (`November 27, 2026`); page text includes image `alt` and `title`,
where Techorama shows its dates. A time and UTC offset ride in the
[Event Facts](domain.md#event-facts) only when the source gave them.

An edition's external id is its listing id, else page URL, year and place. Of two
upcoming schema.org events sharing that id, the first to start keeps it and a
later one with its own `url` adds that URL. When the first passes, the next is
already known under its URL, so nothing arrives twice.

Known limits:

- A date that moves after delivery goes unnoticed.
- A layout change can hide the dates, leaving a link-only item.
- After a passed edition the text step may take a non-edition date such as a talk deadline.
- Two editions in one year and place with no listing id or `url` share an id.
- An edition first seen after its year-and-place twin has passed takes the plain id and is not delivered.
- An edition added before one already delivered takes the plain id too, and may arrive again.

**Import manifest.** The manifest (local ADR 0100) is Markdown. Front matter names `schema` and
`tool`; then one `#`-titled item per capture, notes as body, after a `meta` fence
with `external_id` and `captured_at`, and optionally `url`, `kind`, `tags`,
`person` and `list`. The `import-inbox` skill in `backlog-tools` writes it, leaving
out completed items and mapping lists to Inbox Lists and chosen labels to tags.

`url` and `captured_at` are kept as written; `kind` is kept or read off the item.
An item is filed in the Inbox List `list` names when that list exists, else
unfiled; an import creates no list. An item's identity is the tool plus
`external_id`, or the hash of title and `captured_at` the skill also writes;
nothing records past imports. The run's line reads like
`Import (microsoft-todo): 12 new items · 30 already known.`, naming each skipped
item and missing list. Front matter that cannot be read rejects the whole file,
since without `tool` no item has an identity.

## Capture sources

```meta
type: setting
key: capture-sources.json
scope: user
default: every source off, with no targets
related: [.devbook/domain/capture/features.md#run-capture-now, .devbook/domain/capture/requirements.md#run-capture-now, .devbook/domain/capture/features.md#youtube-monitor, .devbook/domain/capture/features.md#website-monitor, .devbook/domain/capture/features.md#event-page-monitor, .devbook/domain/capture/features.md#news-email-ingestion, .devbook/domain/capture/domain.md#capture-source, .devbook/domain/inbox/features.md#add-by-hand]
tests: [unit:dotnet:Backlog.Modules.Capture.UnitTests.FileSystem.CaptureSourcesSettingsStoreTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.CaptureSourcesPanelTests, unit:dotnet:Backlog.Modules.Capture.UnitTests.RunCaptureHandlerTests]
```

This setting says which sources Capture watches and what each one is pointed at.
It holds the [capture sources](domain.md#capture-source) that can be
monitored: YouTube, website, event page, and email, one entry each, in that order.
An entry has:

- the source's kind, written as its slug (`youtube`, `website`, `event_page`, `email`);
- whether it is on;
- its list of targets.

A target is a channel or
feed URL or handle, a page URL, or a sender address. The event page entry is
listed and run only while the [Events area](../events/context.md#events-area) is
on. Switched off, the entry stays in the file as it was. Targets are identifiers
only, never a credential, because the file is plain text meant for hand-editing.
Nothing is watched until the reader switches a source on.

The reader edits it in the Sources panel on the [Inbox](../inbox/features.md#add-by-hand),
where the switch and the targets commit the moment they change. The panel shows
the file's path. [Run capture now](features.md#run-capture-now) reads it when a
run starts and polls only the sources that are on.

The setting is the reader's own, kept in `capture-sources.json`
under `%LOCALAPPDATA%\Backlog` and never synced between devices. It has its
own file rather than a section of `settings.json`, which only points at the
workspace. Two other files sit beside it:

- the **capture run log**, `capture-runs.json`, keeps what the last runs found,
  per source, for the reader;
- the **target ledger**, `capture-targets.json`, remembers per target that it has
  had its first look and which entries were passed over, so a run can keep
  [its limits](requirements.md#run-capture-now).

The file is read tolerantly, so a hand-edit never stops the app from opening.
Targets are trimmed, blank ones are dropped, and duplicates are folded.
An unreadable or unmonitorable kind is dropped, and a
source missing from the file comes back switched off. A corrupt file
falls back to nothing watched. A save that cannot be written keeps the
change for the session and says so.

What a run answers per source is in [Run capture now](requirements.md#run-capture-now).
A site with no feed says so rather than finding nothing. With no source on,
the run points at the panel. A [composed monitor](features.md#composable-monitors),
if it comes, is built in-product or run behind the
[Source Adapter](domain.md#source-adapter) layer.

## Over MCP

This context has no tool group on the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2). `capture_to_inbox` is the [Inbox](../inbox/context.md#over-mcp)'s: an agent's capture lands as an Inbox Item.

## Interfaces

- **The run:** `RunCapture` in `Backlog.Modules.Capture.Contracts`, its `Command` (every enabled
  source, or `RunCapture.Command.Import(path)` for one manifest) and its `Response`, sent to the
  `RunCaptureHandler` the module registers; no façade stands in front of it. The Inbox's Capture
  button and the Sources panel's import inject that handler. A run writes the Inbox as the system,
  one change set per run; an import is the person's, unless the gesture opened one already.
- **The source ports:** `ICaptureSourceAdapter`, one per source kind, and `ICaptureDelivery`,
  where a capture goes, declared in the module and answered in its folders.
- **The settings and the run log:** `ICaptureSourceSettings` and `ICaptureRunLog` in
  `Capture.Contracts`, which the Sources panel reads and edits.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Capture.Contracts` | `RunCapture`, the source settings and run log records and ports, and the source kinds |
| `Backlog.Modules.Capture` | The run's handler, its ports, the capture ids, and its adapters |
| `Backlog.Modules.Capture.UI` | The Sources panel behind the Inbox's Capture button, and the phone's quick capture sheet and row |

Capture takes the shape Work's Tasks pilot set
([local ADR 0085 §6–§8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)),
as one area in the module's own namespace, with one use case: `RunCapture`, published, so its
`RunCaptureHandler` sits at the module's root. It holds no aggregate, so it raises no domain
event; the Inbox's own item event announces what a run filed.

```text
Backlog.Modules.Capture/
├── RunCaptureHandler.cs    the one use case's handler
├── Ports/                  ICaptureSourceAdapter and ICaptureDelivery
├── Services/               the capture ids and the fallback source availability
├── Feeds/ YouTube/ Website/ EventPages/ Import/
│                           the source adapters over Backlog.Infrastructure.Web
├── Events/                 the source availability over the Events area's flag
├── Inbox/                  ICaptureDelivery over the Inbox's published intake
├── FileSystem/             the source settings, the run log and the target ledger
└── Extensions/             AddCaptureModule() and AddCaptureAdapters()
Backlog.Modules.Capture.Contracts/
├── RunCapture.cs           the published use case and its Response
├── DataTransferObjects/    the source settings and run results
└── Services/               ICaptureSourceSettings and ICaptureRunLog
```
