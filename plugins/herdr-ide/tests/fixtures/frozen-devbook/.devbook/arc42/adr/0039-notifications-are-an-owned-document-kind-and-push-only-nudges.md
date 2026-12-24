# ADR 0039: Notifications are an owned document kind on their own replica container, and the realtime channel only nudges

```meta
date: 2026-12-01
related: [".devbook/tech/mobile.md#xamarinfirebasemessaging", ".devbook/arc42/adr/0092-the-brain-a-personal-devbook-and-its-own-context.md#9-brain-is-the-scope-of-everything-filed-against-no-repository", ".devbook/arc42/adr/0087-multi-device-sync-the-replica-its-documents-and-its-identity.md", ".devbook/arc42/adr/0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md", ".devbook/arc42/05-building-block-view.md#cloud-service", ".devbook/arc42/06-runtime-view.md#notification-reply", ".devbook/domain/notifications/context.md", ".devbook/tech/cloud.md#azure-web-pubsub", ".devbook/tech/cloud.md#azure-notification-hubs"]
```

A notification is a document one desktop instance owns and alone writes. It
travels on a fourth replica container, `notifications`. A viewer instance never
changes a notification: it writes a reply document, and the owner accepts or
rejects it. The realtime channel carries no document. It only tells a device to
pull: Azure Web PubSub for desktops, and Azure Notification Hubs to Firebase Cloud
Messaging (FCM) for the Android phone, whose push adds only the words its tray
shows.

## Status

```meta
```

Accepted, 2026-11-02, by the repository owner at the Personal Validation gate of
flow-spec run `run-mvzoobww-d5511o`. Proposed 2026-10-22 by an unattended
`execute-plan` run of the `+notifications` plan from the agreed proposal
*Notifications that ask, and wait for your answer* (21 October 2026), including its
"Settled" list. Built by PR #1499, which merged the `plan/notifications` branch and
the sub-PRs under it, followed by #1537, #1561 and #1601. The Azure resources were
provisioned on 2026-11-04, but the hub has no FCM credential yet, so no push has
reached a phone.

§2 was amended in place on 2026-11-04 by flow-spec run `run-mw20z2wp-29i3zl`: a
viewer acknowledges an alert through a reply the owner takes. Its build was
deferred on 2026-12-14 and done on 2026-12-15 by flow-code run
`run-mxp6xsik-hi5rmm`: the phone's pager and detail offer Dismiss, the owner takes
the first acknowledgement and records the device it came from, and the two
requirements the deferral withdrew are back with their tests.

§6 was added in place on 2026-11-05 by flow-spec run `run-mw40wkee-3ldbu8`, accepted
by the repository owner at its Personal Validation gate: the owner publishes the repository each
notification is about, so the phone can filter by it. That amendment is not yet
built.

§7 was added in place on 2026-11-18 by flow-spec run `run-mwm3z7rt-hmjxyj`,
accepted by the repository owner at its Personal Validation gate: a
notification's images travel as attachments the owner desktop uploads. It
is built by flow-code run `run-mwy3bo2q-bp42ba`.

§7 was levelled with that build, and §8 added, in place on 2026-11-30 by flow-spec run
`run-mx3okqe5-5bscll`, accepted by the repository owner at its Personal Validation gate: an
agent attaches images to `notify` and `ask` by path, from registered checkouts only. §8
adds the second scope that local ADR 0093 §11 names. It is built by flow-code run `run-mx3wgfus-z4ahro`.

A **local** decision, numbered in the local sequence. Every bare ADR number below
means the local one. It **extends** the sync of ADR 0087 with a fourth replica container,
on ADR 0087 §8's precedent, and builds the Notification Service that the building
block view reserved without deciding.

## Context

**Nothing lets a desktop ask a question and wait for the answer.** Backlog has
toasts, settings badges and confirm dialogs. All of them are local and gone once
dismissed. Impediments, Devbook remarks and Inbox captures each built their own
way to travel between devices. The case that drives this record is a Claude
session on the desktop that needs a decision. It asks through MCP, the phone
buzzes, the person answers on the lock screen, and the session continues.

**Polling is too slow for a waiting question.** All cross-device traffic today is
polling over the Cosmos replica, and the desktop's task exchange runs every five
minutes. That suits tasks. It does not suit an agent that is blocked on an answer.

**The sync service scales to zero.** It runs on Azure Container Apps with
`minReplicas: 0`, so its cost comes from being kept awake. Any channel that holds
a connection open on the sync service keeps a replica running around the clock.

**A replicated document with two writers needs merge rules.** The replica's
precedence rules settle which of two copies wins. They cannot merge a state
change from one device with an answer from another. The Inbox avoided the
problem for captures: the phone proposes, and the desktop decides (ADR 0087 §7).

## Decision

### 1. A notification has exactly one writer, its owner instance

The desktop instance that publishes a notification owns it, identified by its
`DeviceIdentity`. Only the owner changes the notification's state. A second
desktop is a viewer for the first one's notifications and the owner of its own.
No instance takes over another's notifications, even when the owner is unpaired:
those expire.

### 2. A viewer replies by writing a reply document, and the owner decides

