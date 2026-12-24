# Notifications

```meta
index: root
type: context
c4: [backlog.desktop.notifications]
related: [.devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md, .devbook/arc42/05-building-block-view.md#cloud-service, .devbook/arc42/06-runtime-view.md#notification-reply, .devbook/arc42/adr/0094-agent-sessions-requests-dispatch-questions-loops-and-limits.md, .devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md, .devbook/design/interaction-guidelines.md#focus-and-selection, .devbook/arc42/05-building-block-view.md#desktop-app, .devbook/arc42/08-crosscutting-concepts.md#storage-and-sync, .devbook/tech/cloud.md#azure-web-pubsub, .devbook/tech/cloud.md#azure-notification-hubs]
code: [src/Modules/Notifications]
```

Notifications lets a desktop instance tell the person something, or ask them
something, and hear the answer from whichever paired device they are holding.
Every other context publishes through it, so none builds its own channel.

Inside the boundary:

- the [Notification](domain.md#notification): its kind, severity, content and
  lifecycle;
- which [Owner instance](domain.md#owner-instance) writes it, and how a
  [Viewer instance](domain.md#viewer-instance) proposes a [Reply](domain.md#reply);
- which reply becomes the [Answer](domain.md#answer), and handing that answer back
  to the [Source](domain.md#source) that asked;
- closing a notification when the publisher closes it or its
  [Subject](domain.md#subject) ends.

Outside it:

- what a question is about. The context that owns the subject decides when it
  ends and tells Notifications, which never reads that context's data.
- what the answer does. The source's own handler acts on it.
- carrying the documents between devices. [Sync](../sync/context.md) stores and
  hands back the notification and reply documents and reads none of their fields.
  For the Android push, it reads the preview the owner writes on the
  envelope: kind, severity, title, summary, and whether the
  notification is private.
- the device identity. The owner instance is the shared kernel's
  [Device](../work/domain.md#device).

```mermaid
flowchart LR
    Source -->|publishes through| Owner["Owner instance"]
    Owner -->|writes| Notification
    Notification -->|Sync carries| Viewer["Viewer instance"]
    Viewer -->|proposes| Reply
    Reply -->|owner accepts one| Answer
    Answer -->|handed back to| Handler["The Source's handler"]
    End["Publisher closes, or Subject ends"] -->|closes| Notification
```

Android is the only phone platform. The local decision behind the storage and
the realtime nudge is `.devbook/arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md`.

The port other contexts publish through, the owner's store and what is built are
[Notifications](context.md); the sync
service's nudge and push adapters are the
[Cloud Service](../../arc42/05-building-block-view.md#cloud-service) building block's.
The owner desktop's sync exchange reads its notifications through
`INotificationReplication` and hands each reply to `AcceptNotificationReply`. Every
context that owns a [Subject](domain.md#subject) closes its notifications when
the subject ends and answers the startup probe.

The subject's names and reason live as plain strings in the owning context's
own abstractions, and the context closes its notifications from wherever it
notices the end; the adapter each context closes through is [Sync and Notifications adapters](../../arc42/05-building-block-view.md#sync-and-notifications-adapters).

Three contexts publish through the same adapters; two register an
answer handler for their source:

| Context | Publishes | About | Answer handler |
| --- | --- | --- | --- |
| Sessions | "*run* · Approve or revise", when a run's Personal Validation stage first reports a handoff | the run | The Personal Validation answer handler ([Sync and Notifications adapters](../../arc42/05-building-block-view.md#sync-and-notifications-adapters)) |
| Sync | "Pair *device name*?": Allow or Refuse, `answerOn: owner`, when a device redeems this desktop's code | the pairing | `PairingAnswers` revokes the device on Refuse once Windows Hello confirms, then ends the pairing |
| Devbook | An info alert "Remark left on *chapter*", when a remark left on another device syncs in | the remark | none |

- **Sessions.** The question carries the gate's handoff as its body and offers
  Approve, Approve + follow-up (with text) or Revise (with text).
  The Personal Validation answer handler records the decision on the run file. Approve and
  Approve + follow-up count as an approval, Revise as a rejection in the person's
  words, and a Reject an earlier build's question offered as a rejection with none. For Approve + follow-up it asks Tasks
  to file the follow-up entry first.
- **Devbook.** The alert carries a `backlog://devbook/<alias>/<chapter>` deep link.

Sessions asks on the first report of the gate that carries a handoff: its review
links, or the handoff text. A gate that only moved into progress has nothing to
show. Sessions asks nothing while every pull request the run linked reads merged or
closed. A later report asks once one reads open again, or cannot be read.

After a rejection set the approval back to
pending, Sessions asks again on the next report that carries a handoff, once
its earlier question is settled. A handoff longer than the 32 KB body is cut
to fit and ends with a line saying so. Approve + follow-up is offered only when the
run file names its entry, by id or by plan and item.

Sessions closes an unanswered question when the gate moves on at the desktop, with
the reason "Validation decided at the desktop". Where the project manager or the
stand-in decided the gate, the reason names that one instead. A decision the desktop recorded
after the question went out wins over a late answer. A late Approve + follow-up
that loses this way files no entry.

```mermaid
stateDiagram-v2
  [*] --> Waiting : desktop shows a pairing code
  Waiting --> Asked : a device redeems it, and is paired
  Waiting --> Finished : the code expires unredeemed
  Asked --> Finished : Allow keeps the device
  Asked --> Finished : Refuse confirmed by Windows Hello revokes the device
  Asked --> Finished : Refuse not confirmed keeps the device, and an alert asks again
  Finished --> [*]
```

The service does not tell the issuing desktop of a redemption. Sync therefore reads the owner's device list every five seconds
while the code waits, and for thirty seconds past its expiry. A redeemed pairing stops expiring and lasts
until the question is answered, across a restart too. The device is paired from
the moment it redeemed the code, so its question stays open. Only the device whose code paired another may revoke it.

A remark typed on this desktop raises no alert, nor does one made more than a day
before it arrives, so a first pull raises none.

The Notifications component holds the notifications raised on any device, and lets a
person read, answer and dismiss them. Notifications are an owned document kind per
local ADR 0039, and what one means is the
[Notifications context](context.md)'s. Carrying a
notification between devices is Sync's. The mobile app runs the same module.

**Notifications**

Every context that needs to tell the person something, or ask them a question,
publishes through the same published use cases, `PublishNotification`, `CloseNotification`,
`CloseNotificationsForSubject` and `GetNotificationAnswer`, in
`Backlog.Modules.Notifications.Contracts`. No context builds its own channel
between devices. Local ADR 0039 records the decision, and the
[Notifications context](context.md) owns the model.

These parts are built:

- **The owner's side:** the use cases, the handler and probe contracts, the `notifications`
  table in `backlog.db`, the answer replay and the startup probe pass, and each subject
  context's close and probe.
- **The transport:** the two replica containers, the sync routes and the owner desktop's
  exchange, and the desktops' Web PubSub nudge.
- **The first publishers:** a run's Personal Validation, the device that redeemed a
  pairing code, and a remark left on another device.
- **The screens:** the desktop's notification centre and the phone's pager and answer
  screens.
- **The Android phone push:** deployed on 2026-11-04. No push reaches a phone until the
  hub has its FCM credential.

- **Publishing:** A source on a desktop sends `PublishNotification` to publish an alert or a
  question, and that desktop becomes the notification's owner instance.
- **Answering:** A source that asks questions registers an `INotificationAnswerHandler`
  for its source name. The owner hands the handler the accepted answer, at least once.
- **Ending:** The context that owns a notification's subject calls `CloseForSubjectAsync`
  from wherever it notices the end, a change synced in from another device included.
  The context applies that change itself. Its `INotificationSubjectProbe` answers
  at startup and after a sync, to catch an end the owner missed. Sessions also asks its
  own probe every five minutes about the runs that open Personal Validation questions are about.
- **Clearing:** On the person's request, an agent calls `clear_notifications` on the owner
  desktop. It is a `work:admin` tool, so Windows Hello confirms every call (local ADR 0093 §11
  and §6). It acknowledges the alerts older than a cutoff, 7 days by default, through the
  centre, and, only when asked, closes the old questions through `CloseAsync`, never one a
  live session or a run's gate waits on. Each write is the owner's own, so the exchange
  pushes it like any other settle.
- **Storage:** The owner keeps SQLite as its local store, and notifications replicate
  through the `notifications` container, which expires them 30 days after they close.
  Replies wait in `notificationReplies` until the owner deletes them.
- **Exchange:** The owner desktop pushes what it published or settled. It lists the
  replies addressed to it every two minutes while a question or an alert is open. It accepts
  the first valid reply and rejects the rest as already answered, closed or invalid. It
  takes a later acknowledgement of an alert already acknowledged without changing it.
  It puts each rejection on the notification it pushes next. A quiet desktop sends nothing.
- **Realtime:** A nudge only says "pull now". Desktops get it through Azure Web PubSub, one group per owner, on a
  socket the sync service's negotiate route hands out. The Android phone gets it through
  Azure Notification Hubs to FCM, as a data-only push with the tray text. It goes only when a
  notification is published or changes state. While a desktop's socket is down, its
  two-minute reply poll is the fallback.

- **One writer per document.** Only the owner instance writes a notification
  ([invariant](domain.invariants.md#invariant-only-the-owner-instance-changes-a-notification)).
  A viewer writes a reply document once, and the owner accepts or rejects it, by
  [Answering from another device](requirements.md#answering-from-another-device).
- **Push payloads hold no body.** A push carries the id, kind, severity, state,
  title, summary and origin, from the push preview the owner writes on the
  envelope, and never the body. An OS notification shows the title and the
  summary, with the origin's "System · Place" as its attribution line. A source
  can mark a notification private, and the summary then reads "Backlog has a
  question for you"; the origin still travels, since it holds no content.
- **Every notification says where it came from.** Its optional
  [origin](domain.md#origin) names the system, the place
  in it, who asked and how. It is shown everywhere a notification appears and is
  never used to route: the source does that.
- **Logs never hold content.** The service and the apps never log a body or the
  text of an open answer. One trace follows each notification from publish to
  answer, with the reply hop as a linked span. The metrics are time to first
  view, time to answer, rejected replies and push failures. The sync service
  counts pushes as `backlog.sync.push_sent` and contained failures as
  `backlog.sync.push_failed`, tagged with the call that failed. No log line holds
  an FCM token.
- **Who may answer.** The sync API accepts a reply only from a device under the
  same owner, and the owner checks again, by the
  [reply invariants](domain.invariants.md#invariant-a-reply-comes-from-the-same-owner);
  a reply from a device not paired now is `reply.unpaired_device`.
- **The flag is per device.** Off on a phone means no push and no Notifications tab. Off on a
  desktop means its sources fall back to toasts, and an MCP `ask` answers that
  notifications are not available.
- **The sync service still scales to zero.** No connection to the sync service
  stays open. Web PubSub holds the desktop connections instead.

## Owner screens

On the owner desktop the person reads and answers on two screens:

- **The notification centre**, a takeover the shell's **Notifications** option
  opens, wearing the count of open questions. What it lists, and when, is
  [Answering on the owner desktop](requirements.md#answering-on-the-owner-desktop).
  A settled row puts its answer, or a closed one's reason, on its own line under
  the row's lead line. The one picked is drawn whole beside the list, its
  Markdown body and its Mermaid diagrams rendered.

  A single-choice question shows buttons, a multiple-choice one checkboxes, an open one
  a plain-text box, and an alert Acknowledge. A choice that takes text asks for its text in a plain-text box
  before it sends.

  A settled card offers no control that answers. An answered card whose answer
  names set answers lists every set answer read-only. The chosen ones carry a tick
  and "Chosen", not colour alone, and the rest stay quiet. The answer's text and
  note sit in an answer block, which holds the whole answer instead when there is
  no list to mark. A closed card puts its reason, verbatim, in the same block.
  Under it an outcome line says how and when, such as "Answered from phone · 1 min
  ago", so an answered card still names the device; an acknowledged one reads
  "Acknowledged".
- **Windows app notifications**, raised for every
  notification the desktop publishes, and taken down once it settles. Set answers
  become action buttons, at most three, and an open answer an inline text box
  and Send. A question whose answers do not fit, such as one with more than three
  choices or a choice that takes text, offers **Open in Backlog**, which opens the
  centre on it.

Both hand an answer on as a [Reply](domain.md#reply) from this device. A
viewer's reply takes the same path, so the owner checks every answer alike. The
port the screens go through is [Sync and Notifications adapters](../../arc42/05-building-block-view.md#sync-and-notifications-adapters).

The centre's list follows the header's repository scope, by the rule the
Sessions list keeps (local ADR 0092 §9), as
[its requirement](requirements.md#requirement-the-centre-follows-the-headers-repository-scope)
says. A notification carries no repository of its own. The host works it out at read time
from what its producer left on it:

- [a session, pull request, schedule or remark](requirements.md#requirement-a-notifications-repository-is-the-one-its-subject-names)
  names its own;
- [a run](requirements.md#requirement-a-runs-question-is-about-the-clone-its-worktree-lies-in)
  has its worktree's;
- [a task or a spec-manager product](requirements.md#requirement-a-tasks-repository-comes-before-its-products)
  has the one it is filed under;
- [anything else](requirements.md#requirement-a-notification-that-names-no-known-repository-is-the-brains),
  such as pairing and the settings test, is the Brain's.

The centre lists one whose repository is
[unknown](requirements.md#requirement-a-source-that-cannot-be-read-leaves-the-repository-unknown)
under every scope, so a failing source never hides a question.

The owner desktop publishes that answer with each notification it pushes, and the
phone's Repository filter reads it
([Answering from another device](features.md#answering-from-another-device);
local [ADR 0039 §6](../../arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md#6-the-owner-publishes-the-repository-each-notification-is-about)).

Three filters sit over the list, beside **Show settled**:

- **From:** the system, per [Origin](domain.md#origin).
- **Asked by:** *AI agent* or *Person*, the asker kind of
  [Origin](domain.md#origin).
- **Kind:** *All*, *Questions*, *Alerts*. *Open* was a Kind before **Show
  settled** took its place.

**Group by** offers:

- *Repository*;
- *System*;
- *Asked by*;
- *Subject* ([Subject](domain.md#subject));
- *Not grouped*.

The centre's tallies, its grouping, what it remembers on the machine, its
subtitle and how a jump such as **Open in Backlog** lands are
[requirements](requirements.md#answering-on-the-owner-desktop). The
**Notifications** option's count stays global, so a narrow scope or filter never
hides that a question waits.

The person tries the system out on **Settings › Notifications**
(`settings/notifications`, offered behind the `notifications` switch). **Send test
alert** publishes an info alert whose Markdown body carries a small Mermaid
diagram. **Send test question** publishes a question with the choices "It works"
and "Not yet" and an open answer, about the subject `notifications` / `test` / a
fresh id. Both are raised by the source `notifications` / `settings-test`, whose
answer handler only takes the answer.

Under the buttons the page follows the last test. It shows
published, pushed to the phone, answered with the answer and its device
(or acknowledged, for the alert), and closed. **Clear test** closes the test, as does sending a new one. The push row reads *not reported*, because the phone push
carries no delivery receipt.

On the phone the person reads and answers on the Notifications screen in
`Backlog.Mobile.UI`, opened from the Notifications tab:

- **Refresh.** It pulls the feed when it opens, when the app comes back to the
  front, and every 30 seconds while a reply made there waits. It has no refresh button.
- **The pager.** One open item per card, oldest first, with "n / total" and a dot
  per item. What waits is every open question or alert with no reply of the phone's
  on its way that is neither stale nor hidden. A card shows the kind, severity, age, owner desktop's name, and its
  presence, an offline owner reading "delivers on wake". Its title opens the detail,
  which shows any notification, a settled one included.
- **Stale.** An open notification its owner last pushed more than 14 days ago is
  [stale](requirements.md#requirement-the-phone-marks-a-notification-its-owner-stopped-refreshing-as-stale).
  A running owner pushes every open notification it tracks again within 7 days, so
  twice that means the owner is gone or has lost track of it. The card stays listed,
  marked as no longer coming back from its owner, and the pager does not count it.
  Its Dismiss [hides it on this phone alone](requirements.md#requirement-a-stale-card-is-dismissed-on-the-phone-alone)
  and sends nothing, because nobody would take it; a later push from the owner
  brings the card back live.
- **Hiding.** Hide on this phone [puts a waiting question away](requirements.md#requirement-a-question-is-hidden-on-the-phone-alone)
  without answering it. The question stays open on its desktop, and a later push does not
  bring it back. The pager's end screen says how many are hidden, and Show again
  [returns them](requirements.md#requirement-hidden-questions-can-be-shown-again).
- **Clear all.** A button at the end of the pager's row clears everything the filters keep.
  A dialog [counts each kind first](requirements.md#requirement-clear-all-says-what-happens-to-each-kind-first).
  Alerts are then acknowledged through their owner, questions hidden, and stale cards
  [dismissed here](requirements.md#requirement-clear-all-settles-alerts-and-hides-questions).
- **Answering.** Choice buttons, checkboxes for multiple choice, or a plain-text
  box. Each box that takes words can be dictated into, one box at a time. Listening
  stops on send or on moving to another notification. Words past the length limit
  are left out with a note, and a phone with no speech recogniser shows the control
  unavailable. A reply or a Dismiss leaves through the device outbox as a
  `notification-reply` entry, except a stale card's Dismiss. The verdict reads "Answered from this phone",
  "Answered elsewhere" with the winning answer, the owner's reason with the
  controls back, or "Acknowledged on this phone" / "Acknowledged elsewhere".
- **Presence.** The owner pushes each open notification again every 10 minutes; a
  phone that has heard nothing from it for 15 minutes reads it as offline.
- **Filters.** From and Repository sit behind a filter button at the start of the
  pager's row. From uses the centre's rule; Repository reads the repository the
  owner published, and **Brain**. Both start at All, and a filter that leaves
  nothing shows an empty state with **Clear filters**.
- **The tray.** An Android push for each published or changed notification shows its
  title and summary; the presence re-push sends none. A single-choice question of
  up to three choices gets one action per choice, an open-answer-only question an
  inline reply, and choices with an open answer, up to two choices, both. Anything
  else, the Personal Validation question and `answerOn: owner` included, gets no
  actions and a tap opens it in the app. A question answered in the tray leaves it once
  [the reply is queued](requirements.md#requirement-a-reply-from-the-tray-is-queued-like-one-made-in-the-app).
  One whose reply [is not queued](requirements.md#requirement-a-question-the-phone-cannot-answer-takes-no-reply-from-the-tray)
  comes back without actions, so a tap opens it in the app. A settled notification leaves the tray, and
  so does [a hidden question](requirements.md#requirement-a-hidden-question-stays-out-of-the-tray);
  swiping an alert away clears only the tray. The phone registers for the push once
  paired, and again when Firebase hands it a new token.

No desktop shows a notification another desktop owns, so the phone's Dismiss is the only acknowledgement from another device.

## Over MCP

Agents reach this context through the [MCP channel](../../arc42/05-building-block-view.md#mcp-channel) (local ADRs 0093 §1, 0085 §2).

Each tool is one use-case file in the module with its nested `Tool`, grouped by `NotificationsMcpTools`.

- `NotifyPerson`, `AskPerson`, `GetAgentAnswer` and `CloseForAgent`: `notify`, `ask`, `get_answer` and `close`, behind the `notifications` flag.
- `ListNeedsYou` and `AnswerQuestion`: `list_needs_you` and `answer_question`, behind the same flag, under `herdr:mods`, so no agent grant reaches them (local ADR 0093 §11). Each listed question names the repository it belongs to, which herdr's bell mode groups and filters by.
- `ClearNotifications`: `clear_notifications`, behind the same flag, under `work:admin`, so Windows Hello confirms every call. It [clears the older notifications on the person's request](requirements.md#requirement-the-person-clears-older-notifications-through-an-agent).

`ListChangeSets` and `ProposeRestore`, the change journal's tools, ride the same set: a restore proposal is an ask, published through `PublishNotification` as any other source's.

## Interfaces

- **The notification centre:** `NotificationCentrePane` and `NotificationsSurface` in
  `Backlog.Modules.Notifications.UI`, with the waiting badge and the settings.
- **The use cases:** thirteen, each a `Command` or `Query` with its `Response` in
  `Backlog.Modules.Notifications.Contracts` and its handler in the module, registered in the
  handler pipeline: publish, close, close for a subject, acknowledge, acknowledge a reply, accept a
  reply, answer, replay the answers, and the status, answer, list, open list and snapshot reads.
  Every write is `[OutsideUnitOfWork]` and commits under `NotificationWriteGate`, the one gate the
  reply exchange shares. `NotificationPublishing`, `NotificationScreen` and
  `NotificationSnapshotReads` carry the handlers a publisher, a screen or a mirror sends, as one
  parameter.
- **The ports:** `INotificationAnswerHandler`, `INotificationSubjectProbe`,
  `INotificationChangeNotice` and the other interfaces in Contracts; `ISubjectCloseSpec`, the
  spec a close for a subject takes.
- **The read port:** `INotificationReads` at the module's root, which the queries read through;
  the store answers it as the aggregate it stores would.
- **The change notice:** the notification raises `NotificationUpdated`;
  `AnnounceNotificationChange` raises `INotificationChangeNotice.Changed` once per notification per
  command, after the commit, marked new on a publish. A listener that throws neither fails the write
  nor keeps the notice from the next listener.

## Structure

| Project | Holds |
| --- | --- |
| `Backlog.Modules.Notifications.Contracts` | The published use cases, the ports and spec, which reference only the shared kernel |
| `Backlog.Modules.Notifications` | The notification model, the handlers, the read port, the tools, the toasts and its adapters |
| `Backlog.Modules.Notifications.UI` | The centre, the notification card, the surface and the settings |

Notifications takes the shape Work's Tasks pilot set
([local ADR 0085 §6–§8](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#6-a-use-case-is-one-file)):
one file per use case, `XHandler` at the module's root for a published one, and a tool's use case
one file with its `Tool`. The written exceptions are in
[§13](../../arc42/adr/0085-solution-structure-modules-use-case-files-and-contracts.md#13-the-tests-that-hold-the-rules).

```text
Backlog.Modules.Notifications/
├── PublishNotificationHandler.cs …  one handler per published use case
├── NotifyPerson.cs …                the nine tools, each its use case with its Tool
├── INotificationReads.cs            the read port, and the store's port
├── Domain/                          the notification, NotificationUpdated, the answer rules
├── Services/                        the write gate, the change notice, the answer delivery, startup
├── Storage/                         the SQLite store
├── Sync/                            the reply exchange and the pairing question
├── FileSystem/                      the images an agent names
├── Mcp/                             NotificationsMcpTools and the tools' shared helpers
├── Toasts/                          the Windows toast
└── Extensions/                      AddNotificationsModule() and its SQLite and sync registrations
```

The module holds one aggregate, a notification:

![Code — Notifications](c4:backlog-desktop-notifications-code)

## Dependencies

Notifications is downstream of Sync and upstream of every context that publishes.
It conforms to Sync's replica protocol and offers publishers one port and one handler
contract, as an open host service.

### Outbound dependencies

| Depends on (context/module) | DDD pattern | Integration mechanism | Contract | Why |
|---|---|---|---|---|
| [Sync](../sync/context.md) | Conformist (Notifications = conformist) | Replica push and pull, and a reply mailbox | The replica protocol; local ADR 0039 | Notifications and replies reach every paired device. |
| Shared kernel device identity | Conformist | Shared kernel port | `.devbook/domain/work/domain.md#device` | The device identity that names the owner instance. |

- **Sync, the exchange.** The owner pushes its notifications, each with its push
  preview, and takes replies from their mailbox; the sync service checks the owner
  before storing a reply. The containers and routes are the
  [Cloud Service](../../arc42/05-building-block-view.md#cloud-service) building block's
  (local [ADR 0039 §3](../../arc42/adr/0039-notifications-are-an-owned-document-kind-and-push-only-nudges.md#3-notifications-get-their-own-replica-containers)).
- **Sync, the phone.** The phone posts replies through its device outbox, and
  registers for the Android push.

### Inbound dependents (known)

| Consumer (context/module) | DDD pattern | Integration mechanism | Contract | What it relies on |
|---|---|---|---|---|
| [Sessions](../sessions/context.md) | OHS + Published Language (Notifications = supplier) | Publishes through `PublishNotification` with an answer handler; closes by subject; answers the startup probe | `Backlog.Modules.Notifications.Contracts`; a choice that takes text on the [Answer Spec](domain.md#answer-spec) | A question at Personal Validation is answered once and handed back to its handler. |
| [MCP channel](../../arc42/05-building-block-view.md#mcp-channel) | OHS + Published Language (Notifications = supplier) | MCP call, the tools' use cases publishing through `PublishNotification` | `Backlog.Modules.Notifications.Contracts` | `ask` answers the id at once and never waits. |
| [Sync](../sync/context.md) | OHS + Published Language (Notifications = supplier) | Publishes through `PublishNotification` with an answer handler; closes by subject | `Backlog.Modules.Notifications.Contracts` | The pairing question is answered once and handed back to its handler. |
| [Devbook](../devbook/context.md) | OHS + Published Language (Notifications = supplier) | Publishes through `PublishNotification` | `Backlog.Modules.Notifications.Contracts` | The alert links to the chapter. |
| [Work](../work/domain.task.md#task) | OHS + Published Language (Notifications = supplier) | Closes by subject; answers the startup probe | `Backlog.Modules.Notifications.Contracts` | A question about a finished task is closed on every device. |

- **Sessions.** It closes by subject when a
  session is archived or deleted, a run finishes, or a pull request merges or
  closes. It also closes a run still in progress once the run's pull requests all
  merge or close, or the run's sessions are all archived. It answers the startup
  probe for all three, and asks it again every five minutes about the runs an open
  validation question is about. It reads a pull request's state (open, draft,
  merged or closed) through `ISessionPullRequestStates`, which the desktop shell
  implements over Repositories' `IPullRequests` (local ADR 0102). A choice's text reaches
  the handler with the answer. Closing by subject also closes the MCP tools'
  notifications about a session.
- **Sessions, the validation question.** Its body opens with up to six screenshots
  from every stage's evidence, newest report first, each a `png`, `jpeg` or `webp` of
  at most 5 MB; the handoff follows, so cutting a long body drops no image. The
  desktop uploads them after the stage reports and pushes the question once they
  are up. The phone checks each against the hash the question lists and shows the
  file name for one it cannot fetch, that does not match, or is over 30 days old;
  the same bytes show once, and another desktop shows file names. Dismiss is drawn
  as a small text action after the buttons. `get_run` returns the choice that
  answered and the follow-up entry's id, so an orchestrator tells Reject from
  Revise; an older build's open-text answer records as Revise. The follow-up is a
  task, not a session request (local ADR 0094 §1), and an attended `execute-plan`
  runs it once the gated entry lands.
- **Sessions, schedules and loops.** Alerts come from "Backlog · <repository> ·
  Schedules" (Open run, Open Schedules) and "Backlog · Sessions" (Open Sessions,
  Acknowledge), per local ADR 0094 §14. One closes when the run's session is archived,
  a missed schedule's run starts, the loop checks in again, or, for Failed, a later
  run finishes Review ready. An alert the `sessions` flag closed is raised again when
  the flag comes back on while its cause holds.
- **Work, spec-manager.** A signed-in desktop follows the installation's
  notification stream, pulling on each change, every five minutes besides, and every
  two minutes while the stream is down. The answer goes back to spec-manager; an
  alert says so when the product takes no answers from a connected app or someone
  answered first, and while signed out the answer waits. A question that reaches the
  person again is asked under an id every desktop that held it derives alike; one
  answered here does not come back. Other notifications arrive as alerts, a mention
  as a warning and the rest info, and one read there closes as "Read in
  spec-manager". spec-manager also pushes each question to a subscribed phone; the
  product's card says how to switch that off.
- **MCP server, publishing.** `notify` and `ask` publish keyed by the call. A
  notification is about the calling session (`sessions` / `session` / its id) when
  the caller names one; otherwise a question is about itself (`mcp` / `ask` / the
  key). `get_answer` and `close` work through `GetNotificationStatus` and
  `CloseNotification`, only for notifications source `mcp` published. Its
  answer handler only takes the answer. The session polls `get_answer` for pending,
  the answer, or closed with its reason. `notify` and `ask` may name images by path, which
  [the MCP server checks](features.md#attaching-images-from-an-agent) before it publishes.
- **MCP server, the relay.** A call with `toolUseId`,
  `questions` or `kind` goes to the Sessions
  [Question Relay](../sessions/domain.md#question-relay) instead, through the
  port [Sessions adapters](../../arc42/05-building-block-view.md#sessions-adapters) names. `get_answer` and `close` given a waiting question's id answer from it
  (local ADR 0094 §8). A call with none of them behaves as above.
- **Sync.** The question is published on the desktop whose code a device redeemed,
  with `answerOn: owner`. It closes by subject when the question is answered or the
  code expires unredeemed.
- **Devbook.** It closes the alert when the remark is resolved.
- **Tasks.** A task ends when it is marked Done, archived or deleted.

What the block depends on:

| Dependency | Mechanism |
| --- | --- |
| Shared kernel, UI Components | Project references |
| `Backlog.Infrastructure.Sqlite`, `Backlog.Infrastructure.Mcp`, Work's, Sync's and Sessions' contracts | Project references, from the module's `Storage/`, `Mcp/` and `Sync/` folders |

What depends on the block:

| Dependent | Mechanism |
| --- | --- |
| Shell, `Backlog.Desktop.UI` | Offers the centre |
| `Backlog.Desktop.Composition`, `Backlog.Mobile` | Register the module |
| `Backlog.Modules.Sync.Adapters` | Replicates notifications and replies |
| Devbook, Sessions, Spec Manager and the MCP tools | Raise notifications through `PublishNotification` |
