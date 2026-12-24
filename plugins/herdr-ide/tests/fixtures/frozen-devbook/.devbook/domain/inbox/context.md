# Inbox

```meta
index: root
type: context
c4: [backlog.desktop.inbox]
related: [.devbook/arc42/05-building-block-view.md#desktop-app]
code: [src/Modules/Inbox]
```

The Inbox is the processing queue for all captured input. It decides what
happens to an item after it arrives.

Inside the boundary:

- the Inbox Items that [Capture](../capture/domain.md#capture) delivers;
- their triage, classification and routing;
- the reader's own lists and groups.

Outside it: the capture sources, which [Capture](../capture/domain.md#capture)
owns, and what an item becomes once it is routed. A
[Task](../work/domain.task.md#task) belongs to Tasks, and a
[Knowledge Note](../brain/domain.md#knowledge-note) in the person's
[Brain](../brain/domain.md#brain) to Devbook. How a synced capture reaches the
Inbox's intake is decided in
`.devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md`.

```mermaid
flowchart LR
    C["Capture"] -->|delivers an Inbox Item| Q["Incoming queue"]
    Q --> T{"Triage"}
    T -->|routes| K["Task"]
    T -->|routes To Brain| N["Knowledge Note"]
    T -->|defers| D["Deferred"]
    T -->|archives| A["Archived"]
```

The Inbox is always on. The Inbox option in the Home shell's header is the way to the [incoming queue](features.md#incoming-queue) on the desktop, and the settings screen always carries the Inbox page where the [routing rules](#inbox-routing-rules) are written. The `inbox-pane` flag switched all of it while triage was built and is retired. A `features.json` that still names it loads, and the next save leaves the key out ([Feature Enablement](../../arc42/08-crosscutting-concepts.md#feature-enablement)).

The Inbox component of the desktop app triages arriving items: it classifies, routes,
promotes or discards each one. What triage means is the
[Inbox context](context.md)'s. Capturing an item is Capture's, and
where a routed item lands is answered by the target behind each routing port.

## Inbox routing rules

```meta
type: setting
key: inbox-routing-rules.json
scope: user
default: no rules
related: [.devbook/domain/inbox/features.md#classification-and-enrichment]
tests: [unit:dotnet:Backlog.Modules.Inbox.UnitTests.FileSystem.InboxRoutingRulesStoreTests, unit:dotnet:Backlog.Desktop.UI.UnitTests.SettingsInboxRoutingRulesTests, unit:dotnet:Backlog.Modules.Inbox.UnitTests.InboxRoutingRuleTests]
```

This setting says which repository the reader wants an item to go to, as a list of rules. Each
rule is one line, `pattern => owner/repo`. The pattern's first character says
what it is read against:

- `#design` matches one of the item's tags.
- `@alice` matches the person who shared the item.
- Anything else matches the capture channel or the source link: `youtube`,
  `*github.com/JSdotNet/*`.

`*` stands for any run of characters, and the match ignores case.

A rule only proposes. Every rule an open item matches puts that repository on
the item's suggestion row, and nothing is assigned until the reader takes the
chip. A rule that matches too much costs a rejected chip, not a wrong entry.

The rules are written in the one card of the Inbox page of Settings, Inbox
routing rules. The page's headline counts the rules in force:
`2 routing rules sort what lands in the Inbox.`, or
`No routing rules yet; everything lands in the Inbox unsorted.` A refused set
does not move it.

The whole set is refused when one line does not read, and the message names that
line. So the rules in use are always the last set that read. They are the
reader's own, kept in `inbox-routing-rules.json` next to the app's other
per-user settings, and never synced.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel), `Backlog.Infrastructure.Mcp` (local ADRs 0093 §1, 0085 §2).

- `ListInboxItems`, `ReadInboxItem`, `ArchiveInboxItem` and `CaptureToInbox`, one use-case file each with its nested `Tool`: `list_inbox_items`, `read_inbox_item`, `archive_inbox_item` and `capture_to_inbox`, always listed.
  - `list_inbox_items` lists newest first, `unprocessed` unless `status` names another or `all`, filtered by `channel`, `kind` and a UTC `from`–`to` day range. A row carries a body length, a preview, an attachment count and a deferred item's `deferredUntil`.
  - `read_inbox_item` answers the body, source URL, tags, review day and each attachment's name, type, size and local path, empty until downloaded.
  - `capture_to_inbox` files under source `manual` through Add by hand, takes an `http` or `https` source link only, and answers the new id first. `capture_note` stays the Brain's tool.
  - No tool deletes. Archive and capture send the pane's own `ArchiveItem` and `CaptureItem` commands; the item they change raises `InboxItemChanged`, and the module announces it on `IInboxChangeNotice` after the commit, so an open Inbox, popped out or not, reloads without moving the selection.

## Interfaces

- **The Inbox pane:** `InboxPane` in `Backlog.Modules.Inbox.UI`, which the shell offers. Its
  state takes `InboxDesktopHandlers`, one handler per use case it sends, and re-reads on
  `IInboxChangeNotice` for a write it did not send itself.
- **The use cases:** each published one's `Command` or `Query` in `Backlog.Modules.Inbox.Contracts`,
  sent to the handler the module registers for it; no façade stands in front of them. Brain's
  Talk notes, the Capture lookup and the settings page inject the handler they need.
- **The intake:** `IInboxIntake`, through which Capture and Sync hand over arriving items.
  It decides by id and status and parses no token. Every case answers
  (`Received`, `Updated`, `AlreadyKnown`, `Withdrawn`, `Ignored`) and none throws,
  because an error would make the sync client replay the page for ever; a file
  entry no fetch could honour is left off the item for the same reason.
- **The outbox:** a route, archive or delete of a replica-backed item leaves an
  acknowledgement on the item, durable until a push succeeds; the sync client
  sends them as tombstones of the capture documents (`ListPendingAsync`,
  `MarkSentAsync`). A deleted item's acknowledgement is kept beside the item
  store, so a replay before it is sent is `AlreadyKnown`. The desktop's own
  tombstone returns as its sync echo and writes nothing.
- **The routing ports:** `IInboxBacklogTarget`, `IInboxBrainTarget`, `IInboxEventTarget`
  and the other interfaces in `Backlog.Modules.Inbox.Contracts`, which adapters
  outside the module implement. Done now writes `completed:`, Waiting for writes `waiting:`
  and `followup:`, and a batch writes its kept dependencies as `after:` tokens.
  To Brain files a note chosen under `projects/` beside that project's note
  (`projects/launch/` for `projects/launch/brief.md`).
- **The journal append:** on every pull of a journal item, and for the last week
  on every start, the desktop appends the lines the Brain's day file lacks, each
  ending `#phone`. A line is told by its minute and its place among that
  minute's phone lines, not by its words. A journal photo is attached under the
  line's `HH-mm`, and the desktop links it at the end of that line.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Inbox.Contracts` | The use cases other code sends, the change notice, the intake and the routing, advice and attachment ports, and the spec |
| `Backlog.Modules.Inbox` | The item, list and group models, their use cases and services, and their adapters |
| `Backlog.Modules.Inbox.UI` | The pane, its detail and routing panels, and its settings |

The Inbox takes the shape Work's Tasks pilot set
([local ADR 0085 §6–§8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)),
as one area in the module's own namespace. A use case is one file at the module's root: a
published one's `XHandler` beside its `Command` or `Query` and `Response` in `Inbox.Contracts`,
a module-only one (`ReceiveCapture`, `ReceiveNote`, `ListPendingNotes`, `MarkNotesPushed`,
`TranscribeRecordings`) a `public static class` holding its own `Handler`. A query reads
through `IInboxReads`; the classifier's `Suggest` and `SuggestMany`, `Related` and
`ProposeBatch` reason over the aggregate and keep its repository, each a written exception.
The item raises `InboxItemChanged`; `AnnounceInboxChange` raises the published
`IInboxChangeNotice` after the command commits. Lists and groups raise nothing: their
commands change no item a listener reads apart from the item writes they make.

```text
Backlog.Modules.Inbox/
├── CaptureItemHandler.cs …  one file per use case: a published one's handler, or a
│   ReceiveNote.cs …         module-only use case with its Handler and, for an agent, its Tool
├── IInboxReads.cs           the read port, beside the repository ports
├── Domain/                  the item, list and group, their rules and InboxItemChanged
├── Services/                what the use cases share: InboxReads, InboxChangeNotice, the mapper
├── Storage/                 SqliteInboxRepository, the item and organizer tables
├── Mcp/                     InboxMcpTools and the tools' wire records
├── Sync/                    the answers to the sync ports
├── FileSystem/              the attachment files, the routing rules and the targets over other contexts
└── Extensions/              AddInboxModule() and AddInboxAdapters()
Backlog.Modules.Inbox.Contracts/
├── ArchiveItem.cs …         the published use cases, their Responses, and IEditNoteSpec
├── DataTransferObjects/     the shared read records: InboxItemDto, InboxSnapshotDto, InboxRoutedDto …
└── Services/                IInboxChangeNotice and the ports adapters answer
```

The module holds three aggregates, an item, a list and a group:

![Code — Inbox](c4:backlog-desktop-inbox-code)