A viewer writes a reply document once and never edits it. The owner reads it,
checks it against the question's answer spec, and accepts or rejects it. The first
valid reply the owner processes wins, and the owner rejects the rest. Once the
owner has processed a reply, it deletes the reply document, as the Inbox does with
a capture's tombstone. So every document on the container has one writer, and the
replica needs no merge rule beyond the one ADR 0087 already has.

The sync API accepts a reply only from a device under the same owner. The owner
checks that again before it accepts.

**Amended 2026-11-24 (local ADR 0093 §16).** Before it accepts a reply, the owner also
rejects one from a device that is not one of its paired devices now, for every source
(`reply.unpaired_device`). The notification stays Open for a paired device to answer. A
device whose standing cannot be read stops the exchange before that reply is deleted,
and the next cycle reads it again.

**Amended 2026-11-04: a viewer acknowledges an alert with a reply too.** A viewer
that acknowledges an alert writes an acknowledgement: a reply document addressed to
the alert, holding no choice, no text and no note. The alert's kind is what makes
it one, so the document needs no new field. It travels the way an answer does:

- through the phone's device outbox, so an acknowledgement made offline is kept;
- through the same sync route into `notificationReplies`, under the same owner
  checks;
- to the owner, which takes the first acknowledgement of an open alert, moves the
  alert to Acknowledged with the device it came from, and deletes the document.

An acknowledgement of an alert already acknowledged changes nothing. One that
reaches the owner after the alert closed is rejected as closed, and one addressed
to a question is rejected as not fitting its answer spec. An owner on a build
before this amendment rejects it the same way, and the alert stays open. The
acknowledged alert leaves every device's open stack on the next pull, so no viewer
keeps a dismiss of its own.

**Clarified 2026-12-24.** That last sentence is about alerts their owner still pushes. A viewer
may put two other things away on itself, as view state that is never sent and leaves the
notification open on its owner:

- [an open question](../../domain/notifications/requirements.md#requirement-a-question-is-hidden-on-the-phone-alone);
- [a stale card](../../domain/notifications/requirements.md#requirement-a-stale-card-is-dismissed-on-the-phone-alone),
  a stale alert included, until its owner pushes it again.

### 3. Notifications get their own replica containers

Notification documents live in a fourth Cosmos container, `notifications`, and
reply documents in a fifth, `notificationReplies`. Both are partitioned on
`/ownerId`. The two have different lives: a notification is a feed every device
reads, and a reply is a mailbox its owner instance empties. They do not ride the
`tasks` feed:

- they expire, through Cosmos TTL, 30 days after they close; an open
  notification carries a 90-day backstop that its owner's weekly re-push keeps
  moving, so only an owner that is gone for good lets it lapse;
- they are high in volume compared with tasks;
- they need a faster exchange cycle than the task feed's.

This is ADR 0087 §8's reasoning for `annotations`. Serverless billing charges nothing
per container to trade against it. The owner keeps SQLite as its local store, as
ADR 0086 §1 does for tasks.

### 4. The feed is the truth, and the realtime channel only nudges

```mermaid
flowchart LR
  Owner["Owner desktop"] -->|"publish, resolve"| Container[("notifications container")]
  Viewer["Viewer: phone or desktop"] -->|reply| Container
  Container -->|feed| Viewer
  Container -->|feed| Owner
  Sync["Sync service"] -.->|"pull now"| PubSub["Azure Web PubSub"]
  Sync -.->|"pull now"| Hubs["Azure Notification Hubs"]
  PubSub -.-> Owner
  Hubs -.->|FCM| Viewer
```

Solid arrows carry documents. Dotted arrows only say "pull now". A device that
misses a nudge still finds every document on its next pull.

- **Desktops** hold a WebSocket to an Azure Web PubSub hub on its Free tier. The
  sync service publishes to the hub when a notification or a reply lands. While a
  notification is open and the socket is down, the owner polls every two minutes as
  the fallback: an open alert waits for an acknowledgement as a question waits for
  an answer.
- **One group per owner.** A desktop asks the sync service's negotiate route,
  behind its device token, for a client access URL. The URL's token joins it to
  its owner's group and grants nothing else. The message is
  `{"type":"pull","kind":"notification"|"reply"}`, with no id and no content.
- **No hub, no nudge.** The hub has no local emulator. Under Aspire the sync
  service runs without one, negotiate answers no URL, and every desktop polls.
- **The Android phone** receives an OS push. The sync service sends it through
  Azure Notification Hubs on its Free tier, which relays it to FCM. The payload
  is a data-only FCM v1 message at high priority. Its string values are `id`,
  `kind`, `severity`, `state`, `title`, `summary` and, when the notification
  names one, `origin` — "System · Place", at most 60 characters, which the tray
  shows as the subtitle. Never the body.
- **The owner writes the push preview.** The owner desktop puts kind, severity,
  title, summary and privacy beside the document, as a `NotificationPushPreview`
  on the `NotificationChange` envelope. So the sync service reads its own
  envelope and never opens the document. The owner leaves a private
  notification's summary out, and the service sends "Backlog has a question for
  you" in its place. The origin stays in a private notification's preview: it
  says where the notification came from, not what it says.
- **Only a transition pushes.** The service pushes when a notification is new to
  the replica or moves state. The owner's 10-minute presence re-push sends
  nothing, and nor does a stale change or one held under another owner instance.
- **One installation per phone.** A phone registers its FCM token through
  `PUT /api/sync/notifications/push`. The service keeps one installation per
  device, tagged `owner:<id>` and `device:<id>` from the device token, never from
  the body. Revoking the device deletes its installation.

Android is the only phone platform. Notification Hubs talks to FCM, so the sync
service never talks to Google. Firebase is a one-time console setup, and its FCM
credential lives only inside the hub.

### 5. Bicep wires two SAS keys, Send and Manage, into container app secrets

Notification Hubs supports no managed identity, so the service reaches the hub
with shared access signature (SAS) connection strings. Bicep declares two rules
on the `backlog` hub:

| Rule | Rights | The service uses it to |
| --- | --- | --- |
| `sync-send` | Send | send a push |
| `sync-manage` | Listen, Manage, Send | create, replace and delete a phone's installation |

A Send-only rule cannot register an installation, which needs Manage, and
Notification Hubs grants Manage only together with Listen and Send. Bicep reads
each rule's connection string with `listKeys()` and passes it straight into its own
container app secret, `notification-hubs-send-connection-string` and
`notification-hubs-manage-connection-string`. No person ever handles a key, and no
Bicep output echoes one. Web PubSub takes the sync service's managed identity, as
Cosmos does.

### 6. The owner publishes the repository each notification is about

**Amended 2026-11-05.** The owner desktop puts the repository a notification is
about on the notification it publishes, as an optional field. The phone needs it
to filter its Notifications tab by repository, and it cannot work the repository
out alone. The field holds one of two answers, and its absence is a third:

| On the published notification | Means |
| --- | --- |
| A repository's alias | The notification is about that repository. |
| The Brain | The owner resolved it to no repository, so it is the Brain's, per [local ADR 0092 §9](0092-the-brain-a-personal-devbook-and-its-own-context.md#9-brain-is-the-scope-of-everything-filed-against-no-repository). |
| Nothing | The owner could not work it out. |

- **The owner resolves it at push time,** by the same resolution its notification
  centre uses for the header scope (`NotificationRepositories` in the desktop
  shell). Each push carries the answer as it stands then. An open notification is
  re-pushed and picks up a later answer. A settled notification keeps the answer
  of its last push.
- **The value is the owner's alias,** the name its header scope and the phone
  show. The phone keeps no aliases of its own, so it shows the owner's.
- **Unknown stays unknown.** A resolution that fails, or a source it cannot read,
  leaves the field out and never fails the push. A notification from an owner on
  an older build has no field and reads as unknown. A viewer keeps an unknown
  notification under every repository choice, as the desktop centre does.
- **Only the document carries it.** The field sits on the published notification
  beside the owner's name, not in the push preview. So the Android push of §4 is
  unchanged, and the sync service stores the field without reading it. A reader
  on an older build ignores it.

### 7. A notification's images travel as attachments the owner uploads

**Amended 2026-11-18.** A notification may carry images. Their bytes travel
through the blob store of
[local ADR 0087 §9](0087-multi-device-sync-the-replica-its-documents-and-its-identity.md),
never in the document, and the body names each one by its attachment id. The case
that drives it is the Personal Validation question: the person reviews a run from
the phone and needs to see the run's screenshots, not paths only the desktop can
open.

```mermaid
sequenceDiagram
  participant Owner as Owner desktop
  participant Sync as Sync service
  participant Phone
  Owner->>Sync: PUT /api/sync/attachments/{id}, each image
  Owner->>Sync: push the notification, listing the attachments
  opt An attachment is missing or differs
    Sync-->>Owner: AttachmentsMissing, this notification not stored
    Owner->>Sync: next cycle, upload again and push again
  end
  Sync-->>Phone: pull now
  Phone->>Sync: pull the notification
  Phone->>Sync: GET /api/sync/attachments/{id}, each image the body names
```

- **The owner desktop uploads.** It puts each image through ADR 0087 §9's
  `PUT /api/sync/attachments/{id}` with its own device token, under the same
  owner prefix, size cap and allowlist a phone's upload meets. A desktop becomes
  an uploader beside the phone; the service's routes and checks do not change.
- **Never inside the run gate.** The Sessions handler that asks the question only
  names the images. The owner's notification exchange uploads them and pushes the
  notification after the last upload succeeds, as the phone's outbox orders a
  capture's files before the capture. A stage report never waits on an upload. An upload
  that fails in a way that may pass holds the notification for the next cycle. The owner
  leaves out an image that is gone from disk or that the store refuses
  for good.
- **The id is derived, so a repeat is free.** The owner derives each attachment
  id from the notification id and the image's sha256. A gate reported twice, or an
  exchange retried, names the same id with the same hash, which ADR 0087 §9's `PUT`
  takes as a success that writes nothing.
- **The list sits beside the document.** The published notification carries an
  `attachments` list on the `NotificationChange` envelope, as §4's push preview
  does, so the sync service reads it without opening the document. Per
  attachment: `id`, file `name`, `contentType`, `sizeBytes` and `sha256`, the
  names ADR 0087 §9 uses for a capture. The owner leaves an image whose upload was refused off
  the list and out of the body.
- **A missing attachment refuses one change, not the batch.** The service stores no change
  that lists an attachment missing under the owner's prefix or differing in size or hash.
  It answers that change's id in `AttachmentsMissing`, beside `NotOwned`, and stores the
  rest of the batch. The owner keeps the notification waiting and forgets what it had
  uploaded for it. Its next cycle uploads the files again, under the same ids while their
  bytes are unchanged, and pushes again.
- **The pushed body names an image as `![name](backlog-attachment:<id>)`.** The owner's
  exchange writes these references when it pushes, so the body in the owner's own store
  names no image. The scheme is never a link. `LinkSchemes` stays as it is, so the scheme
  is neither navigable nor a bare URL.
- **Each device draws the images its own way:**

  | Device | Draws |
  | --- | --- |
  | Owner desktop | The files on its own disk, ahead of the body. It fetches nothing. |
  | Phone | The bytes its render hook fetches with `GET /api/sync/attachments/{id}`. |
  | Any other desktop, or an older build | Each image's file name, as alt text. |

  An `<img>` cannot send the bearer token, and `data:` sources stay refused, so the phone's
  hook fetches the bytes itself. It checks them against the listed size and hash and shows
  them from memory. It shows the file name for an id the list does not hold, a failed fetch,
  a mismatch, or a notification more than 30 days old. The owner shows the file name for a
  file gone from disk. Two images with the same bytes are shown once on both.
- **Images go first.** The pushed body puts its images before the text, so the 32 KiB
  cut of the body never removes an image reference.
- **The blob store's backstop is the whole lifecycle.** Nothing releases a
  notification's attachments. ADR 0087 §9's 30-day lifecycle rule deletes them, which
  is no later than Cosmos TTL removes a notification closed when they were
  uploaded. Cosmos TTL raises no event for the service to act on, and a release on
  close would strip the images from a closed notification someone is still
  reading.

**Which images the Personal Validation question carries.** The owner takes the
run's own screenshots: every stage's `scenarios[].evidence` entry that is a
`png`, `jpeg` or `webp` file of at most 5 MB, newest report first, the first six.
It sends each file's bytes as they are, with no re-encoding and no resizing, so
the person sees what the run captured. An evidence file of another type, a larger
one, and any beyond the sixth stay in the run's own panel at the desktop.

### 8. An agent attaches images by path, and only registered checkouts are read

**Amended 2026-11-30.** The MCP tools `notify` and `ask` take an optional `images`
argument. It is a list of full paths of files on the owner's desktop. The desktop app reads
each file and sends it through §7, unchanged from there on. Any MCP client could otherwise
have the app read and upload any file the person can read, so the app decides what a path
may name.

```mermaid
flowchart TD
  Call["notify or ask with images"] --> Scope{"notify:ask and runs:write?"}
  Scope -- no --> Refuse["Refused whole: nothing published"]
  Scope -- yes --> Text{"Plain local path, by its text?"}
  Text -- no --> Refuse
  Text -- yes --> Root{"Inside a registered checkout, through no link?"}
  Root -- no --> Refuse
  Root -- yes --> File{"Type, size and signature fit?"}
  File -- no --> Refuse
  File -- yes --> Publish["Published with the resolved paths, then §7"]
```

**Two scopes.** A call with images needs `runs:write` as well as `notify:ask`. A call
without images needs `notify:ask` alone, as now. Reporting a run already lets a caller send
evidence screenshots (§7), so `runs:write` gains no new reach. The Question hook
grant holds `notify:ask` alone and cannot attach. A call with no token may attach only where
the person opened both scopes on the Unauthenticated row of
[local ADR 0093 §13](0093-backlogs-mcp-server-hosting-telemetry-grants-and-scopes.md#13-a-call-with-no-token-gets-the-scopes-the-person-opens-to-it).

**Which paths are allowed.** A registered checkout is the clone folder of a registered
repository, or a worktree of that clone. A worktree counts only when the clone's git
metadata and the worktree's own `.git` file name each other. The checks run in this order:

1. **The text of the path, before any file system call.** The path is full and names a
   letter of a local fixed drive. A relative, UNC, device (`\\?\`, `\\.\`) or mapped
   network path is refused, and so is a colon after the drive letter. `.` and `..` are
   resolved first. Opening a UNC path would send the person's credentials to the host it
   names.
2. **Containment.** The path lies inside a registered checkout, compared by whole segments,
   and has no `.git` segment. A path outside gets the same answer whether or not the file
   exists.
3. **No link below the checkout.** A symbolic link or junction at the file or at any folder
   between it and the checkout's folder is refused, wherever it points. The checkout's own
   folder may sit behind a link the person made. A folder that cannot be inspected counts as
   a link.
4. **The opened file.** The app opens the file once and asks the file system for the real
   path of that handle. The real path must lie inside the real path of the same checkout.
   Type, size and signature are read from that same handle.

The notification keeps the real path. Each later read, for the upload and for the owner's
card, opens the file again and accepts it only when its handle has that same real path and
the checks of step 4 still hold. So a folder swapped for a junction after the call gets
nothing uploaded.

**Limits.** They are §7's: six images of at most 5 MB each, `png`, `jpeg` or `webp`. The
file's first bytes must also be the signature of the type its extension names, so a renamed
or hard-linked secret is refused. The body and its image references together stay within
32 KB. A longer one is refused instead of cut, because the caller can shorten it.

**What happens to a refused file.** Before publishing, one refused image refuses the whole
call, and nothing is published. The caller sees the error at once and can call again without
the image.

| Refused because | Code |
| --- | --- |
| The caller lacks `runs:write` | The scope refusal of ADR 0093 §11 |
| The path fails steps 1 to 3, or its real path is outside | `notification.image_not_allowed` |
| A file inside a checkout is absent or unreadable | `notification.image_not_found` |
| Type, signature, size, count or name | `notification.image_invalid` |
| Body and references pass 32 KB | `notification.content_too_long` |

The message names the image by its place in the list and the rule, never a resolved path.
After publishing, §7 applies: a file that can no longer be read, or that the store refuses,
is left out, and the notification is still pushed. The call never waits on an upload.

**`ask` takes images too.** A question such as "Which of these two layouts?" needs them most,
and the same checks cover it. A relayed question, one with `toolUseId`, `questions` or
`kind`, refuses images with `notification.image_invalid`, because its content is the
session's own dialog.

## Consequences

Positive:

- **An agent can wait for an answer from wherever the person is.** The owner
  hears of a reply within seconds, and the sync service still scales to zero.
- **No merge rules.** One writer per document keeps the replica's existing
  precedence rule sufficient.
- **The runtime stays Azure-only.** The sync service talks to Web PubSub and
  Notification Hubs, both through Bicep-provisioned resources.
- **Expected extra spend is about zero.** The Web PubSub Free tier (20
  connections, 20,000 messages a day) and the Notification Hubs Free tier (one
  million pushes a month, 500 devices) cover a personal setup. Cosmos reads for
  the feed cost cents a month on serverless.

- **Dismiss means the same thing on every device.** An alert acknowledged on the
  phone is acknowledged on the owner, so it leaves the desktop's centre, its
  Windows notification and every other device's stack. A spec-manager alert is
  then marked read in spec-manager too.
- **The phone filters by repository without a resolver of its own.** It reads
  the owner's answer from the document and needs no session catalog, task rows
  or alias registry.
- **The person sees a run's screenshots on the phone.** Personal Validation can
  be reviewed away from the desk, and the trust boundary does not move: the bytes
  sit behind the same owner check as a capture's files.

Negative, and accepted:

- **A reply counts only when the owner is awake.** While the owner desktop is
  offline, a reply waits on the sync service and viewers show "delivers on wake".
  An acknowledgement waits the same way: it leaves the stack of the phone that
  sent it at once, and every other device's stack only once the owner takes it.
- **Two secrets in the deployment.** The two SAS connection strings, Send and
  Manage, are the sync tier's only key-based data credentials beside managed
  identities. They live only in container app secrets, and no person sees them.
- **An installation can outlive its phone.** A phone uninstalled without being
  revoked keeps its installation until that device is revoked: a reinstalled
  phone pairs again as a new device. The Free tier's 500 devices leave room for that.
- **Free-tier limits bound the design.** Twenty desktop connections and 500 push
  devices are far above a personal setup, but a shared setup would need a paid tier.
  Check the current tier limits before building.
- **A fourth container and a fourth copy of the exchange loop.** ADR 0087 already
  accepted a third copy. Extraction stays deferred.
- **A settled notification's repository can go stale.** The owner resolves it
  at push time, and a settled notification is not pushed again. A session
  catalog that loads late, or a task filed elsewhere afterwards, leaves the old
  answer on it.
- **The alias is one desktop's name.** Two owner desktops may alias the same
  repository differently, and the phone then shows two repository choices for it.
- **An image lives 30 days from its upload.** A question still open after that,
  or a closed one read late, shows the image's name in its place on the phone. A re-push
  while the bytes are stored renews nothing, since a repeated `PUT` writes nothing. A re-push
  after the rule deleted them is answered `AttachmentsMissing`, so the owner uploads them
  again if the files are still there.
- **A file moved or deleted after the call is lost.** The app keeps no copy of an agent's
  image, so a worktree removed before the upload leaves the notification without it. The
  owner's card shows the file name from then on.
- **An agent copies a screenshot into its checkout first.** A scratch folder outside every
  registered checkout is refused.
- **An alert with images reaches the phone after its uploads.** An urgent alert goes
  without images.
- **Nothing caps how many images a caller sends in all.** Each call is bounded to 30 MB, and
  the 30-day rule bounds what is kept.
- **Screenshots transit the sync service twice,** up from the desktop and down to
  each viewer. Six images of at most 5 MB bound one question to 30 MB each way.
- **A question waits for its uploads.** A slow or failing upload delays the push
  of the question, never the run's stage report.

## Rejected

- **FCM directly from the sync service, with workload identity federation.** It
  avoids the SAS key, but federating the container app's identity into Google
  Cloud needs `gcloud` and a Google Cloud project. `gcloud` is outside the stack,
  and the runtime would no longer be Azure-only.
- **A server-sent events (SSE) stream on the sync service.** It needs no new
  resource, but each open stream holds a sync replica awake. That ends the
  scale-to-zero that keeps the service free while nobody syncs.
- **Riding the `tasks` container with a `notification` kind token** (the ADR 0087 §7
  pattern). Notifications expire and are high in volume, and the task feed's cycle
  is minutes. The feed would carry two kinds with different retention needs.
- **Two writers per notification, with viewers changing its state.** It would need
  a merge rule for a state change against an answer. The single-writer pattern the
  Inbox already uses removes the question.
- **A dismiss kept only on the phone, as a read mark.** The alert would stay open
  on the owner and on every other device, and a spec-manager alert would never be
  marked read there. The person would dismiss the same alert once per device.
- **A container or a route of its own for acknowledgements.** It would be a second
  mailbox for a document that carries only an id and a device, and it would repeat
  every owner check the reply path already makes.
- **The phone works the repository out itself.** It could read one only from a
  run's origin place, a pull request subject or a remark's chapter link. Session
  questions carry none of these, and they are most of the agent questions.
- **Publishing `owner/name` in place of the alias.** The phone keeps no alias
  registry, so it would show a name the desktop's header scope never uses.
- **Repository in the push preview.** The tray shows no repository, and the
  phone filters only what it pulled, so the push would carry a value nobody reads.
- **Images inline in the body as `data:` URIs.** The body is capped at 32 KiB and
  Cosmos at 2 MB an item, smaller than one screenshot, and the renderer refuses
  `data:` sources so a body cannot smuggle content past the allowlist.
- **An `https:` image URL to the attachment route.** An `<img>` cannot send the
  device's bearer token, and a URL that carried a token in its query would be a
  credential in every log that saw it — ADR 0087 §9's reason to reject SAS URLs.
- **Widening `LinkSchemes` with `backlog-attachment:`.** The scheme would become
  a link every Markdown surface follows. Only an image source needs it, and only
  the render hook can resolve it.
- **Uploading inside the run gate.** A stage report would wait on the network,
  and a failed upload would fail the report.
- **Releasing the images when the notification closes or expires.** Close would
  strip a closed notification's history, and Cosmos TTL expiry raises no event
  the service could act on. The 30-day backstop already ends no later.
- **Re-encoding or resizing screenshots to save bytes.** The person validates what
  the run captured; a lossy copy can hide the defect they look for.
- **Image bytes in the MCP call, as base64.** One 5 MB screenshot would fill the calling
  model's context.
- **Any path the person can read.** The app would then read for a caller that may not read
  the file itself, such as a sandboxed or tokenless client.
- **A folder the caller names as its root.** A caller could name the whole drive.
- **The caller's session folder as the only root.** The session id is the caller's own
  claim, so it would narrow nothing for a caller that lies.
- **Following a link whose target is inside a checkout.** Refusing every link is simpler to
  prove, and the target has a path of its own to name.
- **A copy of each image in the app's storage at the call.** It would survive a removed
  worktree, at the price of a second store with its own lifecycle and release rules.
- **A scope of its own, `notify:attach`.** A holder of `runs:write` can already have
  screenshots uploaded, so a third scope would separate nothing.
- **Publishing without the refused image.** The agent would believe the person saw a
  picture that never left the desktop.

## Verification

The transport of §1 to §3 is built, and so are §4's desktop nudge and Android
push. §5's hub was provisioned on 2026-11-04. Its FCM v1 credential is not yet
entered, so no test or device check has yet seen a push reach a phone.

- `NotificationSyncEndpointTests.A_reply_from_a_device_under_another_owner_is_refused`
  proves that the sync API refuses a reply from a device under another owner, and
  `NotificationSyncTests.A_reply_stamped_with_another_owner_is_rejected_and_never_reaches_the_gate`
  that the owner checks again.
- `NotificationExchangeTests.Two_replies_racing_settle_on_the_first_and_the_second_is_rejected_as_already_answered`
  proves, against a real sync service, that the first valid reply wins and the
  later one is rejected with its reason.
- `NotificationSyncEndpointTests.A_notification_held_under_another_owner_instance_is_not_overwritten`
  proves the single writer, and
  `A_desktop_that_pairs_again_keeps_its_notifications_and_their_replies` that the
  owner is the installation rather than the pairing.
- `infra/sync/main.bicep` declares the `notifications` and `notificationReplies`
  containers, and the Web PubSub resource on `Free_F1` with local auth off, its
  `notifications` hub refusing anonymous connects, and the Web PubSub Service
  Owner role for the sync identity. It also declares the Notification Hubs
  namespace `ntfns-<token>` on the Free tier, its hub `backlog` with no FCM
  credential, the `sync-send` and `sync-manage` rules, and their two secrets.
- `NotificationNudgeEndpointTests` proves that negotiate refuses an unpaired
  caller, hands a paired one a URL for its own owner, and answers no URL without a
  hub. It also proves that a push that wrote something and a newly stored reply
  each publish one nudge to their owner, and that a refused push or a repeated
  reply publishes none.
- `NotificationNudgeListenerTests` proves that the desktop runs the loop on each
  pull and hands the replies back to the poll when its socket drops. It also proves
  the reconnect on a growing wait, and that a service without a hub leaves the
  desktop polling. `NotificationSyncTests` proves that the tick skips the reply
  listing only while the socket is open.
- `NotificationPushEndpointTests` proves the Android push's service side:
  - registration refuses an unpaired caller and a blank or oversized token, and
    tags the installation with the token's owner and device whatever the body says;
  - a service without a hub answers not registered, and a failing hub answers 503;
  - a published notification and a state change each send one push, and a
    same-state re-push sends none;
  - a hub that fails to send never fails the push request;
  - revoking a phone removes its installation, even when the hub fails;
  - the hub gets a data-only FCM v1 message at high priority, to the owner's tag.
- `NotificationPushMessagesTests` proves the data map: the six string values,
  the `origin` value a private notification still sends, no body, and the
  private text. `InMemoryNotificationReplicaTransitionTests` and
  `CosmosNotificationReplicaTransitionTests` prove which changes count as a transition, and `NotificationPushPreviewTests` that the
  owner desktop leaves a private summary out of the preview.
- The `Backlog.Mobile.UI.UnitTests` push tests prove the phone's logic seams:
  `PushActionsTests` the tray's actions, `PushReplyTests` the reply through the
  outbox, `PushMessageTests` and `PushTrayTests` show against cancel,
  `PushRegistrationTests` when the phone registers, and
  `NotificationOpenRequestTests` the tap. The Android head itself has no unit
  test; its build and a device check prove it.
- The 2026-11-04 amendment to §2 is built. The unit tests on the
  [acknowledgement invariant](../../domain/notifications/domain.invariants.md#invariant-an-acknowledgement-settles-only-an-open-alert)
  prove the owner's rule: the first acknowledgement settles the alert with its
  device, a second changes nothing, one after the alert closed is rejected as
  closed, and one carrying anything is invalid.
  `NotificationExchangeTests` prove it end to end against a real sync service, two
  devices and a closed alert included, and that an alert's actions never travel.
  The phone's `NotificationScreenTests` and `NotificationPagerScreenTests` prove
  Dismiss, the outbox and each standing. The
  [viewer's acknowledgement](../../domain/notifications/requirements.md#requirement-a-viewer-acknowledges-an-alert-through-its-owner)
  and [an alert's actions](../../domain/notifications/requirements.md#requirement-an-alerts-actions-stay-on-its-owner)
  requirements name each test.
- The 2026-11-05 §6 is not yet built. The flow-code run that builds it names its
  tests: the payload round trip with an older document reading as unknown, a
  push carrying the resolved answer, a failing resolution that leaves the field
  out without failing the push, and the sync service storing the field untouched.
- §7 is built. `ValidationQuestionScreenshotTests.Eight_small_pngs_a_seven_megabyte_png_and_a_webm_give_the_six_newest_pngs`
  proves the selection of at most six qualifying evidence images, newest first.
  `NotificationScreenshotTests.The_same_notification_and_bytes_name_the_same_attachment`
  and `A_refresh_push_names_the_screenshots_without_uploading_them_again` prove that a
  repeated gate report or a retried exchange names the same attachment ids.
  `ValidationQuestionScreenshotTests.The_question_names_the_screenshots_on_its_draft_and_leaves_the_body_to_the_exchange`
  and `NotificationScreenshotTests.Every_screenshot_is_uploaded_before_the_notification_that_names_it_is_pushed`
  prove that the stage report finishes before any upload.
  `PushNotificationsAttachmentTests.A_notification_naming_a_screenshot_never_uploaded_is_refused_and_the_rest_of_the_batch_is_stored`
  and `A_notification_whose_screenshot_was_stored_with_another_size_or_hash_is_refused`
  prove that the service refuses a missing or mismatched attachment.
  `NotificationScreenshotCardTests.Both_listed_screenshots_show_above_the_handoff`,
  `An_id_the_notification_does_not_list_shows_its_name_and_is_not_fetched` and
  `Bytes_whose_hash_does_not_match_the_list_show_the_file_name` prove the phone's render
  hook. `NotificationExchangeTests.A_questions_screenshot_reaches_the_phone_byte_for_byte`
  proves the whole path against a real sync service. No FCM push has carried one to a
  device yet.
- §8 is built. Its tests are named on the
  [requirements](../../domain/notifications/requirements.md#attaching-images-from-an-agent).
  `NotificationToolsImageTests` refuses a real junction, a real folder symbolic link and a
  real file symbolic link.
  `NotificationScreenshotTests.An_agents_alert_whose_image_folder_became_a_junction_after_the_call_uploads_nothing_from_it_and_still_goes`
  swaps a folder for a junction between the call and the upload.
  `NotificationToolsImageTests.A_path_refused_by_its_text_is_not_allowed_and_never_asks_for_the_checkouts`
  proves that a path refused by its text never reaches the checkouts, the first file system
  read. `McpScopeGateTests.The_question_hook_naming_an_image_is_refused_for_want_of_runs_write`
  proves the second scope over the real endpoint. A worktree read from git metadata also
  counts only when no link lies on its own folder's path
  (`A_paired_worktree_whose_folder_is_a_junction_is_not_allowed`): git metadata, unlike a
  clone folder, is not the person's choice.
- One window of §8 stays open. A folder below a checkout swapped for a symbolic link to a
  network share, between the link check and the open, is followed by the open itself.
  Making that swap takes the symbolic-link privilege and write access to the checkout.

## History

```meta
```

| Date | Change | Why |
| --- | --- | --- |
| 2026-12-24 | §2 clarified: "no viewer keeps a dismiss of its own" is about alerts their owner still pushes. A viewer may hide an open question on itself, and dismiss a stale card, a stale alert included. | A question only its owner answers could not be put away on the phone, and an acknowledgement addressed to a question is rejected. The phone already dismissed a [stale card](../../domain/notifications/requirements.md#requirement-a-stale-card-is-dismissed-on-the-phone-alone) on itself, because nobody would take its acknowledgement. |
| 2026-12-15 | The §2 amendment built. The phone's Dismiss sends a reply with nothing in it through the outbox and the replies route; the owner takes the first, records the device it came from, ignores a later one and rejects one after the alert closed. The owner lists the replies, and re-pushes for presence every ten minutes, while any notification is open, not only a question. Both withdrawn requirements are restored with their tests. | Flow-code run `run-mxp6xsik-hi5rmm`. An acknowledgement waits on the owner as an answer does, so the reply poll and the stamp a phone reads "delivers on wake" from had to cover an open alert. No desktop shows a notification another desktop owns, so Dismiss is the phone's alone. |
| 2026-12-14 | The §2 amendment's build deferred. Its two requirements, "A viewer acknowledges an alert through its owner" and "An alert's actions stay on its owner", leave the notifications requirements chapter; the entry that builds the amendment restores them with their tests. | Neither is built, so neither could name a test at `testing.level` 2. Building the viewer's acknowledgement spans the domain, the owner exchange, the phone's outbox and pager, and another desktop's centre, larger than plan `three-level-spec` entry 28 allowed. The second requirement's one scenario is the phone's Dismiss, so it waits with the first. |
| 2026-12-01 | §8 built. A stored image path is the file's final spelling, and every later read compares it with the real path of the handle it opened. | Flow-code run `run-mx3wgfus-z4ahro`: comparing with a path derived at read time let a swap inside the read pass. |
| 2026-11-30 | §8 added: `notify` and `ask` take images by path, read only from registered checkouts, through no link, under `notify:ask` and `runs:write`; one refused file refuses the call. | Attachments on `notify` had no specification, and any MCP client could otherwise have arbitrary files uploaded. |
| 2026-11-30 | §7 levelled with the build: the owner's centre draws from its own files and other desktops show names; a push answers a change with missing attachments in `AttachmentsMissing`, stores the rest, and the owner uploads again under the same ids. | PR #2108 built it so, and the decision text still described one render hook and a refused push. |
| 2026-11-24 | §2: the owner rejects a reply from a device not paired now before it accepts it, and the notification stays Open. | Plan `zero-trust-auth` final check, PR #1971 (local ADR 0093 §16): a revoked device must not answer, and a paired one still can. |
| 2026-11-18 | §7 added: a notification's images travel as ADR 0087 §9 attachments the owner desktop uploads outside the run gate, listed beside the document and named in the body as `backlog-attachment:<id>`, which the phone's render hook fetches; the blob backstop is their only release. The Personal Validation question carries up to six of the run's evidence screenshots. | The person reviews runs from the phone, where the evidence paths open nothing. |
| 2026-11-05 | §6 added: the owner publishes the repository each notification is about, as an optional field on the document, resolved at push time to its alias or the Brain, and absent when unknown. | The phone's Notifications tab filters by repository, and the phone cannot work the repository out alone. |
| 2026-11-04 | §2 amended: a viewer acknowledges an alert with a reply that holds no choice, text or note, through the same outbox, route and container; the owner takes the first one and records the device. | The phone's swipe pager needs a Dismiss for alerts, and a dismiss kept only on the phone would leave the alert open on every other device. |
| 2026-11-02 | Accepted. | Built on main by PR #1499 and its follow-ups #1537, #1561 and #1601; the owner accepted it at the gate of flow-spec run `run-mvzoobww-d5511o`. |
| 2026-10-26 | §4 amended: the push adds an `origin` value, the notification's "System · Place" cut to 60 characters, sent for a private notification too. | Every notification now says where it came from (`domain.md#origin`), and the tray shows it as the subtitle before the phone has pulled. |
| 2026-10-26 | §5 amended: Bicep declares two hub rules, `sync-send` (Send) and `sync-manage` (Listen, Manage, Send), each into its own container app secret, in place of one Send-only key. | The service registers each phone's installation itself, and a Send-only rule cannot: an installation needs Manage. |
| 2026-10-26 | §4 amended: the Android push is built. Its payload adds kind, severity and state to the id, title and summary; the owner writes them as a push preview on the `NotificationChange` envelope; only a transition pushes; a phone registers through `PUT /api/sync/notifications/push`. | The service never reads the opaque document, and the owner's 10-minute presence re-push must not buzz the phone. |
| 2026-10-22 | Notifications are owned documents on a `notifications` container; Web PubSub and Notification Hubs to FCM only nudge. | A desktop must ask and hear the answer from any device while the sync service keeps scaling to zero. |
| 2026-10-22 | Replies move to their own `notificationReplies` container, and an open notification gets a 90-day backstop expiry. | The plan's transport step asked for two containers, a feed and a mailbox; and §1 says an unpaired owner's notifications expire, which an open one without a TTL never would. |
| 2026-10-22 | §4: the desktop nudge is built — one group per owner, a negotiate route behind the device token, and the poll only while the socket is down. Aspire runs without a hub. | The plan's desktop-nudge step built it, and a poll that keeps running beside an open socket would wake the sync service every two minutes for nothing. |
