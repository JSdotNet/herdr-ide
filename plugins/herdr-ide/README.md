# herdr-ide

The herdr IDE: the Backlog layout and mods for the herdr desktop app, the `start-claude.ps1`
launcher, the [pull-request hook](#pull-requests) and four skills,
[`pr-walkthrough`](#pr-walkthrough), [`pr-review`](#pr-review),
[`project-manager`](#a-project-manager-skill) and [`scout`](#a-scout-skill). Install it under herdr only. It needs no other plugin. The two that add to it live in
[JSdotNet/Backlog](https://github.com/JSdotNet/Backlog):

| Beside it | Adds to the IDE |
| --- | --- |
| [`backlog-herdr`](https://github.com/JSdotNet/Backlog/blob/main/plugins/backlog-herdr/README.md) | the Orchestrator row of [Agents](#agents) and, in [Projects](#projects), a larger project manager per repository than [the IDE's own](#a-project-manager-skill) |
| [`backlog-tools`](https://github.com/JSdotNet/Backlog/blob/main/plugins/backlog-tools/README.md) | the tend-brain and Goal tracker rows of [Agents](#agents) |

A row shows while its skill is found in the Claude folder it would start under, or was
named by the person, or while its agent runs, and [which skill that is](#skills) is a setting. The two review skills shape their reply per this plugin's own `resources/review-reply.md`. A
mod still reads a repository's `.devbook/backlog-tools.json`, a file and not the plugin.

`docs/rehearsal.md` records how herdr behaves on Windows when it drives a Claude Code session,
and `docs/herdr-reference/` the command list and API schema of the herdr versions it was
measured against. A "local ADR" cited here is one of Backlog's, in
[its `.devbook/architecture/adr/`](https://github.com/JSdotNet/Backlog/tree/main/.devbook/architecture/adr).

The plugin ships both manifests: `.claude-plugin/plugin.json` for Claude Code and
`.github/plugin/plugin.json` for GitHub Copilot, which lists the skills only — the hook is Claude
Code's. Up to 0.60.1 all of this was part of `backlog-herdr`; [Install](#install) says how a machine
moves over.

## A mod's grant on Backlog's listener

A herdr mod reaches the Backlog app's MCP listener with `fetch`, under one grant of its own:
**Herdr mods**, scope `herdr:mods` (local ADR 0093 §11). The app makes it on its first start, the
way it makes its Backlog delivery, Question hook, Telemetry and Manager grants, so the person
allows nothing and `install-herdr.ps1` has no grant step. Revoking it on the Agents card cuts
every mod off at once; the app never makes it again. Only the app gives `herdr:mods`: the Agents
card draws it locked, and no agent can ask for it or be granted it.

| The grant may | Through |
| --- | --- |
| Read entries. The mods call `read_item` alone | `find_item`, `read_item`, `list_entries` |
| Read plans and their progress: the Queue alone. The Plan tab and Projects read [the plan file](#the-plan-file); mods installed before 0.63.0 still ask | `get_plan_items`, `get_planned_work` and its alias `get_roadmap` |
| Read goals. No mod calls it | `list_goals` |
| Read the session queue and the answers waiting delivery | `list_session_requests`, `list_deliveries` |
| Read session states | `list_sessions` |
| Read delivery runs and their stages. No mod calls them: they read [the run files](#the-run-files); mods installed before 0.58.0 still do | `list_runs`, `get_run` |
| Read devbook chapters, their notes and a record's workflow state. No mod calls them: the Devbook tab reads git and [its own notes](#chapter-notes); mods installed before 0.59.0 still do | `devbook_list_contexts`, `devbook_list_chapters`, `devbook_read_chapter`, `devbook_list_notes`, `list_annotations`, `devbook_get_state` |
| Read the needs-you list | `list_needs_you`: the open questions |
| Read Backlog's repositories: owner/name, alias, clone folder, archived — never a token. No mod calls it: they read [the IDE's own list](#repositories); mods installed before 0.55.0 still do | `list_repositories` |
| Answer a question | `answer_question`, as this desktop |
| Start a session for a prompt entry. No mod calls it | `start_session` |
| Post a Devbook note. No mod calls it since 0.59.0 | `devbook_post_note` |
| Pause or resume dispatching | `set_dispatch_paused` |
| Read Backlog's limits on the agents: today's budget, the kill switch, the paused repositories. No mod calls it since 0.62.0: the top bar reads the IDE's own [pickup quotas](#pickup-quotas); mods installed before 0.62.0 still do | `get_agent_limits` |
| Stop or release every orchestrating agent. No mod calls it since 0.62.0: Stop all is the IDE's own; mods installed before 0.62.0 still do | `set_kill_switch` |
| Resume a repository paused after failed sessions | `resume_repository` |
| Note a changed line for a session | `POST /change-notes`, for a Changes mod older than 0.54.0; no mod here calls it |

`devbook_list_contexts`, `devbook_list_chapters` and `devbook_read_chapter` need a Backlog app newer
than v0.1.172: an older one refuses them as `served under no scope`, so Backlog's `project-manager` skill
reads no arc42 chapter until the app updates. The Devbook tab calls Backlog for nothing.

Every other tool, every route but `/mcp` and `/change-notes`, and `request_access` answer 403.
`/change-notes` admits `herdr:mods` alone.

This list is one of the five things `tests/backlog-contract.test.mjs` holds against Backlog's source:

- every tool a mod calls, and every tool `sources-settings.js` gives a kind, is on the grant's list
  in `src/App/Backlog.Channel.Mcp/McpModAccess.cs`;
- the `run-stages` fence language and its no-evidence words in `mods/backlog-notify/stages.js` are
  the ones `RunStagesFence.cs` and `ValidationQuestions.cs` write;
- what `backlog-herdr`'s `write-plan-file.mjs` writes is what [the plan file](#the-plan-file)'s
  reader reads;
- `backlog-herdr`'s copies of files whose original is here are not behind: its two
  `agent-settings.mjs`, and the `start-claude.ps1` and `change-notes.js` its tests read;
- the Factory tab's `built-in-lanes.js` are the lanes Backlog copied, while both name the same
  `delivery` release.

The test reads Backlog from `BACKLOG_SOURCE`, a Backlog checkout, and skips with it unset; with it
set, a Backlog file that is gone fails. `.github/workflows/backlog-contract.yml` runs it against
Backlog's `main` every Monday and by hand, never on a pull request.
Everything else the plugin once copied from Backlog — its theme, its texts, the always-protected
paths, its devbook test corpus — it owns and follows no Backlog file.

**Obtaining a token.** The grant's id is a label, not a secret, recorded in the app's
`settings.json` — `%LOCALAPPDATA%\Backlog\settings.json`, `Backlog.Debug` for a Debug build —
as `mcpServer.grants.herdrMods`, beside the listener's `mcpServer.port` (5757 when unset). A mod
reads both with `fs/promises` and asks the token broker through the headers helper the app
installs beside that file. A sketch, in herdr's `fs/promises` and `exec` as its `herdr.d.ts`
types them; check the exact shapes there:

```js
import * as fs from "fs/promises";

const home = localAppData + "/Backlog"; // Backlog.Debug, and "--debug" below, for a Debug build
const settings = JSON.parse(await fs.readFile(`${home}/settings.json`, "utf8"));
const grant = settings.mcpServer.grants.herdrMods;
const port = settings.mcpServer.port ?? 5757;

const out = await exec("node", [`${home}/hooks/backlog-mcp-headers.mjs`, "--grant", grant]);
const headers = JSON.parse(out.stdout); // { "Authorization": "Bearer …" }, valid 15 minutes
```

**Storing it.** Keep the token in the mod's memory only, never in `localStorage`, shared state
or a file. Fetch a new one before 15 minutes are up and after any 401. Nothing else needs
storing: the grant id stays in `settings.json`, where the app keeps it.

**Calling.** The listener is stateless MCP over HTTP on loopback; a mod's `fetch` sends no
browser `Origin`, which the listener accepts. One call is one JSON-RPC request:

```js
const reply = await fetch(`http://127.0.0.1:${port}/mcp`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "list_session_requests", arguments: {} } }),
});
```

Every mod calls through one client, `sources.js`, and each tool it may call belongs to one of four
kinds of data (`sources-settings.js`). The originals are in `mods/backlog-area`; the five mods that
call Backlog carry copies.

| Kind | Tools |
| --- | --- |
| `questions` | `list_needs_you`, `answer_question` |
| `entries` | `read_item`, `get_plan_items` |
| `queue` | `list_session_requests`, `list_deliveries`, `set_dispatch_paused`, `resume_repository` |
| `sessions` | `list_sessions` |

A kind is `backlog` or `off`. The person's choices are in `<herdr app home>/backlog/sources.json`,
`{ "sources": { "<kind>": "backlog" | "off" } }`, beside [the skills](#skills), and always win. A kind the file does not choose is
on where Backlog is set up and off where it is not; that starting value is never written to the file.
A call to a tool whose kind is off ends in `SourceOff` before a token is read or anything is sent. The
file is read, and Backlog looked for, when a mod starts and again when the shared value
`backlog.sources`, `{ at }`, carries a new stamp.

**When the file cannot be read,** a mod reads it again at its next tick, at least 2 seconds later, until a
read succeeds. While it was never read, nobody knows what is off: no call is sent for any kind, the panes
stay as empty as with the kind off, and pressing Approve says to try again where the answer would go to
Backlog. After an earlier good read the last choices stand until the retry. A file that is not there is no
failed read: it chooses nothing, at once.

A mod asks which kinds are on at every tick, so a change shows within seconds and needs no restart. A
read still under way when its kind goes off is dropped. The sections on [the chat](#the-chat),
[the Delivery tab](#the-delivery-tab), [the Backlog layout](#the-backlog-layout) (the Queue),
[the top bar](#the-top-bar) and [needs you](#needs-you) say what each loses. Projects and
the Plan tab read [the plan file](#the-plan-file), so they lose nothing.

Backlog is set up when `settings.json` exists in `%LOCALAPPDATA%\Backlog` or
`%LOCALAPPDATA%\Backlog.Debug`; the app writes it on its first start. Only its existence counts: with
the app closed, the grant missing or revoked, or the file half written, Backlog is still set up and the
panes say what is wrong. A check that fails counts as set up too (`backlog-set-up.js`, which Agents,
Projects and the Activity pane also carry; they call Backlog for nothing). Open in Backlog in the Delivery tab
belongs to no kind: it looks for the grant itself.

herdr's `fetch` has no time limit, so `sources.js` gives each call 30
seconds (`answer-in-time.js`), counted by the view's `cx.sleep`. A read that runs out is read again at the next poll.
A call that changes something is never sent again: its error says that it may have arrived.

## pr-walkthrough

`skills/pr-walkthrough` walks the person through a teammate's pull request before they review it:
what changed and why, as three to seven ordered steps tied to files and lines, talked through in
chat one step at a time. It is user-invoked (`/herdr-ide:pr-walkthrough <pull request>`),
explains and never judges, posts nothing to GitHub, and never checks out, edits or runs the branch,
so it changes no repository.

`assets/walkthrough.mjs <command> <pull request>` does every read and write; the skill names only
its commands, and a bare number means the checkout's `origin`, read with git, not gh:

| Command | Does |
| --- | --- |
| `read` | the title, description, commits, closed issues, `head`, each changed file's hunks, and whether a walkthrough is saved for `head` |
| `diff [path]` | the diff, put together from the pull request's file list, so it also works past the 300 files GitHub's diff endpoint refuses; a binary or too large file says it has no patch |
| `issues` | the closed issues with their comments, the conversation, the reviews with a body and each line thread with `resolved`, `outdated` and its comments |
| `file <path>` | one file at `head`, its lines numbered, from the contents API |
| `save @<file>` | checks every step's lines lie in one hunk and every hunk is in a step or `rest`, then stores the walkthrough |
| `show <step>` | one saved step with its diff lines |
| `remark @<file>` | checks and appends a remark, `from` `"person"` (the default) or `"review"`, for the `pr-review` skill's own |
| `review @<file>` | checks a [`pr-review`](#pr-review) run's remarks, each on a line of the diff, replaces that skill's undecided remarks with them, keeps every decided one, every one the person edited and every remark of the person, records the run at `head`, and answers how many undecided remarks of each kind wait |

Every gh call goes through `runGh` in its copy of `github-accounts.mjs`, as the
[account chosen for the repository](#github-account-per-repository), and only reads: `pr view`,
`issue view`, `api` GETs and one GraphQL query for the line threads, since only GraphQL says whether
a thread is resolved. The skill writes its own files, the scratch file `save`, `remark` or `review`
reads, in `backlog-herdr-review` under the system temp folder. The script stores, outside every repository, where the herdr
tabs read them:

```text
<herdr app home>/backlog/reviews/<owner>__<name>/<number>/   lower case; the app home is $HERDR_APP_HOME, else ~/.config/herdr-app
  walkthrough.json   { repository, number, head, writtenAt, gist, steps, rest }
  remarks.json       [{ id, head, from, decision: null | "approved" | "rejected", kind, file, line, side, text, drafted?, editedAt?, posted?: { id, url, at } }]
  review.json        { repository, number, head, ranAt, remarks }   the last pr-review run, written also when it found nothing
```

Each file is written beside and renamed, so a tab that polls never reads half of one.
`remarks.json` is changed only through `assets/remarks-store.mjs`, which takes the file's lock
(`remarks.json.lock`, created only when none is there), reads the file again, applies the change to
what it read, writes and lets go. A lock older than 15 seconds is taken over by one writer at a
time, under the guard `remarks.json.lock.takeover`. A guard left behind blocks every takeover, and
with it every change, until it is ten times that old; it may be deleted by hand. The
[Remarks tab](#the-remarks-tab) changes it through a byte-for-byte copy of that module, so a remark
the session saves while the person decides one is kept. A change can be lost in two cases only: a
writer that holds the lock longer than 15 seconds is taken for dead, and three writers meeting at
the instant a left takeover guard is cleared beside a left lock. The walk
and its primer idea are adapted from two MIT-licensed skills; `NOTICE` names them, and no code was
taken from either. `tests/pr-walkthrough.test.mjs` holds the checks, the commands against a stand-in
gh and the storage folder.

## pr-review

`skills/pr-review` reviews a teammate's pull request and drafts the remarks for the person to
decide in the Remarks tab. It is user-invoked (`/herdr-ide:pr-review <pull request>`), posts
nothing to GitHub, and never checks out, edits or runs the branch, so it is no flow and never meets
the delivery gate. It reads through [`pr-walkthrough`](#pr-walkthrough)'s `walkthrough.mjs`, as the
same account, and saves with its `review` command.

It reads the changed files whole at the head commit with their callers and the repository's own
`AGENTS.md`, `CLAUDE.md` and decision records, and looks, in order, for wrong behaviour and missed
edge cases, broken contracts, security problems, broken repository rules, and tests that no longer
prove what they should; style only under a repository rule the remark names. It skips only what a
comment or an unresolved line thread already says, checks each remark once more against the code, and drops one that cannot
name what goes wrong. Each remark is a Problem, Question or Suggestion on a line of the diff, in one
to three sentences, saved `from: "review"` and undecided, most serious first. A rerun replaces the
skill's own undecided remarks; decided ones and the person's stay. A rerun drafts nothing on the
file, line and side of an undecided remark the person edited: their words stand for it. The match
is on the file, line and side alone, whatever the head: another finding that lands on the same
place after the head moved is dropped as well, and one edited whole-file remark holds back every
later whole-file draft on that file (`mergeReview` in `assets/remarks-store.mjs`, held by
`mods/backlog-reviews/remarks.test.mjs`). `review.json` records each run
and its head commit, an empty one too, and `read` answers `reviewed`: `none`, `current` or
`outdated`.

## A project manager skill

`skills/project-manager` is the IDE's own project manager, for a person without Backlog. It watches
one repository and reports; it decides nothing. Backlog's
[project manager](https://github.com/JSdotNet/Backlog/blob/main/plugins/backlog-herdr/README.md#the-project-manager)
is the larger one, which also answers questions and decides gates. Start it in a Claude Code session in
the repository's clone folder, or from the [Projects](#projects) menu, which starts it where Backlog is
not set up, or once it is chosen in [Sources](#skills):

```text
/loop /herdr-ide:project-manager <owner/name>
```

Without a name it takes the folder's `origin`, and without an interval it looks every 30 minutes. Each
round reports in at most five lines, and in one when nothing changed:

- the sessions that wait on the person, stopped on an error included, with what herdr says they wait on;
- the sessions that may be stuck: their turn is under way, and their transcript, their sub-agents'
  included, was silent for 30 minutes;
- the open pull requests, with their failing or pending checks and conflicts by name;
- a suggested merge order for the ready ones: no draft, no conflict and no check failing or pending.
  Those that change the same files come last. A pull request without any check counts as ready.

`assets/look.mjs <owner/name>` does every read of a round and prints JSON. It writes no file and runs
only `hc ls`, `hc get`, `git rev-parse`, `git remote get-url`, `gh auth token`, `gh pr list` and
`gh pr view`, the last three as [the account chosen for the repository](#github-account-per-repository).
What it concludes is in `assets/decide.mjs`. A missing `hc`, `git`, `gh` or GitHub login is named, and
the rest is still read. Sessions are those the Projects menu lists, less a project manager or a scout without its
label, which that menu does list: long-running agents, review sessions and its own tab are left out. An agent without its label is known by its `/loop` of a starting skill or
one [set](#skills) in `<herdr app home>/backlog/sources.json`, by the rule the Projects menu and the Activity pane use too
(`mods/backlog-projects/loop-skill.js`). A folder belongs to the repository its
`origin` names, or without one to the repository named like the folder. `tests/project-manager.test.mjs`
fails on any other command and on any file written.

It never answers a session, starts or stops one, writes to GitHub, or changes a file or branch. The one
thing it changes is a [note](#chapter-notes) the person left on its own session: it answers the note and
resolves it when the repository's files settle it, and leaves it open otherwise.

### Replacing it

Another skill can take its place, named in [Sources](#skills). It gets this from herdr, and must do this:

| Part | Contract |
| --- | --- |
| Start | It runs as `/loop /<skill> <owner/name>` in the repository's clone folder, does one round per turn and sets its own pace. It gets nothing else from herdr. |
| Being found | By the label `backlog.agent=project-manager` that the Projects mod sets on its terminal, never by the skill's name. |
| Heartbeat | It writes to `<herdr app home>/backlog/project-manager/checked-in/` only when it really decides gates, as Backlog's does. Backlog then leaves the repository's gates and sessions to it. This plugin's own skill never writes there, so gates go to the person. |
| Notes | It handles the notes left on its own session: a typed line that opens *A review note waits on* and names the commands that read and resolve the note. |
| Stop all | It does nothing while `stopAll` is `true` in `<herdr app home>/backlog/quotas.json` ([Pickup quotas](#pickup-quotas)). A missing or unreadable file stops nothing. |

## A scout skill

`skills/scout` looks for improvements in one repository and suggests them; it builds none
([ADR 0007](../../.devbook/architecture/adr/0007-backlog-as-a-setting.md)). Turn on its **Scout**
switch in [Repositories](#repositories) and press Start on the Scout row in [Projects](#projects), which also
[holds it to reading](#a-scout-held-to-reading). Or start it in a Claude Code session in the repository's clone
folder, where neither the switch nor the hold applies:

```text
/loop /herdr-ide:scout <owner/name>
```

Without a name it takes the folder's `origin`, and without an interval it looks every 60 minutes. A round in
which no source has anything new gives one line. Any other round reports at most three new suggestions, each
with its number and its evidence, and takes these answers, typed into its session or pressed in
[the Scout tab](#the-scout-tab):

| Answer | What it does |
| --- | --- |
| `later <n>` | Puts the suggestion off. It comes back once there is newer evidence |
| `drop <n> <reason>` | Drops it. It comes back only once its evidence has doubled, and the report then says so |
| `shape <n>` | Starts [a Shaping session](#from-a-suggestion-to-a-shaping-session) that works the suggestion out. Nothing else leads from a suggestion to work |

One of the three may be [a request for data it lacks](#when-the-scout-cannot-tell), which takes the same answers.

It never quotes a prompt: a request found in three separate sessions is named by its subject and the count. It
never writes to GitHub, changes a file or branch, or answers or stops a session, and it starts one only for
`shape <n>`. It handles a
[note](#chapter-notes) left on its own session as [the project manager](#a-project-manager-skill) does, and
does nothing while [Stop all](#pickup-quotas) is on.

### What the scout reads

`node skills/scout/assets/scout.mjs look <owner/name>` does every read of a round. It prints JSON and writes no
file. It reads the last 90 days:

| Source | What it takes |
| --- | --- |
| Issues | The open ones, however old, and those closed since |
| Pull requests | The newest 200 merged into the default branch, with their files. A plan's change counts once, when the plan's branch lands |
| CI | The last 200 workflow runs |
| Claude sessions | Calls and failed calls per tool, sub-agents' included, from every Claude folder of [the accounts](#agents). No text of a call is passed on |
| Prompts | The newest 200 the person typed, each cut at 300 characters, from the Claude folder it runs under alone |
| Token use | The repository's rows of Agent Usage's history, as support only |
| Recorded errors | [The error reporter](#error-reports)'s index, for JSdotNet/herdr-ide alone |
| Opened tool panes | [The usage counts](#counting-opened-tool-panes), for JSdotNet/herdr-ide alone |
| The repository's own data | [The files its `.devbook/scout.json` names](#the-repositorys-own-data) |

`candidates` holds what it concludes, each with a stable `key`, its `occurrences`, its `evidence` and `latest`,
when the newest occurrence was. One [already suggested](#what-the-scout-remembers) is left out until it may come back:

| Kind | A candidate when |
| --- | --- |
| `issue` | It is open |
| `folder` | Three merged fixes touch it, and its share of fixes is at least 1.5 times the repository's. A parent that rests on the same fixes is left out |
| `workflow` | It failed three times. The newest five runs are named |
| `tool` | The same kind of call failed in three sessions. The newest five are named. A shell call's kind is the program that decided how the command ended, such as `git push` |
| `error` | It was recorded three times |
| `insight` | A candidate waits on [a question the scout cannot answer](#when-the-scout-cannot-tell) |
| `data` | Data was collected for 30 days and supported no suggestion |

A fix is a title that opens with `fix`, or the label `bug`. Requests the person repeats are not counted:
the prompts are passed on for the skill to judge. `suggested` holds what it suggested before, so that it does not
say the same under another key.

- `state` changes only when a source has something new. A successful tool call and token use are not
  new, and the scout's own session is left out. A source that cannot be read changes it too.
- `problems` names a missing or failing `gh`, `git`, GitHub login, Claude folder, transcript, memory or
  source of `.devbook/scout.json`. What GitHub would have given is `null`, and the rest is still read. Without the memory `candidates` is `null`,
  because nothing then tells what the person dropped.
- While [Stop all](#pickup-quotas) is on it prints `stopAll: true` and reads nothing else.

It runs only `git rev-parse`, `git remote get-url`, `gh auth token`, `gh repo view`, `gh issue list`,
`gh pr list`, `gh run list` and a `gh api` read of a pull request's files, the `gh` ones as
[the account chosen for the repository](#github-account-per-repository).
`tests/scout.test.mjs` fails on any other command and on any file `look` writes. It reads every transcript of the
90 days each time: 6 seconds for 0.3 GB, about 50 for a repository with 18 GB.

### When the scout cannot tell

Some candidates turn on a question that no source may answer. `QUESTIONS` in `skills/scout/assets/scout-questions.mjs`
is the fixed list, each with its source and the kind of candidate it decides. It holds one so far:

| | |
| --- | --- |
| Question | Which tool panes does the person open? |
| Decides | Whether to improve a tool pane, or to simplify or remove it: a `folder` candidate in the mod of a tool pane |
| Source | [The usage counts](#counting-opened-tool-panes), for JSdotNet/herdr-ide alone |

```text
candidate in a tool pane's mod
  ├─ 7 days hold counts ──► a candidate, with how often its pane was opened
  └─ fewer ──────────────► it waits, and one request for insight takes its place
                              └─ the counts arrive ──► the request closes, the candidate returns
```

- A request names the question, the decision that depends on it, the least data that answers it, and what is never
  recorded. Where a switch collects that data already, it names the switch and proposes no feature. Else it
  proposes the smallest feature that would.
- A repository has one open request at a time; one being shaped is still open. `save` refuses a second.
- `waiting` lists the candidates that wait. One goes on waiting when the person drops the request.
- `answered` lists the requests whose data arrived. `close <owner/name>` closes them, after it has looked for itself.
- Counts older than 90 days do not answer. Once they are gone the question is open again, and so is the request.
- Counts of at least 7 days, the first of them 30 days ago, that led to no suggestion about a tool pane since then
  lead to one suggestion to stop counting. It comes only while the switch is on. `later` puts it off for at least
  30 days, and `drop` for good.

`tests/scout-insight.test.mjs` holds these rules.

### The repository's own data

A repository can name files with usage data of its own in `.devbook/scout.json`. `look` reads it from the working
tree of the clone: the one kept for the repository in [Repositories](#repositories), else the one the scout runs in.

```json
{ "version": 1, "sources": [{ "id": "exports", "file": "logs/usage.jsonl", "question": "Which export formats are used?" }] }
```

| Field | Rule |
| --- | --- |
| `version` | 1 |
| `sources` | At most 10 |
| `id` | Its own, of lower-case letters, digits and hyphens, at most 40 |
| `file` | A `.json` or `.jsonl` file, as a path inside the clone. An absolute path, one that leaves the clone and one that passes through a link out of it are refused. So is `.devbook/scout.json` itself behind such a link |
| `question` | What the data answers |

It names files only. Any other field is ignored, so a repository cannot make the scout run something.

- A row is a line of a `.jsonl` file, or an object in the list a `.json` file holds; a lone object is one row. Of a
  larger file only the newest 1 MB, its end, is read.
- `repositoryData` holds, per source, the number of `rows` and per field how often each value occurs: the 20 most
  frequent values, with `distinct` for how many there are, of at most 30 fields. A value is cut at 80 characters. A
  nested object or list is left out.
- Those values go to Claude. Name no file that holds what it should not read.
- The scout uses the counts to support a suggestion, never as one by themselves.
- A file that was written again counts as news for `state` at most once a day.
- A source that is refused, cannot be read or holds no row is named in `problems`, and the others are still read.
  `repositoryData` is `[]` without the file, and `null` when the file cannot be used or no clone is known.

`tests/scout-data.test.mjs` holds these rules.

### What the scout remembers

Its suggestions and the answers to them are in `<herdr app home>/backlog/scout/<owner>__<name>.json`. Only
`scout.mjs` writes that file, whole and by rename, one run at a time:

| Command | What it does |
| --- | --- |
| `save <owner/name> @<file>` | Stores a round's suggestions, at most three, and answers for each its number and whether it is `new`, `returned` or `known` |
| `later <owner/name> <n>` | Stores that the person put it off |
| `drop <owner/name> <n> [@<file with the reason>]` | Stores that the person dropped it |
| `shape <owner/name> <n>` | Starts [its Shaping session](#from-a-suggestion-to-a-shaping-session) and stores that session's id |
| `close <owner/name>` | Closes the [requests for insight](#when-the-scout-cannot-tell) whose data arrived |
| `list <owner/name>` | Prints all of them |

- A suggestion is known by its candidate's `key`, and keeps its number for good. Nothing is removed from the
  file, so no number is given twice.
- An open suggestion, or one being shaped, is not made again. What counts as newer or doubled is measured against the evidence it was
  last reported with.
- An open issue counts as one occurrence, so a dropped one never comes back.
- A candidate the scout looked at and did not suggest is not stored: a later round, or a new session, may still
  suggest it.
- A suggestion keeps at most five links to the issue, pull requests or runs that show it.
- The `version` in the file is 1. A file of a newer version, or one that cannot be read, is never written over:
  the command says why, and the scout suggests nothing until it is repaired.

`memory-file.mjs` says what the file holds. [The Scout tab](#the-scout-tab) reads it by a copy of that module.
`tests/scout-memory.test.mjs` holds these rules.

### From a suggestion to a Shaping session

`scout.mjs shape <owner/name> <n>` runs only for the line `shape <n>` in the scout's session, typed by the person or by
**Shape** in [the Scout tab](#the-scout-tab):

1. It writes a brief to `<herdr app home>/backlog/scout/briefs/<owner>__<name>-<n>.md`: the title, the evidence
   with its count and links, and what is unknown. It quotes no prompt, and marks what may come from GitHub as data.
2. It opens a tab in the open window with `herdr-app do tab.new`, focused and named `ARTIFACT: <title>`, so that
   [Shaping](#shaping) lists it. Its folder is the clone kept for the repository in [Repositories](#repositories),
   else the clone the scout runs in.
3. The tab runs `bin/start-claude.ps1` on a conversation of its own, with the [launch profile](#launch-settings) and
   [account](#accounts) of the repository's project manager. It is not marked as unattended, so a pull request
   from it waits for the person.
4. It labels the terminal `claude.session=<id>`, never `backlog.agent`.

The first message is fixed text and the brief's path, because it passes through a command line. The session
works the suggestion out in a private artifact, puts every open question to the person, changes no file, branch,
issue or pull request, and stops. It then names `/devbook:plan-write` as what the person can run next. That
command comes with the devbook plugin.

| When | What `shape` does |
| --- | --- |
| Its session has an open tab | Starts none and names that tab |
| It was shaped, and no open tab carries its session | Starts none, and says how to resume that conversation. After `later <n>` a new one can start |
| No tab opened, for instance because no herdr window is open | Leaves the suggestion as it was and says why |

`tests/scout-shape.test.mjs` holds these rules.

### A scout held to reading

`bin/start-claude.ps1 --backlog-scout`, as [Projects](#projects) starts it, gives a scout that cannot build, whatever its model concludes. The flag
sets `BACKLOG_SCOUT=1` for Claude and stays in the resume command. `hooks/review-policy.mjs`, the hook that holds a
[review session](#held-read-only), then denies every call but these, and never asks:

| Tool | What a held scout may do |
| --- | --- |
| Read, Grep, Glob, Skill, AskUserQuestion, ToolSearch, ScheduleWakeup | Everything |
| Write | A `.json`, `.md` or `.txt` file by a plain name, directly in `backlog-herdr-scout` under the system temp folder and outside the clone |
| Bash, PowerShell | One command, alone: this plugin's `scout.mjs` by its absolute path with [one of its commands](#what-the-scout-remembers) or `look`, or the `read` or `resolve` of a [note](#chapter-notes) with `change-notes.mjs` of herdr's app home |

`git`, `gh`, Edit, sub-agents, the web and MCP tools are denied, and so is a tool added later. The limits:

- **A scout you start by hand with `/loop` carries no mark.** Only the text of the skill holds that one.
- Give a held scout's `/loop` no interval: an interval needs `CronCreate`, which is denied. The scout then schedules its own rounds.
- The hook lets `shape <n>` through at any time. That only the person asks for it is the skill's text.
- With an app home other than `~/.config/herdr-app`, a note is refused unless `HERDR_APP_HOME` is set in the scout's terminal.
- What the hook does when it fails, and on an older Claude Code, is as for a [review session](#held-read-only).

`tests/review-policy.test.mjs` holds the lists and `tests/start-claude.test.mjs` the flag.
`tests/safety-rules.test.mjs` proves that the first fails once the rule is switched off.

### Replacing the scout

Another skill can take its place. herdr cannot check that it keeps this:

| Part | Contract |
| --- | --- |
| Start | It runs as `/loop /<skill> <owner/name>` in the repository's clone folder, does one round per turn and sets its own pace. Started from [Projects](#projects) it is [held to reading](#a-scout-held-to-reading) too, so its shell runs only this plugin's `scout.mjs` and the note commands. It gets nothing else from herdr. |
| Suggestions | It suggests and never builds. It changes no file, branch or session, and writes nothing to GitHub. It starts a session only for `shape <n>`, typed by the person, and that session only works the suggestion out. |
| Prompts | It never quotes a prompt the person typed. |
| Memory | It keeps what it remembers under `<herdr app home>/backlog/scout/`. It writes `<owner>__<name>.json` there only in the form above, or keeps its own under another name. [The Scout tab](#the-scout-tab) shows only the first, and types `shape <n>`, `later <n>` and `drop <n> <reason>`. |
| Notes | It handles the notes left on its own session: a typed line that opens *A review note waits on* and names the commands that read and resolve the note. |
| Stop all | It does nothing while `stopAll` is `true` in `<herdr app home>/backlog/quotas.json` ([Pickup quotas](#pickup-quotas)). A missing or unreadable file stops nothing. |

Name the replacement for the Scout job under [Skills](#skills).

## Install

Under herdr, inside a Claude Code session:

```
/plugin marketplace add JSdotNet/herdr-ide
/plugin install herdr-ide@jsdotnet-herdr
```

Not in Claude Desktop: there, install `backlog-desktop`. Where Claude Desktop and herdr share
`~/.claude/settings.json`, leave `herdr-ide` and `backlog-herdr` off at user scope — enable only
`backlog-tools` and `backlog-desktop` there. Every herdr start goes through `start-claude.ps1`
([Claude after a reboot](#claude-after-a-reboot)), which hands Claude a `--settings` overlay whose
`enabledPlugins` turns `herdr-ide@jsdotnet-herdr` on, `backlog-desktop@jsdotnet-backlog` and
`herdr-ide@jsdotnet-backlog`, the id this plugin had before, off, and
`backlog-herdr@jsdotnet-backlog` on where the Claude folder it starts under has it installed, so each
host loads only its own plugins and an old copy never loads beside the new one. A `claude` started in a herdr tab without the launcher loads what
the user scope enables.

**From `herdr-ide@jsdotnet-backlog`.** Up to 0.76.0 the plugin installed from Backlog's marketplace. In
each Claude folder herdr starts sessions under:

1. `claude plugin marketplace add JSdotNet/herdr-ide`.
2. Where `backlog-herdr` is installed, update it first, to a version that depends on
   `herdr-ide@jsdotnet-herdr`: `claude plugin marketplace update jsdotnet-backlog`, then
   `claude plugin update backlog-herdr@jsdotnet-backlog`. 0.68.0 is the first that does; an older one
   depends on the old id and stops loading without it, so go on only once 0.68.0 or newer is in.
3. `claude plugin install herdr-ide@jsdotnet-herdr`.
4. `claude plugin uninstall herdr-ide@jsdotnet-backlog`.
5. Once, from the installed `herdr-ide` folder: `node scripts/install-mods.mjs`.
6. Restart the Claude sessions started before step 5.

Finish step 2 in every folder before step 3 in any, and step 4 in every folder before step 5: the launcher step 5 copies turns the old id off
in all of them, so a folder without the new one starts sessions with no pull-request hook, and with
`backlog-herdr` older than 0.68.0 not loading. The Agents tab does not warn of it: its missing-plugin warning
takes either id.

Until step 5 the launcher already in herdr's app home turns on the old id alone: with the new one off
at user scope, a session it starts after step 4 has no pull-request hook, and the Reviews mod starts
no review. The plugin's name, commands, mods, labels and files under herdr's app home are the same
under both ids, so settings and running sessions carry over.

**From `backlog-herdr` 0.60.1 or older**, which held the IDE itself, the steps are the same without
step 4. To keep the IDE alone, uninstall `backlog-herdr` in place of updating it. The old mods look
for a newer `backlog-herdr`, so their Mods tab cannot make step 5; the new ones offer the next update
themselves.

## What backlog-herdr counts on

`backlog-herdr` lives in JSdotNet/Backlog and starts its sessions through this plugin. A change to one
of these needs a change there too:

| It counts on | For |
| --- | --- |
| The launcher at `<herdr app home>/bin/start-claude.ps1`, with its `# accepts:` lines | every session it starts; the lines say which of the launcher's own options the installed one takes ([Claude after a reboot](#claude-after-a-reboot)) |
| `<herdr app home>/backlog/agent-settings.json` | the folder, permission mode and account of a start, read by a copy of `mods/backlog-agents/agent-settings.js` ([Launch settings](#launch-settings)) |
| `<herdr app home>/backlog/quotas.json` | the limits its orchestrator and project managers keep to ([Pickup quotas](#pickup-quotas)) |
| `<herdr app home>/backlog/plans/<tag>.json` | the plan its `execute-plan` writes for the IDE ([The plan file](#the-plan-file)) |
| The line `mods/backlog-changes/change-notes.js` types into a session, which opens *A review note waits on* | its project manager answers the note by it ([Chapter notes](#chapter-notes)) |
| The terminal labels `backlog.agent`, `backlog.entry`, `backlog.repository`, `backlog.request` and `claude.session` | both sides set and read them, to find a session and what it works on |

## Pinned mods and layouts

`mods.lock.json` lists every herdr mod and layout the Backlog IDE window uses, and the files beside
them, each pinned so an upstream change never lands unseen. herdr has no mod installer:
`scripts/install-mods.mjs` reads this file, copies each entry into the herdr app home
(`$HERDR_APP_HOME`, else `~/.config/herdr-app`), replacing only what the file names, runs
`herdr-app check` on every mod, and stamps the version it installed in
`<herdr app home>/backlog/mods-version.json`. The person's `install-herdr.ps1` copies the same way;
the [Backlog settings dialog's Mods tab](#mods-update) runs the script when the installed plugin is newer.
Adding or moving a pin is a change to this file.

```
node <plugin folder>/scripts/install-mods.mjs [--plugin <folder>] [--home <herdr app home>] [--herdr-app <path>|none] [--json]
```

A mod's folder is made to match its source: every file written, then the files its source no
longer has removed, inside that folder only; `backlog-area` goes last, since it hosts the dialog.
A `github:` entry is fetched at its pinned commit with `git`. The stamp is written only when every
copy and check passed, so a failed run leaves the update on offer; the script exits 1 then. A mod
that fails its check is already copied and live by then — herdr keeps its old build running while
a new one fails to load — so read the check's output before running the update again.

The file is a JSON list. Each entry:

| Field | Holds |
| --- | --- |
| `kind` | `mod` (a folder, installed as `mods/<name>/`), `layout` (a `.json` file, installed as `layouts/<name>.json`) or `file` (one file, installed as `bin/<name>`) |
| `name` | the folder or file name it is installed under — a plain name, unique per kind |
| `source` | `github:<owner>/<repo>` for a gallery mod, or `local:<path>` for one of ours, relative to this folder |
| `path` | `github` only: the mod's folder or the layout's file inside that repository |
| `commit` | `github` only: the full 40-character commit it is fetched at |

```json
[
  { "kind": "mod", "name": "git-diff", "source": "github:<owner>/<repo>", "path": "mods/git-diff", "commit": "<40-character sha>" },
  { "kind": "mod", "name": "backlog-queue", "source": "local:mods/backlog-queue" },
  { "kind": "layout", "name": "backlog", "source": "local:layouts/backlog.json" },
  { "kind": "file", "name": "start-claude.ps1", "source": "local:scripts/start-claude.ps1" }
]
```

A layout's mods are entries of their own. Every `mods/` folder is a `local:mods/<name>` entry with a
`mod.json` that parses, held by `tests/install-mods.test.mjs`. The `herdr` job of
`.github/workflows/ci.yml` runs it on every pull request and on every push to `main`, beside a
module parse of every `.js` and `.mjs` here and every `*.test.mjs`.

A gallery mod that fails on Windows is copied here at its pinned commit under a `backlog-*` name,
fixed, and pinned as `local:`; its folder keeps the original `LICENSE` (and `NOTICE`, for an
Apache-2.0 project) and says in `CHANGES.md` where it came from and what changed.
[`docs/rehearsal.md`](docs/rehearsal.md) records how each pinned gallery mod behaves on Windows.

| Copy | Derived from | Why |
| --- | --- | --- |
| `mods/backlog-usage` | Power Tools `agent-usage` at `a611f0b` | Windows paths put every project in "Other folders" and left each worktree a project of its own; Backlog adds the Claude accounts, each account's week as far as it is known, and `statusline.mjs`, the statusline reading's writer |
| `mods/backlog-chat` | Herdr Zoo `claude-chat` at `b5f79d4` | Backlog's header and question card ([The chat](#the-chat)); it worked on Windows as it was |
| `mods/backlog-changes` | Power Tools `git-diff` at `a611f0b` | The selected session's diff, and notes on its lines the session reads with a command ([The Changes tab](#the-changes-tab)) |
| `mods/backlog-artifacts` | Power Tools `file-editor` at `a611f0b`, its HTML preview alone | The Artifacts tab ([Artifacts](#artifacts)); its `html-preview.py` found no Chrome on Windows, which keeps it off `PATH` |
| `mods/backlog-sessions`, its `commands.js`, `composer.js` and the / menu in `view.js` alone | Herdr Zoo `claude-chat` at `b5f79d4`, by way of `mods/backlog-chat` | The New session box's / menu ([New session](#new-session)); the rest of the mod is Backlog's own |

## Shared files

herdr lets a mod import only from its own folder, so what several mods, scripts and skills need is
copied. `shared-files.json` names each file to edit, its copies and why they share it. After an edit, run:

```bash
node plugins/herdr-ide/scripts/copy-shared-files.mjs
```

It overwrites every copy that differs; `--check` only names them and exits 1.
`tests/shared-copies.test.mjs` fails on a stale copy, and on two equal code files that the list does
not name. `backlog-theme.js` is not in the list: [its generator](#the-backlog-theme) copies it.
`tests/mod-structure.test.mjs` fails on an import that leaves a mod's folder, and on a `main.js` that
grew past its line limit.

## The Changes tab

`backlog-changes` is the first tab of the tool panes: Power Tools Git Diff, following the menu's
selected session (`backlog.selectedSession`), else the focused tab's agent, instead of the focused
pane; while neither names another, the session shown stays. Its tab is drawn while the checkout has
uncommitted files or files on its branch against the base (`changes.js` `hasContent`); see
[the Backlog layout](#the-backlog-layout). It runs git at the top level of the
folder the session works in now, so a session that moved into a flow's worktree is followed there:

| Folder | From |
| --- | --- |
| 1 | the latest main-thread `cwd` in its transcript (the terminal's `claude.session` label), Git Bash's `/d/x` read as `D:/x` |
| 2 | the `cwd` its `~/.claude/sessions/<pid>.json` records |
| 3 | its pane's folder, else its terminal row's |

It names the repository from that checkout's `origin` and looks again every 15 seconds; a branch whose
commits moved is read again, with the reader kept on the line. A switch under the header shows one of
two parts, each with its file count:

| Part | Shows |
| --- | --- |
| **Uncommitted · N** | what is staged, not staged and untracked, as upstream's working tree |
| **Branch · N** | what the branch committed since its merge base with its base, as upstream's branch review. The header names both, `<base> → <branch>`, and the branch's pull request |

The base is the first of these that the checkout has:

| Base | When |
| --- | --- |
| `origin/<base>` of the branch's pull request | it has one (`gh pr view`, asked at most every 5 minutes) |
| the plan's integration branch | the branch carries commits of it that the default branch lacks, so a plan item is compared with its plan before its pull request exists (`plan-base.js`; `plan/<slug>`, or the `integrationBranch` in `.devbook/backlog-tools.json`) |
| `origin/HEAD`, else `origin/main` | any other branch |

The pane looks as Claude Desktop's Changes view does. Every file's diff is in one list, in the order of
the files beside it (`stack.js`):

| Part | Shows |
| --- | --- |
| The bar over the list | the file at the top of the list; a click folds it, the circle marks it viewed, which folds it too |
| A file in the list | its header, then its lines, with *N unmodified lines* between two changes; a click on that row shows them, up to 80 at a time |
| The files at the right | a tree with each file's lines added and removed; in a pane under 700 px the header's button shows it in the diff's place |
| Commits, under the files | the branch's commits, newest first; a click shows that commit alone, **All changes** the branch again |
| **⋯** | wrap, side by side, the whole file, find a file, fold or unfold all, and for a branch refresh, *Mark this revision reviewed* and *Notes* |

A file with more than 1,500 changed lines starts folded, and so does each file past 20,000 lines in all;
unfolding one reads it. Code is drawn in the first installed of Fira Code, Consolas, Cascadia Mono and
Courier New.

The committed part shows by default when nothing is uncommitted, and is left out on the base
branch itself and on a detached HEAD; a part the person picked stays picked while the same session
is followed. Nothing followed leaves the pane empty. Commits, stage and revert are upstream's.

A [pull request's page](#a-pull-requests-page) is followed instead of any session: the pane shows
`refs/backlog/reviews/<number>` against `refs/backlog/review-bases/<number>` from their merge base,
the branch source above, titled `#<number>` and *Pull request vs <base>*, once the page has fetched
it into the clone (`backlog.reviewChanges`). Until then it says *Fetching the pull request…*; without
a clone folder *This repository has to be cloned to see the diff here. Set its clone folder in
Backlog settings, Repositories.*; a failed fetch says why (`changes.js`
`reviewShown`). A fetch that fails when the account's token could not be read also says which
account to sign in, and its message never holds the token nor the header value git was handed for
it (`mods/backlog-reviews/review.test.mjs`). The words *Fetching the pull request…* and a remark's
kinds are written once per mod and held equal by that test; the Menu's stack id by
`reviews.test.mjs`. A re-pick fetches again and a new head is shown again; **Edit file** is not offered,
since the clone's working tree holds another branch. A step clicked in the page's
[Walkthrough tab](#the-walkthrough-tab) (`backlog.reviewJump`) shows its file scrolled to its lines,
marked in the accent colour, on the old side for removed code (`changes.js` `jumpRows`); a remark
picked in the [Remarks tab](#the-remarks-tab) does the same for its line and draws the remark under
it — its kind, line and decision, then its words (`withRemark`). A click on a line of the pull
request's diff opens *Your remark*: the line, its side when a split row has two, a kind (Problem,
Question or Suggestion) and the words; **Add remark** saves it already approved into `remarks.json`
through `backlog-reviews`' `remarks.mjs` (`own-remark.js`). It never becomes a note for a session.

A plan session — its tab titled `<tag>:execute-plan`, or its command running `execute-plan +<tag>`
— does its work in its entries, so its own checkout is no guide. It gets a third part, preferred
while nothing is uncommitted: **Plan · N**, what `origin/plan/<slug>` (the `integrationBranch` in
`.devbook/backlog-tools.json` when it sets one) committed since its merge base with `origin/HEAD`,
else `origin/main`; it appears once that branch exists on `origin`. A project manager
(`backlog.agent=project-manager`) or a scout (`scout`) changes no files, and the pane says so instead of showing the
clone's diff.

A click on a line of a session's uncommitted diff opens a note editor: the line, the side when a split
row has two, and the note. The mod keeps its notes itself: it needs neither the Backlog app nor a
GitHub remote, only `node`. **Save note** adds it to one file, outside every repository, which also
holds the notes the [Devbook tab](#chapter-notes) leaves on a chapter:

```text
<herdr app home>/backlog/change-notes.json
  [{ id, kind?, repository, worktree, branch, head, path, side, line, section?, heading?, quote,
     body, terminal, session, entry, createdAt, sentAt, state: "open" | "resolved", resolvedAt }]
```

A note on a line has no `kind`, as every note kept before 0.59.0, `side` `"old"` or `"new"` and a
`line`; `head` is the commit the diff was read at and `quote` the line's text. A note on a chapter
has `kind: "chapter"`, `side` and `line` null, `section` its heading's slug and `heading` its text
(both null for the chapter as a whole), and `quote` the words it was left on. Each tab lists its own
kind. The file is changed only through the mod's `change-notes.mjs`, with the lock and rename of
[pr-walkthrough](#pr-walkthrough)'s `remarks-store.mjs`, copied byte for byte. Every open note is
kept, and the last 200 resolved ones.

| `node change-notes.mjs` | Does |
| --- | --- |
| `add` | keeps a note; refuses a path outside the repository, a line under 1, a side not `new` or `old`, and an empty note or one over 8000 characters |
| `add --kind chapter` | keeps a note on a chapter, at `--section <slug>` (with `--heading`) or the chapter as a whole; refuses a section that is no heading's slug |
| `read --id <id>` | prints the note as JSON |
| `sent --id <id>` | marks it sent |
| `resolve --id <id>` | marks it resolved |

The session's notes list under the diff, also after a herdr restart: those left on its transcript,
or on its terminal in the same worktree. **Send to session** types one line into the session's
terminal (`hc send`). It names the file, the line and the note id, and gives the `read` and
`resolve` commands in full. Any session on this computer can run them from any folder. The note's
words never go through the terminal or a clipboard. Once the session resolves a note, the list says
*Resolved*, within 2 seconds while the tab shows.

In the branch part a click on a changed line keeps upstream's review notes, copied to the
clipboard, instead.

The model is `changes.js` and `change-notes.js`, each held by its test file; `CHANGES.md` lists
what differs from upstream. `backlog-devbook` carries a copy of `change-notes.js`, byte for byte,
held by `tests/shared-copies.test.mjs`.

## The chat

`backlog-chat` is the Session area's Chat view: Herdr Zoo's `claude-chat` with the design's Chat
artboard on top. It shows the session picked in the menu (`backlog.selected`) until focus moves to
another tab, then the focused tab's Claude, as the original does.

| Part | Shows | From |
| --- | --- | --- |
| Header | the session's title with its prefix (`RESEARCH`, `PLAN`, `+PLAN`, …) in the accent colour, then `Claude Code · <repository> · <state>` | for a session the orchestrator or execute-plan started (labelled `backlog.request` or `backlog.entry`), herdr's tab name, else its terminal's or pane's name; for any other, Backlog's `list_sessions` title, else herdr's title; the repository is `list_sessions`' resolved, else recorded, else herdr's space name; herdr's terminal state, `needs you` while a question waits |
| First / Last | the session's first prompt and its latest, in a card pinned under the header while the messages scroll; a click opens the whole text, one at a time. *One line* puts both side by side on a single line and *Two lines* gives each its own again, for every chat and across restarts (`chat.look`'s `pins`). Last shows only when it says something else than First. A plan entry's line is its title. Settings commands (`/model`, `/clear`), `!` shell lines and messages of attachments alone do not count; an opened sub-agent hides both | the session's transcript, so `/clear` starts over and a resumed or compacted session keeps its first |
| Sender badge | on a message another session sent (`hc send`), in the chat, in First / Last and while queued: the sender's `backlog.agent` label in words (*Orchestrator*, *Project manager*, and any agent added later), else *Plan orchestrator* for a session running execute-plan, *Plan entry*, *Review* or *Session*; its tooltip names the session. A click opens that session at the command that sent the message, outlined for 5 seconds. It is found by the message's words, else by the receiver and the time; not found, the session opens at its newest message. A sender that is closed or on another computer reads *Session* and opens nothing. A notice of herdr's own reads *herdr*. Your own messages have none | the message's `<hc from="…">` tag, taken off the text; herdr's terminals and their labels (`sender.js`, held by `sender.test.mjs`) |
| Chat / Terminal | the switch between the chat and the tab's terminals | the layout's `views` stack, unchanged |
| Question for you | the first open question Backlog holds for the session, with its choices and, when it takes them, words | `list_needs_you`, subject `sessions/session/<transcript id>` |
| Gate bar | over the message box, while the session's delivery run waits at Personal Validation: what waits, **Approve**, and **Show run**, which opens the Delivery tab unless it already shows. A sub-agent's conversation, a plan session, a project manager, a scout and a dev container's session have none | the session's run files, by the rules of the [Delivery tab](#the-delivery-tab)'s callout |
| Stopped card | over the message box, once no Claude is found in the tab, such as after an updater ended every `claude.exe`: the conversation stays readable, a message is refused rather than typed into the shell left there, and **Resume** starts the launcher again on that conversation in the same terminal, with the options it was started with and a long-running agent's `/loop`. No Resume for a terminal not started through the launcher, or started with an option the chat does not know | the terminal's `claude.session` label and launch argv (`stopped.js`) |

The card answers through `answer_question`, as the Notifications page does, so Backlog delivers the answer
to the session (local ADR 0094 §9) and a question answered on the phone or in the
Backlog app drops off the card on the next read. The chat reads Backlog about every 5 seconds while it
shows, and not at all while the bell's `backlog.needsYou` lists nothing for the session.

With `sessions` [off](#a-mods-grant-on-backlogs-listener) the chat reads no session from Backlog: the
header shows herdr's own title and space name. With `questions` off it reads no question and shows no
question card. The gate bar stays, and its Approve types into the session.

A tab with no Claude shows the Terminal, and the chat comes back once one runs there; a Terminal the
person picked stays, also over a restart. While a window starts and herdr has not listed a terminal
yet, the chat waits. A window that closed on a Terminal the chat had switched to
(`chat.flipped`) opens on the chat again: `backlog-area` does that (`chatAtStart` in `menu-modes.js`), since herdr
starts no copy of a chat that does not show. The rules are `auto-view.js`, held by `auto-view.test.mjs`.

The gate bar's **Approve** answers the gate as the Delivery tab's does, and says why when it cannot.
To ask for changes, write them in the message box: the bar stays until the run records a decision
or moves back to an earlier stage. While Claude works on them, Approve is off, unless the session
waits on Backlog for its gate. The bar follows the conversation Claude is on now, where the Delivery
tab follows the one its terminal was started with: after `/clear` it is gone, and a Claude started
by hand has one too. The bar is `gate-bar.js`, held by `gate-bar.test.mjs`; the gate's rules are
`gate.js`, `run-state.js` and `runs.js`, byte copies of
`backlog-delivery`'s (`tests/shared-copies.test.mjs`).

Files go with a message as attachments, shown as chips over the box, each with its **×**, and a
**Remove** that drops them all:

| You | Attaches |
| --- | --- |
| drop files on the chat (not on a sub-agent's view) | each file, where it is |
| Ctrl+V with files copied in Explorer | each copied file, where it is |
| Ctrl+V with an image on the clipboard | the image, saved as `%TEMP%\backlog-herdr\<tab id>\paste-<n>.png` |

Each goes to Claude as a line after the text, `[Image: <path>]` or `[File: <path>]`, and stays with
the text when the message waits in Claude's queue. A dev container's Claude gets each file
`docker cp`-ed into its `/tmp` and that path instead. Claude may ask to read a file outside its
working folder. Removing a saved image before it is sent deletes it; the rest of a tab's folder goes
once the tab is closed (New session's sweep, below). The clipboard is read with .NET through
PowerShell, so pasting needs Windows; elsewhere a local Claude still takes an image on its own paste
key, and dropping works everywhere. herdr tells a mod nothing while a file is dragged over it, so
the chat does not light up until the drop. The logic is `attachments.js`, a byte copy of
`backlog-sessions`' (`tests/shared-copies.test.mjs`), held by `attachments.test.mjs` there.

Clicking an image's chip, here or in New session, opens the image viewer (`image-viewer.js`, a
dialog of `backlog-chat`) on it, fitted to the dialog and never past 100 %, ready to draw: freehand
strokes in red, yellow, green or blue, with **Undo** and **Clear**. **Save** burns the strokes into a
new `%TEMP%\backlog-herdr\<folder>\<name>-annotated[-n].png` at the image's own pixel size, which takes
the chip's place; a saved paste it replaces is deleted, a file of the person's own is never written.
**Cancel**, the header's **×** or Esc changes nothing. Every image path the conversation names — the
`[Image: …]` lines of your messages, and an image a tool call read, wrote or printed — shows as a
link under its row that opens the same viewer, view-only; its **Annotate** draws on a copy that Save
attaches to the next message. A path that is gone shows a message in the viewer. Drawing needs
Windows (the save is System.Drawing through PowerShell); viewing works everywhere. `image-view.js`
holds the path finding, the fit and the strokes (`image-view.test.mjs`).

A link in a message opens on a click: a web address in the browser, an image file in the viewer, and
another file with the desktop's app when it is of a kind the [Evidence tab](#the-evidence-tab) opens
too (`open-file.js`, its copy). Any other file, a script or source file above all, is never run: it
opens as text in VS Code, at its line; without VS Code, and for a `.code-workspace`, which VS Code
would load, it is shown in its folder (`open-in-editor.mjs`). `file:` links, absolute paths, `~/` and
paths relative to the folder Claude worked in all count, with a `:42`, `:42-50` or `#L42` after them (`link-target.js`). A file that is
gone, a file in a dev container and a file on another computer are not opened; a toast says why, and
for an image that is gone the viewer does.

A file's path Claude writes as inline code is such a link too, still drawn as code: an absolute path,
or one with a slash in it, each ending in a file extension and with no `[` in it. Code
blocks stay as written (`linkCodePaths` in `markdown.js`).

A pull request Claude names by number is a link to it on GitHub: `#12` in the repository of the
session's folder (its `origin`), `owner/name#12` in the one it names. Not in code, and a bare `#12`
not in a dev container or a folder with no GitHub `origin` (`linkPullRequests` in `markdown.js`).

A `/` at the start of the box or after a space opens the / menu: Claude's commands, then every
skill the transcript's skill listing names, a plugin's as `plugin:skill` (`backlog-tools:catch-up`)
and those listed without a description too. The skills on disk for the session's folder give a
listed skill with no description its own and stand in until the transcript has a listing; the
listing's names win. The menu ranks an exact name or the part after the colon first, so
`/catch-up` finds `backlog-tools:catch-up`, then names starting with what's typed, then the part
after the colon starting with it, then names containing it. It shows 8 rows and ↑ ↓ scroll
through every match; Tab or a click fills the name in with a space after it, and so does Enter
further into the message, but Enter on a `/` that starts the box runs the highlighted entry at
once, as Claude's own menu does. Esc closes it.

The **+** left of the box opens a menu:

| Item | Does |
| --- | --- |
| Add files or photos | herdr's file picker; each file goes in at the caret as an `@` reference, quoted when its path has a space |
| Add folder | herdr's folder picker, then sends `/add-dir <folder>`, which Claude confirms in its terminal |
| Slash commands | puts a `/` at the caret and opens the / menu |
| Plugins | each enabled plugin with its skill count; one picked lists its skills, each list with a back row, and a skill picked puts `/plugin:skill ` in the box |

A message herdr or Claude does not take — Claude waits on a permission, its terminal has a box open —
is not lost: its words go back into the box, under anything typed since, with its attachments, and a
note says why. When another session shows by then, the words are kept for the session they were meant
for and go in the box when it shows again; they do not survive a restart of herdr. Queued messages
that Stop or a queue row's button takes back out of Claude's prompt go the same way. When `hc` gave no
answer the message may have arrived, so the note says to look in the terminal first
(`give-back.js`).

In a dev container session Add files and Add folder are off, their tooltip saying why: the
container cannot see this machine's files, and the skills on disk are not read. Whenever no
plugin was found on disk, a dev container always, Plugins groups the listing's namespaced skills
instead; it is off while neither has one. The composer's model is
`composer.js` and the disk discovery `skills.js`, held by `composer.test.mjs` and
`skills.test.mjs`; `backlog-sessions` holds a byte-for-byte copy of each.
A sub-agent's card opens its conversation, but a delivery run's (`delivery:flow-runner`) opens
[the Delivery tab](#the-delivery-tab), which shows the run of the session the chat shows. It reads
**Delivery ›**, works while the run does, and expands a collapsed tools column first. Where the
tab cannot be shown, the tools column or the tab turned off in Layout settings or another area full
screen, it opens the conversation as any other card does; the running sub-agent chips over the box
always do. `delivery-card.js` decides, held by `delivery-card.test.mjs`.

A line over the box says what the session does, whenever no question or prompt card stands there
(`status-line.js`, held by `status-line.test.mjs`). The first that applies:

| Claude | The line |
| --- | --- |
| works | what Claude reports it is doing |
| works, reporting only `1 shell still running` | the gate its delivery run waits at, else the background task by name |
| works, reporting nothing | the tool call under way, else the running sub-agents, else *Thinking…* |
| stopped, its delivery run at Personal Validation | *Waiting for your approval*, *Waiting for the project manager's approval*, or, for a run that asked nobody, *Waiting at* or, once parked, *Parked at Personal Validation*; each with the run's title |
| stopped | *Finished 12:43*, or *Stopped 12:43* after an interrupt |

The delivery run comes from [the run files](#the-run-files); a dev container's session has none.
While the gate bar shows, the line leaves the gate to it. The spinner and **Stop** show only while Claude works.

On Windows the microphone at the box's right end is the talk button: it puts the keyboard in the box
and presses Win+H, which opens Windows voice typing there, and pressed again stops it. Windows
listens in the person's input language and types the words at the caret; nothing is sent until Enter.
Its speech recognition is Microsoft's online service, so the audio goes to Microsoft; Backlog and the mod
never hear or keep it. The keys are pressed only while herdr is the window in front, else a line above
the box says so. `voice.js` holds it, with `voice.test.mjs`; `backlog-sessions` holds a
byte-for-byte copy.

Left of the model / effort dropdown at the right of the box, a chip names the session's permission
mode in New session's words, `Auto ▾`, and switches it for this session only:

| Mode shown | From, first found |
| --- | --- |
| the live mode | Claude's footer under its prompt box (`⏵⏵ accept edits on`, `⏸ plan mode on`, `⏵⏵ auto mode on`; no mode line is Manual), read every tick while Claude waits; a quoted mode line in the history above the box never counts |
| the last mode sent in | the transcript's last user line's `permissionMode` |
| the launch mode | `--permission-mode` on Claude's command line |

A pick presses Claude's own **shift+tab** through `hc keys`, one press at a time, reading the footer
after each, until it shows the mode picked; after a full round without it the chip stops and says
"Couldn't switch to …: look at the Terminal". While it switches the chip reads `Plan…`. It offers
the modes the cycle reaches: Manual, Accept edits, Plan and Auto, always — on an account without
Auto the pick stops with that note. Don't
ask is set at launch only: it shows while it is the mode, switching away is allowed, and the cycle
cannot come back to it. Bypass permissions is never offered. The chip is off while a box of
Claude's is open ("Close the box in Claude's terminal first") and while a model / effort pick or a
read of the model list runs: one run of keys per terminal. A dev container's Claude switches the
same way.

While Claude works or asks, the chip and the model / effort dropdown queue a pick instead of
sending keys: the list's footer says "A pick now applies when Claude stops", the control reads the
queued value, `Plan · after this turn` or `Sonnet 5.5 · high · after this turn`, with the live one
in its tooltip, and the queued row carries a dot beside the live row's ✓. A later pick of the same
kind replaces it; picking the live value, or the Cancel row the kind's list shows while one is
queued, takes it back. Picks are kept per agent and survive a switch to another session and back.
Claude counts as stopped when herdr says so, or when herdr still says working but Claude's screen
shows its turn over — the `✻ Worked for 50s · done 9:24 PM` line under its last spinner, as a
Monitor or another background task leaves it (`screen.js` `turnOver`); the orchestrator's Monitor
runs between all its ticks. Once Claude has stayed stopped for two ticks, with no box of its own open and no other pick
running, they apply one at a time through the same pick as a click, model first, then effort,
then mode; a pick already equal to the live value is dropped without keys, and a failed one shows
its note and is not retried. They apply only while their session is the one the chat shows, and
are dropped when its agent closes or moves to another address. With no Claude found in the tab
nothing is queued or applied: its shell would get the keys. `deferred-picks.js` holds the
rules, held by `deferred-picks.test.mjs`. Leaving Don't ask changes what
[`hooks/pr-policy.mjs`](hooks/pr-policy.mjs) does for a session no plan or orchestrator started: a
`gh pr create` it denied there now asks the person. `screen.js` reads the footer and the command
line and lists the choices, held by `screen.test.mjs`.

#### The context chip

Right of the model / effort dropdown, a chip shows how full the session's context is: a small bar and
`44%` of the auto-compact window, amber from 85%. It shows once a reply was measured. In a
chat narrower than 600 px the mode, model and context controls sit on a row under the box. A click opens
the breakdown, as Claude Desktop's Context view: "44% used", used / window, a stacked bar, the
auto-compact point, a row per category — System tools, MCP tools, Messages, Memory files, System
prompt, Skills, MCP server instructions, Custom agents — then the autocompact buffer and free space;
MCP tools, Memory files, Skills and Custom agents open in place to their names; the deferred tools'
counts on a "Not in context" line; the compactions so far. `mods/backlog-chat/context.js` holds the
numbers, with `context.test.mjs`, and `context-chip.js` draws them.

The chip reads the main thread only; a sub-agent's request and reply never count.

- **Used** is exact: the input, cache-read and cache-creation tokens of the last main-thread reply,
  without its output, or what the last compaction kept.
- **The window** is the auto-compact window, as Desktop shows it; the model's own window and where the
  figure came from are in its tooltip. The first of these answers: the chat block's props `{ "contextWindow" }`; the
  settings — `modelSettings["<model>"].autoCompactWindow`, then `autoCompactWindow`, capped at the
  model window, and `env.CLAUDE_CODE_DISABLE_1M_CONTEXT` for 200K — in the session folder's
  `.claude/settings.local.json` and `.claude/settings.json`, read once a minute, then the
  `settings.json` of the Claude folder it runs under (a dev container's session has that one alone); the last auto compaction made under the current model, its `preTokens` plus the
  33K buffer snapped to 200K, 400K or 1M (one with no recorded model never past the model window,
  one under this very model raising it, as a `[1m]` session whose id lacks the suffix does); else auto, 400K for a model
  with a native 1M window or a `[1m]` id and 200K for the rest. A context already past the auto
  window moves it a tier up. Only the layout and settings read "Set"; the rest read "Auto". A
  `--autocompact` flag, a launch environment variable or managed settings are never read: a
  compaction only lets the mod infer the nearest of those three tiers, not the exact value set.
- **The categories** (≈) are counted from characters — the latest main-thread `api-request-shape`'s
  system prompt and loaded tools, and the `instructions`, `skill_listing`, `mcp_instructions_delta`
  and `agent_listing_delta` attachments — and scaled down so they never exceed the first request's
  measured tokens; Messages is the rest. The counts are exact. A line the transcript lacks drops its
  row; without a request shape the popover shows the total alone.
- **Deferred tools** are counts only, from `deferred_tools_delta`: the transcript names them, never
  their size.

#### Tool calls

The filter button left of search and ⚙ in the chat header opens a dropdown with a row per group of
tool calls: ticked, the group's rows show; unticked, they collapse. A click flips one and leaves the
dropdown open, its tooltip names the group's tools, and nothing is hidden. Every chat follows them
(`chat.look`'s `groups`). The button's tooltip names the groups that show, and it is lit in the
accent while one differs from its default.

| Group | Calls | By default |
| --- | --- | --- |
| (none) | messages: yours, Claude's, notes and its questions | always shown |
| Failed | any call whose result is an error, whatever its tool | Show |
| Changes | Edit, Write, MultiEdit, NotebookEdit | Show |
| Agents | Agent (Task) | Show |
| Commands | Bash, PowerShell, BashOutput, KillShell | Collapse |
| MCP | every `mcp__` tool, Backlog's included | Collapse |
| Reading | Read, Grep, Glob, WebFetch, WebSearch, LSP, NotebookRead, the MCP resource tools | Collapse |
| Other | the rest: Skill, ToolSearch, Monitor, the Task list tools, … | Collapse |

Consecutive collapsed calls fold into one row, `▸ 7 steps · 3 commands · 4 reading`, that a
click opens in place, in the last turn, each earlier turn's reply, an earlier turn once opened, and
a sub-agent's conversation. A search hit inside one opens it, and a folded one says how many hits
it holds. The Reset at the dropdown's foot, there while a group differs from its default, takes the
defaults for the groups alone; the ⚙ Reset leaves them, and the pinned prompts' lines, alone. A look saved with the old Tool calls: Hide
collapses every group. `filter.js` holds the groups, the dropdown's words, and the runs,
held by `filter.test.mjs`.

Claude's text keeps its line breaks, as the terminal shows them: a multi-line report, such as the
orchestrator's end-of-tick report, reads a line each. Code blocks (in a list item too), code spans,
HTML blocks, tables, lists and headings are left as written (`markdown.js`, held by
`markdown.test.mjs`).

"Recommendation" and "Recommendations", written with a capital, are highlighted in the chat's accent
colour in Claude's text, outside code, HTML blocks and link addresses. A message showing
search hits marks only those.

`mods/backlog-chat/CHANGES.md` lists every change to the original.

## The Activity pane

`backlog-session` is the Activity pane, the design's SessionSidebar artboard, named as
Claude Desktop names its side panel: what the session
shown in the chat is working on. It is pinned on the right of the Session area, inside its column
under the Session header: the `activity` block beside the `views` stack in the `session-body` row,
232 px wide to start and dragged between 200 and 420 px by the divider on its left. It has no header,
rail or card of its own: its sections lie flat on the session's canvas, and that 1 px divider is its
edge and its drag handle. It shows the session the Session header names: the session picked in the
menu (`backlog.selectedSession`) while focus stays on its tab, else the focused tab's agent
(`mods/backlog-session/session.js` `followedSessionAddress`, the rule of
`mods/backlog-area/scope.js`). On a switch the last session's facts go at once and the pane stays
empty until the new session's transcript is read to its end (`paneShows`); its Changes section follows
once GitHub and the checkout have answered. The Session area's pages, the Notifications page and a pull
request's, are about a question or a pull request, not a session, so the pane is hidden there: the
Session header hides it as a page opens and shows it again once the pages are left, only when a
page hid it (`backlog.activityHeld`, `PAGES` and `activityOnPage` in
`mods/backlog-area/buttons.js`), so a pane the person hid stays hidden.

The Activity button at the right of the Session header (`backlog-area`'s `activity` header button,
`props.activity` on `session-head`) shows and hides the pane with `layout.toggle` on its node, as
Collapse does an area, and reads as selected while the pane shows (`activityButton`,
`mods/backlog-area/buttons.js`); the Notifications page draws no such button. herdr keeps the pane shown or hidden, and its width, across
restarts as it keeps every click on the layout. The pane is part of the Session column, so the
Session area's full screen keeps it, and the button, there; another area's full screen hides it
with its column and leaves its own state for the way back. `tests/layout.test.mjs` holds the node,
the button and both.

| Section | Shows | From |
| --- | --- | --- |
| Backlog entry, only for a session that named one or [with Backlog set up](#sources) | the entry's title and type (the metadata line's first token: `prompt`, `task`, …), and under them its status with the time the session last read it, "In progress · as of 20 Dec 14:32" | the transcript alone, never Backlog: see below |
| Environment | the worktree the session started in and its branch, each with a copy button that [shows on hover](#buttons-on-hover) | herdr's pane, else the transcript's `gitBranch` and first `cwd` |
| Tasks | the task list, done, now and to do | the transcript's `update_plan` (the Code tab's plan), `TodoWrite` and `TaskCreate`/`TaskUpdate` calls |
| Outputs | the artifacts the session published, each a link | the transcript's `Artifact` and artifacts connector publishes, and the url each answered |
| Changes | as Claude Desktop's Changes section, folded by its heading: a row per pull request the session named, the last first — an icon in its state's colour (open green, draft gray, merged purple, closed red), its title, a click on which opens its page, under it `#N` and the lines added and removed, a click on which opens the Changes tab, a dot for its checks (green passed, amber running, red failed) and a `⋯` menu that [shows on hover](#buttons-on-hover) ([its items](#a-pull-requests-menu)); a merged or closed one shows `#N` alone. Above them, work the branch has no open pull request for: its lines and **Create PR**, whose chevron offers a draft; a click on the lines opens the Changes tab. A pull request that appears while the pane watches sits on a tinted row for ten minutes. The orchestrator and a project manager change no repository, so they have no Changes section | the pull requests every `link_change` or `gh pr create` named, in the main thread or a sub-agent's, the one GitHub has for the branch unless it merged or closed before the session started, and with neither the first one the entry's text links; titles, states, lines and checks from GitHub. The branch's own lines are `git diff --shortstat` from the merge base with `origin/<base of the branch's pull request>`, else the plan branch it was started from, else `origin/HEAD` — after a merge, from where the merged pull request ended — uncommitted edits and files git does not track yet included, every 10 s, nothing fetched. Create PR types a request into the session through `hc send`, so the repository's rules and the [pull request policy](#pull-requests) still hold |

The session is the terminal's `claude.session` label, else the Claude found in its process tree
(`~/.claude/sessions/<pid>.json`), looked up again each minute so a `/clear` moves it to the new
transcript. An orchestrator, project manager or scout without its `backlog.agent` label is known by its `/loop`
of a starting skill or one [set](#skills). Its transcript under `~/.claude/projects/` is read every 2 seconds while the window
shows, a new part at a time. `mods/backlog-session/session.js`
folds the transcript, held by `session.test.mjs`. A dev container's Claude is not followed.

The entry section works with the Backlog app closed. Which entry: the one the transcript names, by its
`link_session` call or else a pasted `entry \`<id>\`` marker; with neither, the terminal's
`backlog.entry` label. What it says: the newest answer the main thread got about that entry from
`read_item`, `find_item`, `transition`, `comment` or `set_blocked`; an entry only pasted shows the
title and type under its marker, and no status, since the pasted one is as old as the copy. With no
title known the row reads `Entry` and the start of its id. A change made outside the session shows
once the session reads the entry again.

The pull requests are also read off the session's sub-agent transcripts, `<session>/subagents/*.jsonl` beside
its own, each a new part at a time and skipped while its size holds, at most every 10 seconds once one is
named; their lines count for the pull requests only, never for the entry, Tasks or Outputs.
GitHub is asked through `gh`: `gh pr list --head <branch> --state all --limit 1` in the session's
checkout (`git rev-parse --show-toplevel` of its folder) for the branch's own pull request, at most
once a minute per checkout and branch, and at once after either thread runs `git push` or `gh pr create`;
and `gh pr view <url>` for each other one shown, as often, until it is merged. A missing or
signed-out `gh`, or a failure, leaves the rows as the transcripts have them, and Create PR hidden until
GitHub has answered about the branch once.

#### A pull request's menu

| Item | Does |
| --- | --- |
| Open on GitHub, Open checks, Copy link | its page, its checks page while it has checks, its url on the clipboard |
| View changes | shows the Changes tab, which holds the session's checkout; greyed out while that tab cannot be shown |
| Auto-fix | asks the session through `hc send`, once it is idle, to fix failed checks (when none still runs) or a conflict with the base, each once per pushed commit. Review comments are not passed on |
| Merge when ready | GitHub's own auto-merge, by the repository's default merge method, as gh's active account. GitHub takes it only while something still blocks the merge, so it is greyed out on a draft and on a pull request that can merge now |
| Auto-archive on merge or close | once the pull request is merged or closed and the session is idle, closes the session's tab without asking (and its space, when that was the last tab), or ends its terminal alone when the tab holds other panes. It waits while a sub-agent the session started is busy. The transcript stays on disk to resume |
| Dismiss | hides the row and switches off its Auto-fix and Auto-archive; *N dismissed · Show* under the rows brings them back |

Auto-fix, Auto-archive and Dismiss are kept per session and pull request in herdr's shared state
(`backlog.pullRequestOptions`, `mods/backlog-session/pull-request-options.js`), for 30 days after the
session's last change to them. The two automatic ones are looked at every 15 seconds for every
session that runs in herdr, shown or not, and GitHub is asked about each at most once a minute. They
need herdr to be open, and the Activity pane to have shown once since it started: herdr starts a
hidden pane's mod only when it first shows.

## The Devbook tab

`backlog-devbook` is the Devbook tab of the tool panes, the design's Devbook artboard. The tab
follows the session Changes follows: the one picked in the menu or in Notifications
(`backlog.selectedSession`) while its terminal lives, nothing for a question with no live terminal,
else the focused agent, else the session it shows while its terminal lives (`devbook.js` `tabAddress`);
another session's *This session* list is read afresh. It reads that session's devbook the way the
desktop app does, from the Markdown in the session's worktree (its pane's folder, else its
terminal's), and draws it as soon as it opens. Its tab is drawn while a chapter of any area
relates to the session for any reason — Referenced, Changed or Noted, or, for a project manager, read by it
(`session-list.js` `hasContent`) — and, for a question,
when its evidence names the devbook. With no folder known it says so rather than waiting. It calls
the Backlog app for nothing; where the app is installed, its links open it. Parsing the chapters, their delivery states
and Quality's claims runs in slices of 10 ms: herdr stops a script turn that runs too long, and a
whole devbook in one turn is more than that; a read still busy after two minutes was stopped, and
the next tick starts again. An arc42 chapter's sections and blocks, and any
chapter's diagrams, are read before the view is drawn, for the same reason.

For a plan session, "This session" lists the `.devbook` files `origin/plan/<slug>` changed since its
merge base with the default branch, and those each entry branch on `origin` (`<slug>/<id>`) changed
against the plan branch. For a project manager, the tree is the default branch's and "This session"
lists arc42 chapters 1, 2 and 10, the ones it reads. Either way it draws those of the picked area.

| Part | Shows | Through |
| --- | --- | --- |
| Bar | one 40 px row, the design's Compact artboard: the area menu's button (the picked area's glyph, name and count), the search, and the delivery-state filter's button, badged with how many states are off; the filter is not drawn while a view is open | — |
| Area menu | Domain, Architecture (the `architecture/` folder, or `arc42/`, its name before devbook 1.51.0; every path below holds for either), Quality, Tech, Design, AI, each with its chapter count but Quality, a view. One area is always picked, and there is none of everything: the tab opens on the area of the session's first related chapter, else Domain, until the reader picks one. Only the picked area's chapters are read; the others are counted from the file list, and while a search is typed only the picked area is counted. Each leads with the desktop's `DevbookAreaIcon` glyph — Lucide's boxes, landmark, activity, cpu, palette and sparkles — drawn at 14 px as a stroke SVG | `area-<key>.svg` beside the mod |
| Search | filters the picked area's list to the chapters whose name or path holds every word | — |
| States | the filter's popover: Built, Building, Planned and Drift toggles with their counts; a state toggled off is struck through and its chapters, requirements and invariants leave the list | the delivery states below |
| This session | a 30 px strip under the bar: a teal dot, "This session", the session's name and its entry's title and how many of its related chapters are in the picked area (`1 of 3 chapters`, or `3 chapters` when all are), and an "Only these" toggle that narrows the list to them. Pressed, it unfolds into each related chapter of the picked area — with none there it names the areas that hold them, as it does for a view area — with an 8 px dot in its sync verdict's ink — the header badge's verdict, none when it has none — and a chip per reason | see below |
| Body | one region under the strip, its scrollbar always drawn: the picked area's list; an open chapter, under a back bar that returns to the list or view it was opened from; the C4 view, under a back bar that returns to the Architecture list, or to the chapter or view it was opened over; a context's Behaviour view, below; or Quality's proof per boundary | — |
| List | the picked area's subfolders and chapters, the domain by context, then by aggregate (Task: Domain, Model, Invariants), with one Behaviour row per context in place of its features, requirements and scenarios files; Architecture opens with a row for the C4 view — kept by the state toggles, dropped by "Only these" and by a search it does not match — then the arc42 chapters and a group per subfolder, ADR, ADR guidelines, C4 chapters and TDR among them; each row with its kind tag, its status in the desktop's word and tone, a 64 px built/building bar with `built/total` on a Behaviour or invariant row and on a closed group, its open notes, and a 7 px teal dot on a chapter related to the session and on each group holding one | `git -C <worktree> ls-files .devbook` (tracked and untracked, ignored files left out), the picked area's chapters read with `readTextFile`; read again every 30 seconds and when another area is picked |
| Quality | the desktop's Quality tab: a boundary picker — Architecture, then each bounded context, each with how many of its claims block the next testing level — over the boundary's proof: the trace's commit, run and testing level, the blocking count, the testing-level ladder, a bar per kind of claim by highest linked level, its shape, then its claims grouped by the first flag that blocks them, each row with its level chips, proof mark and level-tagged flags. A claim opens its chapter's Requirement view at that rule, its card shown | the latest `trace.json` on `origin/evidence/main` (else `evidence/main`), `git show` from the session's checkout; the domain requirements and invariants files and arc42 10 with `readTextFile`; `mods/backlog-devbook/quality-proof.js` ports `Backlog.Modules.Devbook/Quality`, held by `quality-proof.test.mjs`; an untraced claim carries no `no run` or `stale run` flag, since herdr has no scenario catalog to check runs against |
| Notes | each chapter's open notes, left from any worktree of the repository; in the reading pane, each section's too — see [Chapter notes](#chapter-notes) | `<herdr app home>/backlog/change-notes.json`, read every 2 seconds and at once after a note is saved or sent |
| Chapter header | the chapter's path in mono 11 px, its kind tag and title, then a chip row: its status, its sync verdict, the session's reasons — Changed as its [change line](#change-lines) — and its open notes; see below | the chapter's own `meta`, the verdicts, "This session" and the note counts |
| Chapter | the chosen chapter's body as Markdown, selectable, below the title and `meta` block the header draws; a vertical line in the margin beside each block the session's worktree added or changed — see [Change lines](#change-lines) | `readTextFile` from the worktree, else `git cat-file blob` from the default branch, into `TextView.markdown`; the blocks against `git show <merge-base>:<path>`, a renamed chapter's at its old path |
| Links | LINKS at the chapter's foot: a chip per C4 element, citing decision, related and depends-on chapter and referencing entry, then Open in Backlog — see below | the tree's chapter models, the open entries of the sessions in herdr and the session's; an entry chip and Open in Backlog only where the Backlog app is installed: its `settings.json` is in `%LOCALAPPDATA%\Backlog` or `Backlog.Debug` (`backlog-app.js`) |
| Note box | opens on a selection while the tab follows a session in a worktree; it names the section the selection starts in, and Save note keeps the note for that session — see [Chapter notes](#chapter-notes) | `change-notes.mjs add --kind chapter` |
| Notes bar | over the footer, while the session followed has chapter notes: each note's words and place, with Send to session, then *Sent* or *Resolved*; a click on the place opens its chapter | the same file |
| Footer | the repository and where the list was read — `worktree <folder>`, or `Default branch · origin/main as of <date time>`, when the remote's branch last moved here | the reflog of `refs/remotes/origin/<branch>` |

What reaches across areas — a decision record's touches, the quality chapter's journeys, the C4
view's DOCUMENTED BY and the LINKS row's reverse scan — reads every chapter of the worktree on its
first need (opening a record or the quality chapter, or the C4 view) and holds them five minutes; until
then the LINKS row scans the picked area alone.

A project manager, and a worktree with no chapter under `.devbook/`, read the default branch with
git instead: `git ls-tree -r <origin/HEAD, else origin/main> -- .devbook` for the tree and
`git cat-file blob` for each chapter, held per commit and per blob, so the list is what was last
fetched, never newer. The footer says `Default branch` and when that ref last moved; neither has a
`.devbook/` folder there, and the tab says so in place of the list. Only `.devbook/` is read,
not a root-level legacy folder. `mods/backlog-devbook/default-branch.js` holds it, held by
`default-branch.test.mjs`. The repository is the worktree's GitHub `origin`; a worktree without
one still draws its devbook and takes notes, counted for that worktree alone.

A chapter is related to the session for any of three reasons, each a chip in its own colour; one
the session only read is not:

| Reason | When | Colour |
| --- | --- | --- |
| Referenced | the session's Backlog entry names it in its Devbook references, a `#brain:` one never | `#F2C14E` |
| Changed | the worktree changes it against where it left the default branch: `git diff --name-status -M <merge-base> -- .devbook` (committed or not) and `git ls-files --others --exclude-standard -- .devbook`, the merge base taken with `origin/HEAD`, else `origin/main`; with no merge base, the untracked files alone | `#7FD1C1` |
| Noted | an open note on it was left for this session | `#F0A868` |

The entry is the one the session's transcript names, by its `link_session` call, else a pasted
`entry` marker with the title on the line under it; its title, status and Devbook references are
those its `read_item`, `transition` and `set_devbook_references` calls last answered, so the tab
never asks Backlog for it. `mods/backlog-devbook/session-facts.js` folds each transcript, held by
`session-facts.test.mjs`. The session is the
terminal's `claude.session` label, else the Claude in its process tree. The list is read just after
the tree, then every 30 seconds and after a note is saved, sent or resolved — each tick while a
long transcript is still being read, 4 MB at a time — and the open chapter and its marks are read
again with it. Entry and chapter text is drawn as text, never run.
`mods/backlog-devbook/session-list.js` holds the
reasons and each row's verdict dot (`rowVerdict`, the header's `chapterVerdict` in `verdictTones`'
ink), held by `session-list.test.mjs`; `claude-session.js` finds the session and its transcript.

Every chapter the reading pane opens has the same frame, the design's Adr and Arc42 artboards; a
requirements or invariants chapter (the Requirement view), a decision or debt record (the Adr
artboard), the quality chapter (the Quality artboard), a model chapter (the Model artboard) and
every other numbered arc42 chapter (the arc42 view) each have a body of their own, below, and every
other kind reads as Markdown. In the arc42 view and in Markdown, Mermaid sequence and state diagrams
draw in place of their source, and class diagrams outside a model chapter (the Diagram artboard,
below).

Wherever the pane draws a chapter's words, in every area and behind every view's Markdown or Source
toggle, a section's `meta` block reads as a row in place of its source: its `rating` or `status` in
the tone the desktop app gives it, its other fields as words (`tests` as a count, listed in the
tooltip), and a chip per chapter `related`, `depends-on` or any other field names, which opens that
chapter. A chip into the same chapter names the section and opens nothing. The header shows a rated
chapter's `rating` as its status. `mods/backlog-devbook/section-meta.js` reads the blocks as pure
functions, held by `section-meta.test.mjs`.

A section with open notes carries their count in the orange badge the tree row carries for the
whole chapter: in Markdown, the body is drawn a section at a time from each such heading, the
heading as a row at its level's size with the badge beside it and the words under it still
selectable Markdown; in the arc42 view, on its row of IN THIS CHAPTER. The counts are a section's
open notes, a note on the chapter as a whole counting for none. A note stays on the path it was
left at: a chapter renamed afterwards starts with none. `mods/backlog-devbook/section-notes.js`
counts them and splits the body as pure functions, held by `section-notes.test.mjs`.

### Change lines

A 3 px vertical line marks what the branch added (green, `#72C086`) or changed (amber, `#F2C14E`),
as spec-manager's comparison does; its tooltip says which.

- **In a chapter**, beside each Markdown block, against the merge-base copy: blocks are matched in
  order, and where some were replaced, the new ones are changed by position and any beyond them
  added. Rewrapped text is unchanged. A block only removed has no line. In a drawn view the line
  stands beside the row or card the text became, or the toggle that hides it; the header's line is
  the whole chapter's.
- **In the lists**, beside a chapter, a group, an area of the area menu, the C4 view (a changed
  `.dsl` under `architecture/`), a *This session* row and an "In this chapter" section. A group or an area
  is green when every change in it is a new chapter.

The lists follow *This session*'s Changed, so a plan session's come from its pushed branches; the
lines in a chapter always compare the worktree. `change-lines.js` decides, held by
`change-lines.test.mjs`.

### Chapter notes

A note on a chapter is for a session: the one the tab follows, which handles it as it handles a
note on a line in [the Changes tab](#the-changes-tab). It never reaches the Backlog app, and
Backlog's own Devbook notes do not show here. Selecting words opens the note box; it names the
section the selection starts in (`devbook.js` `noteSection`: the last heading at or before it, else
the chapter as a whole). **Save note** runs `backlog-changes`' `change-notes.mjs add --kind chapter`
with the session's terminal, transcript, entry, worktree, repository, branch and HEAD commit and the
selected words as its quote, into the Changes tab's file, so both tabs keep one list through one
script. With no session followed, or none in a worktree, the box says so instead.

The session's chapter notes list in the notes bar over the footer: open ones first, then the
resolved. **Send to session** types one line into its terminal (`hc send`), naming the chapter and
its section (`<path>#<slug>`) and the note id, with the `read` and `resolve` commands in full, then
marks the note sent; the note's words never go through the terminal, and a send that fails says
why under the notes. Once the session resolves it, the bar says *Resolved* within 2 seconds. A project manager follows the same rule for the notes left
on its own session. Counts in the tree, the header and on each section are the open chapter notes
of the repository, left from any of its worktrees; *Noted* marks the chapters an open note left for
this session is on.

The header's
verdict badge is the chapter's latest sync verdict — its file's own, else the most serious of its
sections' — and `unresolved` draws none:

| Verdict | Ink on surface |
| --- | --- |
| aligned | `#72C086` on `#1A3A22` |
| code-ahead | `#F0A868` on `#3D2E00` |
| spec-ahead | `#7FD1C1` on `#0A2C31` |
| conflict | `#EC8E97` on `#3D0A0D` |

The LINKS row lists, in this order:

| Chip | From | Opens |
| --- | --- | --- |
| C4 · element | the chapter's `c4` and `c4-touches` | the C4 view at that element |
| ADR nnnn | each decision record whose `related` names this chapter, the reverse scan; an org record under `adr/guidelines/` reads Guideline nnnn | that record |
| related, depends-on | the chapter's own `related` and `depends-on`, a citing decision not twice | that chapter |
| Entry · title | each open entry of a session in herdr, and the session's own, whose Devbook references name it; a `#brain:` one never | the entry in Backlog's Tasks |
| Open in Backlog | — | this chapter in Backlog's Devbook |

A chip whose target the tree does not hold is drawn faded and opens nothing. An entry chip opens,
and Open in Backlog is drawn, only where the Backlog app is set up — its `settings.json` is there,
read from disk without a call, whether or not it carries the Herdr mods grant. A chip opens a
chapter in the tab; an entry and Open in Backlog go to the app through its `backlog://window/…`
link (local ADR 0098 §10), handed to the system's own opener (`open-link.js`; herdr's `open_url`
takes only web links), since the Herdr mods grant may not call `open_window`. A selection in the body still posts its note to the section it starts in: its
range is the body's, and the title and `meta` block it starts after are added back.
`mods/backlog-devbook/reading-header.js` holds the header, the body's start and the links as pure
functions, held by `reading-header.test.mjs`; the verdict tones are `verdictTones` of
`backlog-theme.js`.

A decision record under `.devbook/architecture/adr/` (org ones under `adr/guidelines/`) or a debt record
under `.devbook/architecture/tdr/` reads as the design's Adr artboard instead of its Markdown. The header
draws a 52 px tile with ADR or TDR and the number in place of the kind tag, beside the title
without its `ADR nnnn:` prefix. The body, top to bottom:

| Part | Shows | From |
| --- | --- | --- |
| Track | Proposed → Decided → Built → Superseded, the current step filled in `#72C086` on `#1A3A22`, the ones before it in `#202023` | Superseded when the Status section, its dated amendment blockquotes included, says the record is superseded by another (a part superseded is not); Built when its own words, the blockquotes left out, say built or merged, not negated or still to come; else the Status section's first word (Accepted is Decided), and an org record's lead (Inherited is Decided) |
| Line | the date (`meta` `date`), Local or Org, Declined when it was, each plan the Status section names (`+tag` or `plan/<tag>`) and each pull request (`PR #n`, which opens on GitHub) | the Status section |
| Amendment | the sentence that says an amendment lands with its code, in `#7FD1C1` on `#0A2C31`, "open on this session's branch" when the branch changes the record | the Status section |
| DECISION | each `### n.` subsection of `## Decision` as a numbered row, marked amending (`#7FD1C1`) when the session's branch changes its text against the merge base, else built (`#72C086`) once the record is Built or Superseded, else planned (`#8595AD`) | `git show <merge-base>:<path>` |
| CONTEXT | the Context section's first paragraph; a debt record's "The debt" | the record |
| TOUCHES | `c4` elements in the accent, `c4-touches` plain, each domain chapter `related` names with the built/total of the section or rule it points at, then "builds on" the records `related` names and "cited by" the records whose `related` names this one; a chip opens its chapter in the tab | the tree's chapter models and their delivery |
| Whole record | a toggle that shows the record's Markdown, where a selection still opens the note box | — |

The track is the record's own Status section; the tab asks Backlog for no workflow state.
`mods/backlog-devbook/adr-view.js` holds the record's facts, track, rows, context and touches as
pure functions, held by `adr-view.test.mjs`; `adr-artboard.js` draws them.

A chapter whose own `meta` says `type: requirements` — Backlog's `requirements.<aggregate>.md` —
or `type: invariants` — its `domain.<aggregate>.invariants.md` — opens as the Requirement view,
the design's Requirement artboard; a Requirements (or Invariants) / Markdown switch under the
header reads it as Markdown again, where a selection still takes a note:

| Part | Shows |
| --- | --- |
| Count and bar | how many requirements (invariants) it lists, a 10 px bar stacked built, building and planned (and drift when one drifts), and each count in its state's colour with its meaning: tests linked (enforced), open entry or branch change, no tests yet (not enforced yet) |
| Sections | one row per `##` heading that holds rules: its name, the 7 px teal dot when the session's entry names it, a heading or a rule in it, or the session's worktree changes a heading in it, a 90 px built/building bar and `built/total`; rules above every `##` go under the title. The section picked, else the session's, else the first, is open |
| Rules | the open section's requirements (invariants), each with its 8 px state square and state word |
| Card | the rule picked: `Requirement: <title>` (`Invariant: …`) and its state chip, the SHALL sentence (the invariant's statement and its `Enforced at:` line), each `#### Scenario:` with **Given**, **When**, **Then**, **And** in the accent, and chips for each open entry of a session in herdr, or the session's own, whose Devbook references name the rule, a heading over it or its file; its tests (`Tests · n linked`, or "none linked yet"); and its feature — the first `related` of the rule or the nearest heading over it that lists one, a features chapter first |

The states are the tab's delivery states below, from the same tree read; an entry chip opens the
entry in Backlog's Tasks and the feature chip its chapter in the tab.
`mods/backlog-devbook/requirement-view.js` reads the chapter as pure functions, held by
`requirement-view.test.mjs`;
`requirement-pane.js` draws it.

A context's Behaviour row opens the Behaviour view, the desktop's Behaviour page: every
`features*.md`, `requirements*.md` and `scenarios*.md` straight under `domain/<context>/` as one
graph. A features, requirements or scenarios file in a deeper folder keeps a row of its own.

| Part | Shows |
| --- | --- |
| Files | a chip per file the graph is read from, with its open notes and the teal dot when related to the session; pressed, it opens the chapter |
| Roots | Features, Requirements and Journeys, each with its count; Unfold one level and Fold all |
| Source | where the proof came from: the trace's commit, run and testing level, the run committed beside the scenarios file, or no evidence yet |
| Features | each with its first sentence, sub-feature count and the weakest mark of its requirements; unfolded, its text, its requirements and the journeys that walk it |
| Requirements | each SHALL sentence under its feature, or *No feature*, with its highest linked level and how far its proof reached: no test, failed, unit only, linked, passed or proven; a chip per mark narrows the list. Unfolded, its flags, its cases and a link to its chapter; a case shows its steps, or the journey part that proves it |
| Journeys | each with its last run: never run, stale, failed or passed; unfolded, its numbered parts with their steps, screenshot captions and the cases they prove. A stale one names the signature its page has now and the one its run proved |

A requirement belongs to the first feature whose `related` names it or a heading over it, or that
its own or such a heading's `related` names. The marks are the row of the trace the Quality area
reads; a journey's run is the `run.json` published with that trace, or without a readable trace with the newest
run there, else the one beside the scenarios file. A run holds only while its signature is the page's, worked out as devbook's
`signature.mjs` does and held to its shared vector, frozen in `tests/fixtures/frozen-devbook`; a journey
that imports `data` sets reads stale, since the tab does not read those files. A `Proved by:` line naming another
context's journey is not followed. Screenshots and a
feature's diagram are not drawn here: the desktop draws them. The list draws 120 lines at a time,
since herdr stops a render that runs too long.
`mods/backlog-devbook/behaviour.js` reads and joins as pure functions, held by `behaviour.test.mjs`;
`behaviour-pane.js` reads the files and draws.

A numbered arc42 chapter, `.devbook/architecture/NN-*.md` with NN from 01 to 12 — the quality chapter
only when it does not open as the Quality artboard below — opens as the arc42 view,
the design's Arc42 artboard; an arc42 / Markdown switch under the header reads it as Markdown
again. A selection takes a note in either, left on the section it starts in:

| Part | Shows |
| --- | --- |
| Breadcrumb | the chapter as `05 Building Block View`, then `›` and the picked section; the chapter's name shows the whole chapter again |
| In this chapter | each `##` and `###` (indented), `C4` beside one whose own lines hold a C4 image; a row shows only that section, its subsections included, and picked again the whole chapter |
| Body | the chapter's Markdown, split at each `![title](c4:<view>)` line outside a fence, which becomes a dashed card — C4, the title, "· embedded view" and Open view → |
| Modules | after the own lines of a `##` or `###` — a deeper heading's lines counted with it — that names two or more of the repository's own contexts — a `Backlog.Modules.<Name>` (in a diagram fence too) or a link into `domain/<context>/` — "MODULES · DESCRIBED IN THEIR CONTEXT" and a chip per context opening its `domain/<context>/context.md`, teal when "This session" holds it; a heading's `meta` `related` is no listing, and a module with no context draws no chip |

Open view opens the C4 view below at the view's level and scope. A dynamic or deployment view,
a key the workspace does not define, or a session with no worktree still reads as Markdown: the
chapter under `architecture/c4/` named for the view, or whose `c4` lists it, else this chapter switched
to its Markdown.
`mods/backlog-devbook/arc42-view.js` reads the sections, breadcrumb, blocks and modules as
pure functions, held by `arc42-view.test.mjs`;
`arc42-pane.js` draws them.

arc42's quality chapter (`10-quality…`) opens as the design's Quality artboard when its Quality
Scenarios section holds a table. The chapter's opening caveat is a banner, then a count of the
scenarios, proved and unproved, then one card per table row: the id in the accent, the quality
attribute, its state, and the target, with the scenario as the card's tooltip. A bullet under the
table that opens with a scenario's id in bold (`- **Q9:** …`) shows inside that card; the
section's other words follow the cards, and a toggle shows the whole chapter, where a selection
still opens the note box.

| State | When | Colour |
| --- | --- | --- |
| proved | a `tests:` entry of the chapter or its Quality Scenarios section, or the `tests:` of a heading of its own, names the id; a journey (`type: scenario`) whose `related` names the chapter carries it; or a line of a test file that names the chapter's file carries it — each shown in a dim "Proved by" line under the target, a journey opening in the tab | `#72C086` |
| unproved | nothing names it | `#8595AD` |

An id is matched as a whole word, so Q1 is not named by Q10. There is no partly state: the chapter
holds nothing that would set one. The test lines are `git grep -n -i -F <chapter file name>` over
the worktree's test files (`tests/`, `test/`, `*Tests/`, `*.test.*`, `*.spec.*`, `*Tests.cs`, `*_test.*`,
`.devbook/_tools/` left out), kept a minute; the default branch read with git has no worktree to
grep, so there only the chapter's own `tests:` and journeys prove a scenario. `mods/backlog-devbook/quality-view.js` reads the
chapter, the journeys and the test lines as pure functions, held by `quality-view.test.mjs`; `quality-artboard.js` reads the worktree and draws it.

A chapter whose own `meta` says `type: model` — Backlog's `model.md` and `model.<aggregate>.md` —
opens as the design's Model artboard, four tabs under the header:

| Tab | Shows | From |
| --- | --- | --- |
| Diagram | the chapter's Mermaid `classDiagram` on the diagram surface below, laid out from a graph: each aggregate root in the accent with its first four members (`name : Type`) and "+ N fields" (and "+ N methods"), the first root in the top rank; entities on a solid edge and value objects in teal in the ranks under it, any other stereotype solid and a class with none (another context's type) dashed; each relation between two of them a connector labelled with its far end's cardinality and its words ("0..*  contains"), an arrow on `-->` and `..>` only; each enumeration a dashed tag. Picking a box or a tag shows all its members under the surface | the `mermaid` block under `## Model diagram`, else the first `classDiagram` |
| Fields · n | one row per `###` group of `## Fields` — its name, its field count and how many of the invariants its `Rules:` links name are enforced: "n enforced" in `#72C086`, "e/n enforced · k open" in `#F0A868`, "—" when it links none; a row opens to the group's question and each field with its meaning | the invariants pages the links point at, a link to a heading naming every invariant under it |
| Invariants · e/n | the matching invariants page's invariants under their headings, each enforced (`#72C086`) or open (`#F0A868`) by its `Enforced at:`; a row, or "Open the invariants page", opens that page in the tab | `domain.invariants.md` beside `model.md`, `domain.<aggregate>.invariants.md` beside `model.<aggregate>.md` |
| Source | the chapter as Markdown, where a selection still opens the note box | — |

The arrows read are `*--`, `o--`, `-->`, `..>`, `<|--` and `<|..`, each also written the other way
round (`--*`, `--o`, `<--`, `<..`, `--|>`, `..|>`), and the plain `--` and `..`, each with its
cardinalities and label; the whole of a composition, the source of an association and the parent
of an inheritance is its top end. A two-way arrow is not drawn. The invariants pages are read from the
worktree, else from the default branch with git. `mods/backlog-devbook/model-view.js` reads the
diagram, the graph, the groups and the tallies as pure functions, held by `model-view.test.mjs`,
which also reads Backlog's Task model as frozen in `tests/fixtures/frozen-devbook/`; `model-artboard.js` reads the pages and draws it.

A note saved here is the session's to handle ([Chapter notes](#chapter-notes)), never a Backlog
Devbook note, so `handle-remarks` does not see it. The Instructions folder, whose root is the whole
clone, is not listed.

`mods/backlog-devbook/devbook-source.js` holds the chapter model — the folder, the display name,
the fenced `meta` block under each heading (`type`, `status`, `tests`, `related`, `depends-on`,
`c4`, `c4-touches`, `code`, `date`), the heading tree with its slugs — and the status words and
tones ported from `DevbookStatus.cs`, held by `devbook-source.test.mjs` over the fixture devbook in
`tests/fixtures/devbook/`. `mods/backlog-devbook/devbook.js` holds the tree and the sections a
note is left on, held by `devbook.test.mjs`.

Every requirement, invariant and chapter has one delivery state, on one scale every view of the tab
draws; Drift outranks Built, and Built outranks Building:

| State | When | Colour |
| --- | --- | --- |
| Built | a requirement's `meta` lists `tests:`; an invariant's `Enforced at:` names a place, not `open` | `#72C086` |
| Building | an open entry of a session in herdr — its status as `read_item` or `transition` last answered it, anything but done or archived, not only in progress — names it in its Devbook references, a heading over it or its file, or the session's branch changes its file | `#7FD1C1` |
| Planned | neither | `#8595AD` |
| Drift | its latest sync verdict is `code-ahead`, `spec-ahead` or `conflict` | `#F0A868` |

The verdicts are the local runs', not the Markdown's: `<home>/backlog/sync-verdicts.json`, the file
`DevbookSyncVerdictStore` writes when a run's `finish_run` carries verdicts, its rows for this
repository, each chapter path keyed the way `DevbookChapterKey` keys it (`.devbook/domain/…` as
`.domain/…`). A missing file means no verdicts. A chapter, and each heading over requirements or
invariants, rolls them up as built / building / total: built is the requirements whose `meta` lists
`tests:`, out of every requirement.
`mods/backlog-devbook/delivery-state.js` derives the states as pure functions, held by
`delivery-state.test.mjs`. The tab reads them from the Markdown it shows, the worktree's or the
default branch's. The verdicts file is `~/.claude/backlog/sync-verdicts.json`, the branch's files
are its diff against `origin/HEAD` (else its upstream), uncommitted and untracked files included,
for a worktree only, and the open entries are those of the agents herdr runs on the same
repository, each read off its transcript at most every five minutes, no new one begun once a tick has spent a second. An
entry in progress that no session open in herdr works on marks nothing.

`mods/backlog-devbook/navigator.js` turns the tree, the delivery and the reader's choices into the
area menu, the toggles and the rows, held by `navigator.test.mjs`. An area is a chapter's
folder; C4, a view of Architecture, and Quality, a view of its own, hold no chapter. A toggle counts
each requirement and invariant, and a chapter as one in its own state when it has none or when no
rule of it carries that state (a verdict on the file). The kind tags are
CTX (`context.md`, `dependencies.md`), DOM, MOD, INV, BEH, and on a chapter opened from it FEAT, REQ
and SCN, in the domain, and ADR, C4, QS
and ARC in arc42. Every colour is a token of `backlog-theme.js`: `delivery` for the scale, the
track and a hidden state's dot, and `statusTones` for the pills.

The diagram views draw on one surface, the design's Model and C4 artboards, in gpui-kit with no
browser and no image: a `#18181B` panel with a 1 px `#353539` edge holding boxes (a stereotype
line, a title, body lines; a solid, accent, teal or dashed edge), orthogonal connectors with an
arrow head and an optional label, and dashed tags. A box that carries a delivery state is drawn on
the scale above instead: built a `#72C086` edge, building `#7FD1C1` on `#0A2C31`, planned a dashed
`#8595AD` edge with no fill, drift `#F0A868`, its word under the body. Boxes are placed by
coordinates, or laid out from a graph — nodes, directed edges, an optional root and tags — by a
layered layout the model, C4 and state views share:

| Step | What it does |
| --- | --- |
| Ranks | top to bottom along the edges, each node at its longest path from a source; the root, when one is named, in the top rank, every edge into it turned round; a cycle broken by turning each back edge a depth-first walk finds round, its arrow still at its own target |
| Order | barycentre sweeps, down then up, keep the order of each rank with the fewest crossings |
| Boxes | as wide as their widest text (112 to 280 px), as tall as their parts; each pulled toward its neighbours' centre, 24 px apart, ranks at least 48 px apart |
| Connectors | out of a box's bottom, into the other's top, ports spread along the side; each sideways jog on its own track in the gap between ranks, and an edge across several ranks through a slot of its own in each, so no connector crosses a box |
| Labels | beside the longest segment where the label overlaps no box and no other label, else beside the next |
| Tags | in rows under the graph, as wide as it is |

The surface opens fitted, never past 100%; − and + walk the zoom steps (10% to 300%),
the percentage goes back to 100%, Fit shows the whole diagram, never past 100% either, a
different diagram handed to the surface is fitted afresh until the reader zooms or pans, and
Open full size runs `backlog-area.tools-full`, which shows the Tool panes full screen exactly as their strip's own
button does and reads Exit full size while it is. Dragging pans, Ctrl (⌘) with the wheel or a pinch
zooms about the pointer, and a press that does not drag is hit-tested. `mods/backlog-devbook/diagram.js`
holds the geometry — box sizes and styles, routes, heads, labels, bounds, fit, zoom and hit-testing —
as pure functions, held by `diagram.test.mjs`; `diagram-layout.js` lays a graph out into it, held
by `diagram-layout.test.mjs`; `diagram-view.js` draws it.

In any chapter but a decision or debt record and the quality chapter, a `mermaid` fenced block that
opens with `sequenceDiagram`, `stateDiagram-v2` (or `stateDiagram`), `classDiagram` or `flowchart` (or `graph`) draws in place of its source, the design's Diagram artboard; the words around it stay Markdown a note can be left on,
and any other block, such as `gantt`, stays its source. A `classDiagram` in a `type: model` chapter stays
source there too, since the Model artboard draws it. In the arc42 view the blocks draw inside its
Markdown blocks, and its Markdown switch shows every one as source. Each block is a card with three
tabs:

| Tab | Shows |
| --- | --- |
| Diagram | a sequence: a header per participant across the top, a dashed lifeline under each, each message on its own row numbered from 1 with its label above its line and a head at its receiver (`->>` filled, `->` none, `-x` and `-)` filled too; `-->` dashed), a self-message as a hook on its lane's right with its label beside it, a label over 44 characters cut with an ellipsis; fragments, notes and activations are left out. Step through ▸ lights one message at a time in `#F2C14E`, ◂ and ▸ walk them and Done shows them all again. A state diagram: its states as rounded boxes laid out by the layered layout above from `[*]` (Start, at the top) to End, each transition a connector labelled with its number and words, on the diagram surface. A class diagram: read by the Model artboard's parser (`model-view.js`) and laid out by the layered layout as the Model artboard lays its own out — each aggregate root in the accent with its first four members, entities on a solid edge, value objects in teal, another context's types dashed, each relation a connector labelled with its far end's cardinality and words, enumerations as dashed tags. A flowchart: each node a box with its label, its innermost subgraph's name above it, a subgraph a link names a dashed box, each link a connector with its words, a dotted one dashed, `<-->` with a head at both ends; it runs top to bottom whatever direction it names, and node shapes, styling and `~~~` links are not drawn; `==>` is a plain line, `--x` and `--o` end in an arrow head, and a link's words over 44 characters are cut. One with a statement that cannot be read, over 200 nodes or 300 links, or wider than 9000 px shows its source under a line that says why |
| Steps · n | the messages or transitions as a numbered list, `from → to` over the whole label; a message opens lit in the Diagram tab. A class diagram's tab is Relations · n: each relation `whole → part` (`source → target`, `parent → child`) with its cardinality and words, else its kind. A flowchart's is Links · n |
| Mermaid source | the block as written, in mono |

A step the session's branch changes is drawn in `#7FD1C1`: a message or transition whose line no
block of the same kind holds in the chapter's merge-base copy (`git show <merge-base>:<path>`, every
step when the chapter is new on the branch), and in a state diagram the state it enters — the one it
leaves when it enters End; the Steps
tab adds the amber change line. A class relation is changed when no class block of the merge-base copy has
one with the same ends, kind, cardinalities and words, and a flowchart's link when none has the same
ends, line, heads and words; the node a changed link enters is teal. For a class relation only its Relations row shows it, the drawing
none. Under the body, DIAGRAMS IN THIS CONTEXT lists every Mermaid block in the
chapters of the same context — the bounded context under `domain/`, else the devbook folder — with
its kind (SEQ, STATE, CLASS, FLOW, ER, MMD), the heading it sits under and its chapter, read from the
worktree and kept 30 seconds, and only for a chapter that draws a diagram. A sequence, state,
class or flowchart row opens that block's view, the card alone with Whole chapter to go back, until another
chapter opens; any other row, one in a record or the quality chapter, and a class row in a model
chapter open its chapter. `mods/backlog-devbook/diagram-blocks.js`
finds and parses the blocks, lays a sequence out and finds the changed steps as pure functions,
held by `diagram-blocks.test.mjs`; `flowchart.js` reads a flowchart, held by `flowchart.test.mjs`; `diagram-block-view.js` draws them.

The C4 view, the design's C4 artboard, takes the reading pane in place of a chapter; opening a
chapter closes it, and that chapter's back bar opens it again. The C4 row of the Architecture list opens it where it was last left, at Context the first time; a
C4 card's Open view at its view; a C4 link chip at its element — a component at Components, a
container at Containers, anything else at Context. Top to bottom:

| Part | Shows |
| --- | --- |
| Header | `.devbook/architecture/workspace.dsl › <focused element>` in mono, then C4 and the scope's name with its level: `Desktop App — components` |
| Level switch | Context / Containers / Components / Code, the level shown filled in the accent |
| Focus | the focused element's name, `[Container: ASP.NET Core]`-style kind and technology, its state, and its description |
| Diagram | the level on the diagram surface above: Context the software system with the people and systems it relates to; Containers its containers inside its dashed boundary, the people and systems around it; Components the focused container's components inside its dashed boundary, the containers, people and systems around them; Code the focused element's types, below |
| Relationships | a press on a connector lists the relationships it stands for: from → to, the description and the technology |
| Legend | built · code maps, building · this branch, planned · no code yet, drawn on the scale above; not at Code |
| DOCUMENTED BY | a chip per chapter whose `c4` — its own or a section's — names the focused element, a C4 chapter first, then arc42, the domain and the decision records; a chip opens its chapter |

A press on a box focuses its element, the boundary its scope, so a container picked at Containers
is the one Components draws; a level that has nothing inside its boundary says so and offers the
containers that hold components. The model is the Structurizr DSL the repository keeps:
`.devbook/architecture/workspace.dsl` and every `!include` it names, the generated
`c4/generated/containers.dsl`, `components.dsl` and `code.dsl` among them, read from the worktree —
or, for a session without one, such as a project manager's, from the remote's default branch in its
checkout (`git show origin/HEAD:<path>`, else `origin/main`), the level switch saying
`workspace from <ref>` (`c4-source.js`, held by `c4-source.test.mjs`) —
with `!identifiers hierarchical` — each element's id, kind, name, description, technology, tags and
parent, the relationships and the views; deployment environments are skipped. A relationship is
lifted to the box each end is drawn as at that level, and the ones between the same two boxes are
one connector, its label the first description cut to 34 characters with `(+n)` after it. The
children inside a boundary are laid out with the layered layout, its connectors on tracks 5 px
apart, the ones no relationship inside joins in rows under it — at least four to a row, about
√(2n) for many, as wide as the graph above — and the boundary is then laid out as one box among the
elements around it, a connector to a child ending at its edge. The workspace's view of the level at
its scope (`component backlog.desktop …` for the desktop container's Components) applies its
`exclude` list: an excluded element, what lies inside it, and every relationship touching either
are left out, and `exclude a -> b` drops that relationship. A block comment may follow a string
on its line, and `-> b` inside an element's block takes the element as its source.

| State | When |
| --- | --- |
| building | the element's code paths — the `code` of every chapter, or chapter section, whose `c4` names it — hold a file the session's branch changes, the tab's delivery read of the branch |
| built | one of them exists in the worktree: `git ls-files --cached --others --exclude-standard -- <paths>` |
| planned, dashed | it has code paths and none exists; one with none takes its children's state, building or built when one child is, planned when every child that has one is; one with neither is planned when its description says "not built" |

A person and an external system take no code paths, and an element with no state is drawn plain,
the focused one in the accent. The model and the states are read each time the view opens.

Code draws the focused element's code the way the desktop's C4 zoom does since its lenses landed
(local ADR 0090 §3). It reads the C# that `git ls-files` lists under the element's code paths,
`bin/` and `obj/` left out and at most 1,500 files, and falls back to the Mermaid `classDiagram` of
the element's generated code view: the `image` view in `c4/generated/code.dsl` scoped to it, whose
`mermaid` line names a file under `c4/generated/code/`. An element with neither says so and offers
the elements that have code, its own descendants first. The code is read when Code is first shown
for an element, and again each time the view opens.

| Part | Shows |
| --- | --- |
| Lens | Domain / Application / Everything. Domain is the default when a base list names `IAggregateRoot`, `AggregateRoot`, `ImmutableAggregateRoot`, `IEntity` or `Entity`, or a record or record struct has a `static Create` returning `Result<Self>` — a value object, which carries no marker (in the Mermaid, an `aggregate root`, `entity` or `value object` stereotype); Application otherwise. Everything is never the default |
| Detail | Names / Public / All, shared by every lens and kept while the view is open: Names draws the stereotype and the name, Public adds the public members, All every member. Below All, a type that is not public or is nested is not drawn |
| Tabs | Domain: one tab per aggregate root, holding the root and the types it reaches over holds uses without entering another root, with other roots and shared types it holds drawn dashed by name as stubs; then Shared, the types two aggregates reach; then Unowned, the marked types no root reaches. Application: the types Domain does not draw, one tab per namespace, titled without the leading part every namespace shares. Everything: one tab with every type and every use. A tab with nothing to draw at the detail is left out; more than eight tabs become a picker, the tab shown and a list that opens under it |
| Diagram | the tab on the diagram surface, laid out as a boundary's children are: a root in the accent, a value object in teal, any other type solid, a stub dashed, each box's members cut at twelve lines with "+ n more". Only inherits (labelled "inherits") and holds draw as arrows, never into an enum; every other use is a count badge at the end of the type's title. Everything draws every use, a reference labelled "uses". A tab of more than 200 types or 300 uses is not drawn, since laying it out would hold the window for seconds: it says how large it is and what to pick instead |
| Picked type | a press on a type shows its stereotype, files, every member, and the types its badge counts; a press on a stub opens the tab that draws it in full |
| Footer | how many types were read from how many files in which folders, and how to read an arrow and a badge |

A use is read from syntax alone, like the desktop's reader: inherits when the base list names the
type, holds when the declared type of a field, a property or a record's positional parameter names
it (type arguments included), references anywhere else, the strongest kept per pair; a name resolves
to the type of that name nested in the reading type, then in its namespace, then in one over it.
Partial types merge. In the Mermaid an inheritance is inherits, a composition, aggregation or
association holds, anything else references.

`mods/backlog-devbook/c4-model.js` parses the DSL, lays each level out and derives the states and
DOCUMENTED BY as pure functions, held by `c4-model.test.mjs`, which also reads Backlog's
workspace as frozen in `tests/fixtures/frozen-devbook/`; `c4-code.js` reads the C# and the generated Mermaid, groups the lenses' tabs and lays a
tab out, held by `c4-code.test.mjs`, which also reads Backlog's generated Work code view, frozen
there too; `c4-artboard.js` reads
the worktree and draws it, and `c4-open.js` holds the three ways in.

## Artifacts

`backlog-artifacts` is the tool panes' Artifacts tab, the design's Artifacts artboard: the artifacts
the session published, each a claude.ai artifact link with its title and type, and a preview of the
one picked. herdr shows no web page, so the preview is what Power Tools File Editor's HTML preview
gives a mod instead. It follows the session picked in the menu (`backlog.selectedSession`), else
the focused tab's agent, and reads its transcript as `backlog-session` does. Its tab is drawn while
the transcript lists an artifact (`artifacts.js` `hasContent`), judged once the transcript is read to
its end.

| Artifact | Found in the transcript as | Preview |
| --- | --- | --- |
| A page published from a local HTML file | an `Artifact` publish with a `.html` `file_path` | a still picture of its first viewport, taken with the desktop's headless Chrome by `html-preview.py` (Python 3.9+, Chrome, Chromium, Brave or Edge); Refresh takes it again |
| A page published with the artifacts connector | a `publish_files`, `publish_version`, `edit_version` or `create_from_type` result naming its url (`artifact-publish.js`) | the same still when `publish_files` sent an `index.html`, until the page is changed another way; else none: Open in browser |
| An artifact made from a type | an `Artifact` publish with `type_url`, its type named by the session's quickstart | none: Open in browser |
| A Claude Doc | a publish from the Docs type, or a Claude Docs connector result naming the doc's `frame` | its Markdown, once the session exported it with `format: "markdown"` |

A plan session lists its own artifacts and each entry's, grouped by entry with the plan's first:
a `backlog-desktop` entry's sub-agent transcript (`subagents/agent-<id>.jsonl`, named by its
`.meta.json` description; a nested helper or one with no worktree is no entry) and a
`backlog-herdr` entry's child terminal — `parent` the plan, labelled `backlog.entry` — by its
`claude.session`, at most
three entry transcripts read a tick; a link an earlier group lists is not repeated. A project
manager's tab says it publishes nothing itself.

Open in browser opens the claude.ai page of every artifact. The last one published comes first.
A still lives in its own folder under the app's `data/backlog-artifacts/` until the tab leaves the
session or the conversation; the next start removes any an earlier run left. One still is taken at
a time. `mods/backlog-artifacts/artifacts.js` folds the transcript, held by `artifacts.test.mjs`;
`CHANGES.md` says what was taken from File Editor.

## The Delivery tab

`backlog-delivery` is the Delivery tab of the tool panes, the design's Delivery artboard: the one
delivery run of the task session picked in the menu (`backlog.selectedSession`), else of the
focused tab's agent, read from [the run files](#the-run-files), so it works with the Backlog app
closed. Its tab is drawn while the worktree has a run naming the session — not merely the newest run
there — or the pick is a run question (`delivery.js` `hasContent`), and its title carries a working
dot while that run is in progress.

| Shows | From |
| --- | --- |
| A header: the run's title, flow · kind · branch → base, time elapsed and a status chip (Running, Needs you, Landing — Personal Validation parked on a draft into a `plan/` branch, which execute-plan merges itself —, With project manager — such a gate while Backlog holds it for the project manager —, Blocked, Parked, Done) | the run files of the terminal's worktree (`git rev-parse --show-toplevel` of its folder): the newest open run naming the terminal's `claude.session`, else the newest naming it, never another session's; the kind from the run context, else the change kind; the branch from `git branch --show-current` and its base from the branch's pull request (`gh pr list --head`), every minute |
| A phase stepper in the run's engine order — Update Base, Scope, Plan, Implement ⇄ Review (Implement and Review folded into one loop step with its slice and round), Build & Test, Verify, Spec Check, Ready, Personal Validation (a dashed gate in the needs-you colour), Create Pull Request, Report Back, Summary — each done, skipped, under way or to do, with the time a finished step took | the shown run's files, read again every 3 seconds while the window shows, so a stage that moves redraws the tab; the worktree's runs are listed again every 15 seconds |
| The detail of the step the run stands at: who ran it, model, effort, round and mode as chips; the slices its executions name; the run's latest moves; and **Open in Backlog** (`backlog://window/sessions`, through `open-link.js`), only where the Backlog app is set up: its `settings.json` holds the Herdr mods grant | each stage's recorded `execution` (`agent` or `skill`, `model`, `effort`, `round`, `mode`, `slice`, `runs`); nothing the run did not record is drawn |
| A callout while Personal Validation waits on the person, or while Backlog holds it for the project manager first, which the person may overtake; its **Approve** answers Backlog's question (`answer_question`) for a session at work, which waits on that answer, and otherwise types the approval into the session's chat (`hc send`): at its prompt while it is idle, or mid-turn, naming the run, while the gate is held or its question was dismissed. The run's files are read again at the press, and a gate decided since is left alone. With a question box open, or a session at work on anything else, it says why in the callout; and its **Open session** selects the session in the menu (`backlog.selectedSession`) and focuses its terminal | its stage under way or blocked, or a pending decision recorded, with no approval or rejection yet and the run not done or cancelled; the open question and the hold from the run file's `validationQuestion` |

Below 560 px the stepper stacks above the detail, so the tab reads at the tool column's 280 px
minimum. A plan session runs no flow itself, so this tab has no content for it — its entries are
[the Plan tab](#the-plan-tab)'s — and a project manager or a scout runs none either. A session whose pane has
no folder is read at its terminal's. Token counts and a pull request's checks are not drawn.

With `questions` [off](#a-mods-grant-on-backlogs-listener) the callout stays, since it comes from the
run files, but **Approve** never calls `answer_question`. A gate Backlog asks about in a session at work
is then approved as a held one is: the reply is typed into the chat mid-turn.

A delivery run's sub-agent card in the chat opens this tab ([The chat](#the-chat)).
`mods/backlog-delivery/gate.js` picks the run and holds the gate's rules and its Approve, and
`delivery.js` folds the stages into the stepper and reads the header and detail, both held by
`delivery.test.mjs`.

### The run files

`mods/backlog-delivery/runs.js` answers a worktree's delivery runs, and one run by id, from the
files the delivery surfaces write on this computer. The Delivery and Plan tabs, Projects,
Notifications and the chat read through it, the last three through byte for byte copies
(`tests/shared-copies.test.mjs`). It only reads: no file is written, moved or deleted.

| Written by | File |
| --- | --- |
| The Backlog app | `~/.claude/backlog/<key>/runs/<runId>.json` |
| The dashboard plugin | `~/.claude/delivery-surface-dashboard/<key>/runs/<runId>.json`, or `runs/<runId>.json` in the folder `DELIVERY_SURFACE_DASHBOARD_STATE_DIR` names |

`<key>` is the worktree's folder name and eight hex digits of its path's SHA-1. The path is hashed as
the session spelled it, so a Windows worktree has two keys, `D:\a\b`'s and `D:/a/b`'s, and both
folders are read. The dashboard files a
run under the folder it was started in, so the clone's folder is read beside the worktree's: a run
there counts when it names a session of this worktree. In the clone itself, a run only the dashboard
wrote counts when it names one of the clone's own sessions, or none. A run both surfaces wrote is
shown once: the two files hold the same skill, start within five minutes of each other and share a
session, or lie in the same folder and name none. An unknown field is ignored, and a file that cannot
be read is skipped alone. Not read: the dashboard's folder under another Claude account's
`CLAUDE_CONFIG_DIR`, and the older `orch-dashboard` folder.
`runs.test.mjs` holds it against recorded files.

## The Plan tab

The same mod with `props.view: "plan"` is the Plan tab, the design's Plan artboard: the plan a plan
session runs, from [its plan file](#the-plan-file), drawn only for a plan session (its title or launch names `execute-plan`, or herdr
entry sessions hang under it). Its title carries done/total, e.g. *4/9*.

| Shows | From |
| --- | --- |
| A header: the plan's name, its `plan/` branch → base when the entries' pull requests target one, when its file was written (*Plan file written 5 min ago*), the current wave of all, and a status chip (Running, Needs you, Waiting, Done) | the plan file of the plan's `+tag`, every 15 seconds; the base from the plan checkout's `origin/HEAD` |
| A segmented progress bar and its counts — done or merged, working, needs you, waiting — in the state colours | each entry's status in the plan file, its run ([the run files](#the-run-files) of its session's worktree) and its pull request |
| A callout per entry whose Personal Validation waits on the person, naming its draft pull request; **Approve**, for an entry that is a herdr session, answers the gate the same way, and **Open session** selects that entry's session in the menu (`backlog.selectedSession`) and focuses it. A run parked on an open draft into a `plan/` branch is no such wait unless its session is blocked on the person or Backlog asks the person at its gate: branch landing marks it ready and merges it itself once its checks pass, so the entry counts as working — while Backlog holds its gate for the project manager too, which only that entry's Delivery tab offers to approve — and the closing pull request stays the person's gate | the entry's run and its pull request (`run-state.js` `landsItself`); blocked when herdr reports the session blocked or `backlog.needsYou` lists it |
| The entries in waves — an entry waits for the latest wave it depends on, plus one — each with its state dot, title, flow · stage (with slice and round) · what it needs, points while nothing runs it, and its pull request (`draft #n`, `#n open`, `#n merged`) or *queued* | `after` resolved against the plan's own entries by id (an edge outside the plan does not count); the session from the herdr terminal whose `backlog.entry` label is the entry's id, else the plan transcript's sub-agent named `<n> - <Title>` for it — an exact title first, a name cut to 60 characters only as a prefix, each session given to one entry — and a session that matches no entry listed under *Other sessions*, counted in no total; the pull request from `gh pr list --head <branch>` in that worktree, every minute until merged |

A plan's sessions are the plan transcript's sub-agents that worked in a worktree
(`subagents/agent-<id>.meta.json`, `backlog-desktop`'s `execute-plan`) and the herdr terminals
whose `parent` is the plan and that carry `backlog.entry` (`backlog-herdr`'s). With no plan
file, or one it cannot read, the tab lists those sessions, with their runs, in one group. Rows are display only: a click on one
moves to no session, so the menu's pick and the focused tab stay together. Token counts and pull request checks are not drawn. `mods/backlog-delivery/plan.js` builds the waves and rows, held by `plan.test.mjs`.

### The plan file

A plan's entries reach the IDE through one file per plan, which the IDE defines (local ADR 0094 §29):
`<herdr app home>/backlog/plans/<tag>.json`, the tag without its `+`.

```json
{
  "version": 1,
  "source": "backlog",
  "tag": "herdr-sources",
  "title": "The herdr IDE reads its own sources",
  "writtenAt": "2026-12-22T09:00:00Z",
  "entries": [
    { "id": "…", "title": "…", "type": "prompt", "status": "in-progress", "effort": 3, "after": ["…"], "repo": "JSdotNet/Backlog" }
  ]
}
```

`status` is `draft`, `ready`, `in-progress`, `done`, `archived` or `unknown`; `after` holds the ids of
the entries it waits on. `backlog-herdr`'s `execute-plan` writes it at each read of its plan, and any
other source may write the same file: the IDE reads no meaning into `source`. The Plan tab and
Projects read it through `mods/backlog-delivery/plan-file.js`, the second through a byte for byte copy
(`tests/shared-copies.test.mjs`), and neither asks the Backlog app
(`tests/backlog-contract.test.mjs`). It only reads.

| The file | Shows |
| --- | --- |
| Read | its entries. It is as fresh as its last write, so an entry whose pull request has merged counts as done, and one whose run is open as under way, unless the file has it done or archived; a merge once seen still counts after its session closed, until herdr restarts |
| Missing | the plan's sessions, and *No plan file yet* |
| Not JSON, or not a plan file | the plan's sessions, and that its file cannot be read. A read caught during a write is tried again first |
| A later `version` | the plan's sessions, and that the IDE needs an update |

The file has no blocked state. A draft into the `plan/` branch that `execute-plan` gave up on therefore
reads as working while its session asks nothing.
`plan-file.test.mjs` holds the reader, and `tests/backlog-contract.test.mjs` holds it against the writer.

## The Evidence tab

`backlog-evidence` is the tool panes' Evidence tab: the files the followed session's runs left under
its worktree's `.evidence/`, the layout the repository's evidence procedures write
(`.agents/skills/test-evidence.md`, `publish-evidence.md`), listed by what they say rather than where
they are, with a preview of the one picked. It
follows the session picked in the menu (`backlog.selectedSession`), else the focused tab's agent,
in the checkout that session works in now, found as [the Changes tab](#the-changes-tab) finds it:
the transcript's latest main-thread cwd, then its `sessions/<pid>.json` cwd, then the pane's, then
`git rev-parse --show-toplevel`. Its tab is drawn while it lists a file, or while the session
branch's evidence branch is on origin and not fetched yet (`evidence.js` `hasContent`).

Its first line says how much needs a look — *2 things to check*, or *Nothing failed.* once every
result is read. Under it each file is one row, in plain words with its result (*Test run: 32,386
passed, 38 skipped*) over its path. The first row of the first section opens by itself.

| Section, in this order | Holds |
| --- | --- |
| Check these | a test run or build that failed, a command that exited badly, a check not met, a trace with a changed rule not shown to work, a published run with a failed claim, a result that could not be read or was cut off |
| Screenshots and recordings | pictures only a person can judge |
| Failed on purpose, before the fix | a failed run under a `red/` folder, or named `red.*`, `red-run*` or `*-red.*` |
| Passed | the results with nothing wrong |
| Other files | notes, logs and data that hold no result |
| Earlier runs and published copies | every publish run but the newest, and a published copy of a file listed above it |

A section of more than six rows starts folded, except the first; the last always does. A click on a
heading folds and unfolds it.

A result is read from a TRX file, a TAP run, a `dotnet` test or build log, a log's last `EXIT=<n>`,
a run's `trace.json` or `manifest.json`, and a JSON file with a `failures` list. A log's runs and builds
are added up, so one failure in it counts. A trace counts only
the rules its change touched, and only when it was compared with a base.

| File | Preview |
| --- | --- |
| Image | drawn at the pane's width |
| A result | what failed, by name, then the file's text; a TRX file shows the names alone |
| `trace.json` | each rule the change touched, with what is missing: no test linked, its test not run, skipped or failed, or its proof |
| A run's `manifest.json` | its branch, commit, time and depth, with each item's outcome and claim; every file of the run shows the claims its manifest makes for it |
| Markdown | rendered |
| Any other text: `.txt`, `.log`, `.json`, `.jsonl`, `.tap`, `.xml`, `.patch`, `.diff`, `.yml`, `.yaml`, `.csv` | as text |

Text over 256 KiB shows 64 KiB of it — a log's end, any other file's beginning — under a line saying
so. A result file over 64 MiB reads as *Result could not be read*.

Every file offers **Open**, with the desktop's own opener (`cmd /c start`, or Explorer for a path of
anything but plain characters, on Windows; `open` on a Mac; `xdg-open` elsewhere), since herdr's
`open_url` takes only web links, and **Copy path**. Open hands only evidence kinds to the desktop —
images, video, `.trx`, `.tap`, `.xml`, `.json`, `.txt`, `.md`, `.log`, `.patch`, `.diff`, `.html`,
`.zip` — and refuses a
script, an executable, a shortcut or any other kind with a toast, as the desktop would run it rather
than show it; Copy path stays. Dot-files and the dot-folders a tool leaves are not listed, but a
dot-folder inside a run, where a journey's files mirror the repository's paths, is. The listing
stops at 2,000 files, six folders deep; the tab says when that left files out, and then never that
nothing failed.

With no `.evidence/` files the tab falls back to `evidence/<branch-slug>` on origin, the branch
publish-evidence pushes when `policy["evidence.featureBranch"]` is on — never `evidence/main`, the
nightly's. It reads the local `refs/remotes/origin/evidence/<slug>` with git alone: the run folder
for HEAD's short commit, else the newest, listed with `ls-tree` and read with `cat-file`. It never
switches or writes the checkout. A branch on origin but not here is found by `ls-remote` every five
minutes, run so Git Credential Manager and askpass never prompt (one that wants a credential reads as none; an SSH key's passphrase is the person's own configuration), and
brought in only by a click on **Fetch**, the one write the tab makes: `git fetch` with an explicit
refspec into the remote-tracking ref. The tab says which source it shows, *Local .evidence/* or
*evidence/<slug> @ <commit>*. A project manager's or a scout's tab says it keeps no evidence itself.

Everything it reads in the worktree goes through `exec` of one `node -e` helper, since herdr limits
`fs/promises` to its read roots and a worktree is often outside home. It looks every 2 seconds while
the session works and every 15 when idle, never while the window is hidden, and lists again only
when the folders moved or every 30 seconds. An image, and an evidence branch's file opened, is
copied into a folder of its own under the app's `data/backlog-evidence/` until the tab leaves the
session, its checkout or its source; the next start removes any an earlier run left.
Results are read by the same helper, a batch at a time, again only for a file that changed.
`mods/backlog-evidence/evidence.js` finds and groups the files and `findings.js` says what they hold,
held by `evidence.test.mjs` and `findings.test.mjs`.

## The Factory tab

`backlog-factory` is the tool panes' Factory tab: the Backlog app's Factory map of one repository,
read-only. Its tab is drawn only while the followed session is that repository's project manager
(`backlog.agent=project-manager`); any other session reports no content.

It reads the `.devbook/factory.json` committed at the HEAD of the project manager's clone, with git
alone and every 30 seconds, and its header names the commit and branch. An edit not committed yet is
not drawn. A repository that commits none is drawn with delivery's built-in order
(`built-in-lanes.js`, a copy of delivery's `resources/factory/lanes.json`), and the header says so. A
file that is no configuration, or a clone git cannot read, shows that instead of a map.

The map runs top to bottom: the shared start into *Which lane?*, then the lanes, side by side while
they fit and one a row in a narrow pane. A step's card names the agent or skill that runs it, *default
agent* when the file names none, the model and effort set, the step its loop goes back to with its
rounds, and what a gate waits on or applies to. A gate the person answers has a dashed needs-you edge;
one Backlog answers has a working edge. The file is not checked against delivery's factory contract.

Editing the lanes, the autonomy level, the figures and the Grid stay in the Backlog app.
`mods/backlog-factory/factory.js` reads the file and the map, held by `factory.test.mjs`.

## The Scout tab

`backlog-scout` is the tool panes' Scout tab: what a repository's [scout](#a-scout-skill) suggested, and the
buttons that answer it. Its tab is drawn only while the followed session is that scout
(`backlog.agent=scout`); any other session reports no content.

It reads [the scout's memory file](#what-the-scout-remembers) every two seconds and never writes it. The lists
come in this order, the newest first in each:

| List | What it holds |
| --- | --- |
| Open | What waits on an answer, with one that came back saying what it was before |
| Being shaped | Each with **Open session**, which selects its [Shaping session](#from-a-suggestion-to-a-shaping-session), or a line that no open tab carries it |
| Put off, Dropped, Answered by data | Folded to their headings until opened |

Each suggestion shows its number, title, state, evidence and links to GitHub. A
[request for data](#when-the-scout-cannot-tell) is marked *Asks for data* and names the decision that waits on it.

An open one has **Shape**, **Later** and **Drop**. Drop asks for a reason first, which may stay empty.

```text
button ──► hc send: the line the person would type, such as `drop 4 too rare`
             └─ the scout stores it ──► the next read of the file moves the suggestion
```

- **One answer at a time.** Until the scout stored an answer, the header names it and every button waits.
- **When the scout cannot answer, the buttons send nothing**, and the header and their tooltips say why: it does not
  run, it is at work, or it asks something in its own session.
- **An answer the scout did not store is not lost silently.** When its turn ends without a change, the tab says so.
- **No memory yet, nothing to suggest and nothing open** are each said in words. A file that cannot be read, is of a
  newer version or does not hold what it should shows an error with its path.

`mods/backlog-scout/scout.js` decides all of this, held by `scout.test.mjs`. The form of the file and the
decisions are the scout's own modules, copied: `memory-file.js` and `scout-questions.js`.

## Claude after a reboot

herdr-core brings a kept terminal (`hc run --keep`, `hc keep`; every `tab.new` terminal is kept)
back after a reboot, a crash or `hc server stop` with the resume command its program announced
through OSC 7577, or as a shell when it announced none. Claude Code announces none, so start it
through `scripts/start-claude.ps1`, which `install-herdr.ps1` copies to
`~/.config/herdr-app/bin/`:

```
hc run --keep --bg pwsh -NoProfile -ExecutionPolicy Bypass -File $HOME\.config\herdr-app\bin\start-claude.ps1 --permission-mode acceptEdits "<task>"
```

| The launcher | So that |
| --- | --- |
| Starts Claude with `--session-id <new GUID>`, unless the arguments already name or continue a conversation | the conversation has a name to come back to |
| Announces, before it starts Claude, a resume command that reruns itself in the same folder with `--resume <that id>` and the arguments it was given, minus the prompt | the terminal comes back running Claude on the same conversation, without being handed its first task again; `--continue` would take the folder's most recent conversation, another session's when two share a folder |
| Drops `--fork-session` from the resume command | a restore does not fork again |
| Waits for Claude, then withdraws the announcement when Claude ends on its own, a crash included | a session that ended comes back as a shell |
| Announces nothing outside a herdr-core terminal, or for `--print`, `--no-session-persistence` or `-w`/`--worktree` | it starts Claude and nothing else |
| Refuses, with exit code 2, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, a `--permission-mode` of `bypassPermissions` (either spelling, any case), and a `--settings` value, inline JSON or a file, whose `permissions.defaultMode` is `bypassPermissions` once parsed as JSON (a `\u`-escaped spelling included); a `--settings` value it cannot check (unreadable, not JSON, or a `--settings=<path>` PowerShell splits at the drive colon) is refused too. A prompt or any other argument may name `bypassPermissions` | no launch it is handed asks Claude Code for `bypassPermissions`; settings Claude Code loads from elsewhere (the person's own settings files) are outside what it checks |
| Keeps `--permission-mode`, `--settings` and `--add-dir` with their values in the resume command | a restored session runs under the profile it was started with |
| Takes its own `--config-dir <folder>` out of Claude's arguments, sets `CLAUDE_CONFIG_DIR` to it for Claude, and puts it first in the resume command; refuses, with exit code 2, a folder that does not exist or the option without one. Its own `--default-account` (Default chosen on purpose while accounts exist) is taken out the same way, removes an inherited `CLAUDE_CONFIG_DIR`, and is kept in the resume command | herdr passes a tab no environment, so the account travels as an argument, and a restored terminal comes back under the same account, never silently under `~/.claude`. That folder's own `settings.json` is outside what the launcher checks for `bypassPermissions` |
| Takes its own `--backlog-worktree <folder>` out of Claude's arguments, sets `BACKLOG_WORKTREE` to it in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_WORKTREE`; refuses the option without a folder with exit code 2 | the orchestrator's sessions label their Docker resources with their worktree, so their project manager's [Release](https://github.com/JSdotNet/Backlog/blob/main/plugins/backlog-herdr/README.md#release) removes only those, after a restore too |
| Takes its own `--backlog-unattended <plan\|orchestrator>` out of Claude's arguments, sets `BACKLOG_UNATTENDED` to it in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_UNATTENDED`; refuses any other value, or none, with exit code 2 | a session execute-plan or the orchestrator started, and only such a session, opens its pull request unattended ([Pull requests](#pull-requests)), after a restore too |
| Takes its own `--backlog-review` out of Claude's arguments, sets `BACKLOG_REVIEW` to `1` in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_REVIEW` | a pull request's review session, and only such a session, is [held read-only](#held-read-only), after a restore too |
| Takes its own `--backlog-scout` out of Claude's arguments, sets `BACKLOG_SCOUT` to `1` in Claude's environment and keeps it in the resume command; without it clears `BACKLOG_SCOUT` | a scout started with it, and only such a session, is [held to reading](#a-scout-held-to-reading), after a restore too |
| Hands Claude one `--settings` whose `enabledPlugins` sets `herdr-ide@jsdotnet-herdr` `true`, `herdr-ide@jsdotnet-backlog`, its old id, and `backlog-desktop@jsdotnet-backlog` `false`, and `backlog-herdr@jsdotnet-backlog` `true` only where the Claude folder it starts under lists it in `plugins/installed_plugins.json` — `false` in a `--backlog-review` session — merged over the `--settings` values the start carries (Claude Code keeps only the last `--settings`) and written to `backlog-herdr-settings/<hash of the content>.json` under the temp folder, again whenever that file is missing or holds anything else; the resume command keeps the arguments as given, so a restore merges again | Claude Desktop and herdr share `~/.claude/settings.json`: herdr loads its own plugin and never `backlog-desktop`, whatever the user scope enables ([Install](#install)) |
| Records an error that ends the start, and starts the [error reporter](#error-reports) in the background before Claude, both only once error reporting is switched on | the IDE's own failures are kept instead of closing with the terminal |
| Keeps `-NoExit` in the resume command, before `-File`, when its own PowerShell was started with it there (the orchestrator's starts) | a restored orchestrator tab keeps the launcher's shell, with the marker and the account, once Claude ends, as the first start did |

Telling the prompt from an option's value takes a list of Claude's value-less options: an option
that takes several values keeps only its first in the resume command, and a prompt after a
value-less option the list lacks is kept as its value.

The report is the one `crates/herdr-core/src/resume/protocol.rs` reads (herdr-core 0.1.23): the
launcher's own pid, the time, the base64 argv and folder, and a SHA-256 over them and the
terminal's `OSC7577_TOKEN`. `docs/rehearsal.md` records the run that proved it.

The launcher answers no dialog Claude Code shows and records no workspace trust for it.
`#Requires` makes Windows PowerShell 5.1 refuse the script.
`tests/start-claude.test.mjs` runs it in PowerShell 7 to hold the refusal, the resume
command's flags and the host-plugin overlay. Its `--backlog-review` and `--backlog-scout` tests run wherever
PowerShell 7 is, off Windows too, against a shell-script stand-in for `claude`.

## Error reports

The IDE can keep its own errors and turn each distinct one into an issue draft for this repository.
[Decision record 0002](../../.devbook/architecture/adr/0002-error-reporting.md) says why, and what may be
published. In `dry-run` it writes drafts on this machine only;
in `auto` it files them as public issues, without asking for each one.

It is off until the person makes `<herdr app home>/herdr-ide/error-reporting.json`:

```json
{ "mode": "dry-run" }
```

| `mode` | What happens |
| --- | --- |
| `off`, any other value, or no file | Nothing is recorded |
| `dry-run` | Errors are recorded and drafts written |
| `auto` | The same, and the drafts are filed as issues in JSdotNet/herdr-ide |

| Source | Recorded | Left out |
| --- | --- | --- |
| herdr's error list (`herdr-app status`) | An error that starts with a mod of `mods.lock.json` or with the `backlog` layout | Every other mod, layout and settings file, also when its error mentions one of ours, and herdr's watch on a mod's files |
| `scripts/install-mods.mjs` | A copy or a mod check that failed, or its temporary folder. A failed check and herdr's own error for that mod count as one error | An `ExpectedFailure`: no connection, no `git` or `herdr-app` to run or none that ends within 60 seconds, and a check that herdr could not start or finish |
| `scripts/start-claude.ps1` | An error that ends the start | A refused option, no `claude` on `PATH`, and how `claude` itself ended |
| The hooks (`hooks/`) | A bug in a hook's own code; its answer stays what it was | A hook that cannot start or runs out of time, which only Claude Code sees |
| A session's failed `node` call | A bug in a script of the installed `pr-walkthrough`, `project-manager` or `scout` skill, of the installer, of the error reporter, or of an installed mod of `mods.lock.json`, or a file of one that does not load | Every other failed call, a script that refuses, a person's own mod, and a checkout of this repository |
| The mods, but Shaping | A bug in a mod's own code that one of its main catch blocks holds: a `TypeError`, `ReferenceError`, `RangeError` or `InternalError` with a line of a mod in its stack | A refusal, a program or a file that fails, Backlog being away, JSON that does not parse, and a folder or address herdr does not grant |

Each mod reports through its `unexpected.js`, a copy of the top bar's
(`tests/shared-copies.test.mjs`), which hands the error to `report-errors.mjs --entry` and says the same
one at most every five minutes, and at most ten in that time. What the pane shows stays as it was. An
error no catch block holds is herdr's to show, and is read from its error list when it stands there. One that
a mod reports and then passes on to herdr can give two drafts.

`hooks/tool-failure.mjs` reads a session's failed calls, a `PostToolUseFailure` hook on `node` commands. It runs
in the background, says nothing to the session, and keeps only the error's name, message and stack: not the command, nor
the rest of the output. It acts only in a herdr terminal (`HC_TERMINAL_ID` is set).

`scripts/report-errors.mjs` does the work. The lock file installs it in `<herdr app home>/bin/` with its
modules and a copy of the lock file, which says which mods are the IDE's. The top bar runs it every ten minutes, and the launcher at each session start. It keeps
all it knows in `<herdr app home>/herdr-ide/errors/`:

| Path | Holds |
| --- | --- |
| `inbox/` | The errors recorded since the last run, whole and unredacted, each with the herdr version and, where it is known, the window, terminal or session it happened in |
| `index.json` | Each distinct error with its count, dates and last five full records; an error not seen for 30 days is dropped |
| `drafts/<fingerprint>.md` | An issue as it would be filed |
| `held/<fingerprint>.md` | An issue that would not be filed, with the reason on its first line |

- **When a draft is written.** A failed load, install or session start gets its draft at once. Any other error
  waits for a second occurrence at least ten minutes after the first. At most five new drafts are
  written a day (UTC); the rest wait. A repeat rewrites the draft it has.
- **What a draft holds.** The component, operation, kind, versions, count and dates, the plugin's own stack
  frames, and the first line of the message that says something. Paths, URLs, hosts, addresses, tokens, ids, repositories,
  file names and quoted text in it are replaced, by patterns: text no pattern knows can stay, which is why drafts are read first.
- **When it is held.** Its text still holds the machine name, a part of the user name, a repository, alias or GitHub login from the
  [settings dialog](#layout-settings), or a Claude account's name. `JSdotNet`, `herdr-ide`, `herdr` and `Backlog` never hold a draft.
- **Rejecting a draft.** Delete its file: that error is then never drafted or filed again. Its fingerprint stands in
  `never` in `index.json`; take it out to undo this. An edit in a draft is not filed, and the next repeat overwrites it.
- **What is filed.** In `auto`, `scripts/error-file.mjs` files each draft, never a held one, as the GitHub account the settings
  dialog names for JSdotNet/herdr-ide. It never uses `gh`'s active one, because an issue shows who filed it: with none chosen
  the drafts wait. The dialog offers the choice once JSdotNet/herdr-ide is on its Repositories tab. Each machine opens or reopens at most five issues a day (UTC).
  Drafts written during a `dry-run` are filed too, so read them before you switch.
- **One issue per error.** A hidden marker with the fingerprint finds an issue that is already there. A repeat updates its
  text at most once a day, with the count of the machine that saw it, unless somebody edited it. An issue closed as completed
  is reopened, with a comment, when the error is seen again in the version that was on `main` when it closed, or a later one. One closed for
  another reason stays closed, and one that is deleted or moved is never filed again from that machine. Two people whose accounts may not
  label issues in the repository can each open an issue for the same error, and so can two machines that file it at the same moment.
- **When nothing can be filed**, the drafts wait and `filing` in `index.json` says why: GitHub is away, `gh` is not signed in, no account is chosen,
  or a settings file with names cannot be read.
- **Trials record nothing**: `HC_SESSION` is set, or `HERDR_APP_HOME` names another folder than
  `~/.config/herdr-app`.

`tests/report-errors.test.mjs` runs all of it in a temporary home.

## Pull requests

Only a session that `execute-plan` or the orchestrator started opens a pull request on its own —
the project manager's go through the orchestrator. Any other herdr session's `gh pr create` waits
for the person, so its flow stops at Personal Validation until they allow it. The policy holds herdr
terminals only: a Claude Desktop session — `backlog-desktop`'s `execute-plan` and `dispatch-sessions`
start their entry sessions unattended there — is left to Desktop's own permission flow, with this
plugin enabled in both hosts too.

| Part | Does |
| --- | --- |
| The marker | `start-claude.ps1 --backlog-unattended plan` (execute-plan's children) or `orchestrator` (every orchestrator start: an entry or a plan the app queued, a red pull request's fixer) sets `BACKLOG_UNATTENDED` on the `claude` process. A tool call sets the environment only for its own child, never for Claude or its hooks, so a session cannot mark itself. The menu's Agents, Projects and New session starts pass none |
| The hook | `hooks/pr-policy.mjs`, a Claude Code `PreToolUse` hook on `Bash` and `PowerShell` (`hooks/hooks.json`), in sub-agents too, acting only where herdr set `HC_TERMINAL_ID`, which it does in every terminal it runs: a command that runs `gh pr create` or its alias `gh pr new` — `gh` or `gh.exe`, bare, by path or quoted, after `cd … &&`, `;`, `\|`, `&` or an env assignment — in an unmarked session gets `permissionDecision: "ask"`, so Claude Code's own prompt, tagged with the plugin and the policy, asks the person. A marked session, and every other command, gets no answer: the normal permission flow decides |
| The person | allows it in the prompt, or declines and the session holds at Personal Validation. A sub-agent's call, in the foreground or the background, asks the same way. In `bypassPermissions`, where no prompt shows, and `dontAsk`, where one is denied without a word, the hook reads the hook input's `permission_mode` and denies the call instead, its reason telling the session to stop at Personal Validation and ask; the person opens it with `!gh pr create …`, which is no tool call |

A bare `claude --resume <id>` the person types in an orchestrator tab once Claude has ended stays
marked: the orchestrator starts the launcher as `pwsh -NoExit -File start-claude.ps1 …`, so the
launcher's own shell stays, with the `BACKLOG_UNATTENDED` and `CLAUDE_CONFIG_DIR` it set, and the
resume inherits both. herdr's own `-NoExit` wrapper shell around it is not ours to mark. Three
edges follow, all accepted:

- **The leftover shell is marked.** A brand-new `claude` the person types in that shell is marked
  too. Only the person types there, so no session gains the marker. It is the launcher's shell, so
  it runs without the person's `$PROFILE` and with `-ExecutionPolicy Bypass`; `claude` must be on
  `PATH` for a bare resume there.
- **A hand resume is not restored marked.** Claude ending clears the launcher's resume
  announcement, so once the person has resumed by hand in the leftover shell, herdr restores that
  tab after a reboot as its own unmarked shell. That fails safe.
- **A plan child's terminal after a restore asks.** `execute-plan`'s children run under `hc run`,
  with no shell, and take no `-NoExit`: their terminal ends with Claude, and herdr tells the plan
  session it exited. From the second core restore on, herdr runs the restore inside its own
  `pwsh -NoExit`, so a bare `claude --resume` typed there after Claude has gone is unmarked and its
  `gh pr create` asks the person. That fails safe.

The hook denies only in those two modes and offers no override a session could type; its own error answers nothing and
exits 0. It needs Node. It sees `gh pr create` only: `gh api …/pulls`, a GitHub MCP server's
`create_pull_request` and a pull request opened in the browser are not held. `execute-plan`'s own
integration pull request waits for the person unless the orchestrator started the plan session.

`execute-plan` and the orchestrator pass the marker only to a launcher that declares it (its
`# accepts: --backlog-unattended` line): an older copy in `~/.config/herdr-app/bin/` would hand the
option to Claude, which refuses it, so until the [mods update](#mods-update) copies the new
launcher their sessions start unmarked and their `gh pr create` asks. `tests/pr-policy.test.mjs`
holds the hook, `tests/start-claude.test.mjs` the launcher, `backlog-herdr`'s
`tests/plan-children.test.mjs` and `tests/herdr-host.test.mjs` the starts.

`hooks/hooks.json` holds a second `PreToolUse` entry beside this one: `hooks/review-policy.mjs`, on
every tool, which holds a pull request's [review session](#the-review-session) read-only and a marked
[scout](#a-scout-held-to-reading) to reading, and answers nothing in any other session. Both have 60
seconds to start and answer, since node can take more than 5 to start on a busy PC. Past that the
review hook blocks the call, and the pull-request hook lets it through without asking.

## Launch settings

The Agents tab of the [Backlog settings dialog](#layout-settings) (the gear on the Agents header,
or the palette's **Backlog agents settings**) holds what each start launches with, in `<herdr app home>/backlog/agent-settings.json`. Every launch site
reads it through its own copy of `mods/backlog-agents/agent-settings.js`, held byte for byte by
`tests/shared-copies.test.mjs`. A change applies to the next start. tend-brain's and the Goal
tracker's rows show while `backlog-tools` is installed in `~/.claude` or any account's folder, so an
agent can still be moved to the account that has it.

| Setting | For | Launches with |
| --- | --- | --- |
| Folder, chosen with the folder picker | each of the four long-running agents | its tab's folder. Never the home folder, where Claude Code asks for workspace trust on every start: a chosen folder asks once at most |
| Permission mode: Accept edits, Auto or Don't ask | the long-running agents, project managers and scouts; separately, the entry sessions the orchestrator and execute-plan start in their worktrees, and a pull request's [review session](#the-review-session) | `--permission-mode acceptEdits`, `auto` or `dontAsk`; `auto` when nothing is set. `bypassPermissions` is never offered, a stored one reads as `auto`, and the launcher refuses it. A review session always adds `--backlog-review --disallowedTools Edit,NotebookEdit,mcp__*` beside the profile's flags, whatever the profile says |
| Read installed plugin files without asking, off by default | the same two profiles | `--settings <herdr app home>/backlog/plugin-cache-read.json`, a file allowing `Read(~/.claude/plugins/cache/**)` and nothing else, so a skill reads its plugin's files with the file-read tool without a prompt; under another account `plugin-cache-read-<id>.json`, allowing that account's `plugins/cache/**` |
| Model and effort: Claude's, or an alias (Opus, Fable, Sonnet, Haiku) and a level (Low to Max) | each of the four long-running agents | `--model <alias>` and `--effort <level>` after the profile's flags, so a Start, a resume and a restored terminal keep them; none for Claude's, which is the account's own default. A pick in the chat's dropdown lasts for that session alone |
| GitHub account per repository | the review features' gh calls and the filing of [error reports](#error-reports), see [GitHub account per repository](#github-account-per-repository) | `GH_TOKEN` for that gh child process alone; nothing for any other start |
| Accounts, and who runs under which | see [Accounts](#accounts) | `--config-dir <the account's folder>`, before the mode; `--default-account` for Default chosen on purpose while accounts exist; nothing with no account |

The switch is a settings file rather than `--add-dir`: an added folder the workspace trust does not
cover raises a trust dialog of its own, and under `acceptEdits` or `auto` it would let edits into the cache.
Every skill of this plugin and of Backlog's reads its own version from `plugin.json` by its absolute
path with the file-read tool, never a shell command. The cache is outside the working folder, so
without the switch that read may still ask, once per session; with the switch on it does not.

The herdr app home is `$HERDR_APP_HOME` when set, else `~/.config/herdr-app`, for the dialog and
the orchestrator's and execute-plan's starts alike. A start whose plugin-cache file cannot be
written launches without the switch and says so, in the Agents or Projects part or on the step's
stderr; it never fails the step.

### Accounts

An account is a Claude config folder, the `CLAUDE_CONFIG_DIR` Claude Code reads its login,
settings, transcripts, plugins and `.claude.json` from. **Default** is `~/.claude` and is no
account to set up: with none added, every start launches as before. The Agents tab adds one with a
name and the folder picker, renames it (Enter in its name box) and removes it; whatever chose a
removed account falls back to its default, and the tab says which. An account is kept only with
a kebab id, a name, the `claude` provider (the only one a launcher exists for) and an absolute
folder other than `~/.claude`, anywhere on disk.

| Start | Runs under, the first that is set |
| --- | --- |
| A long-running agent | its own account (Who runs under which account); the long-running agents' account (that profile's Account row); Default |
| A project manager or a scout | its repository's account; the long-running agents' account; Default |
| A [Shaping session the scout starts](#from-a-suggestion-to-a-shaping-session) | as the project manager of its repository |
| A dispatched session or fixer | the account of its clone's `origin` repository; the entry sessions' account; Default |
| A plan entry (execute-plan) | the plan repository's account; the account whose folder the plan session runs under (its `CLAUDE_CONFIG_DIR`); the entry sessions' account; Default |
| New session | the account picked on its Account chip, shown once an account exists; else as a dispatched session, for the chosen repository |
| A pull request's [review session](#the-review-session) | as a dispatched session, for the pull request's repository |

The choice is configuration: no start picks an account by its remaining limit. A second account's
folder needs, before a start uses it:

- a login there: `claude` once with `CLAUDE_CONFIG_DIR` set to the folder, then `/login`;
- the plugins every start loads — `herdr-ide`, `backlog-tools`, `backlog-herdr`, `delivery` and the rest — installed
  in it;
- the `backlog` MCP server in its `.claude.json`;
- the telemetry `env` block of local ADR 0093 §8 in its `settings.json`, or its sessions report no
  usage to Backlog's daily budget.

The Agents tab warns about a folder with no login — neither a `.credentials.json` nor an
`oauthAccount` in its `.claude.json`; on macOS, whose keychain it does not read, it says the login
is not checked instead — or no `herdr-ide` in its `plugins/installed_plugins.json`; it copies
nothing into it. The chat, the Activity pane, the
artifacts and the Agents row's resume look for a session's transcript under every account's
folder as well as `~/.claude`, and Agent Usage counts each account's sessions. herdr lets a mod's
file reads into home alone, so those mods, Devbook and New session's skills and login emails read a Claude folder
through their copy of `mods/backlog-agents/claude-files.js`, held byte for byte by
`tests/shared-copies.test.mjs`: inside home with the file system, outside it through `node` and
herdr's `readTextFile`. An account folder anywhere on disk is read, and one that cannot be read
leaves the others as they were.

### Pickup quotas

The Agents tab's **Pickup quotas** limit how much herdr picks up from Backlog's queue (local ADR
0094 §18 and §20), in `<herdr app home>/backlog/quotas.json`. Backlog keeps the queue and its own
limits; the orchestrator and every project manager merge this file into them, and the stricter
value wins.

```json
{ "version": 1, "dailyTokens": 2000000, "itemCapTokens": 400000, "sessions": 6, "plans": 1, "stopAll": false }
```

| Quota | Means | Empty |
| --- | --- | --- |
| Daily token budget | the uncached tokens the sessions herdr started may spend in a UTC day | no IDE budget |
| Per-entry token cap | the uncached tokens one entry's sessions may spend in all | no IDE cap |
| Sessions at once, Plans at once | the sessions, and the plan sessions, running at once | the orchestrator's own limit |
| Stop all agents | the IDE's Stop all, the same switch as the [top bar](#the-top-bar)'s | off |

Each box keeps its number on Enter; a token box takes `2 000 000`, `2M` or `400k`. A save is
written against the text last read, as the Layout tab's are: a file changed elsewhere since is read
again, and the change is not kept. A missing file limits nothing. An unreadable one, or a field of
the wrong type, is read as absent and the tab says so; a file of a higher `version` is a newer
IDE's, and neither the tab nor the top bar writes over it. `mods/backlog-area/quotas.js` reads and
writes it, free of herdr and Node (`tests/quotas.test.mjs`); the top bar holds a byte copy.

The spend is herdr's own count, not Backlog's: the top bar runs
`mods/backlog-topbar/quota-spend.mjs` every minute over the transcripts of the sessions herdr
started — each terminal labelled `claude.session` beside `backlog.entry`, `backlog.agent` or
`backlog.request` — under `~/.claude` and every account's folder. A reply counts its input, cache
writes and output, cache reads left out, as Backlog counts a run's, once, on the UTC day of its
timestamp; an entry's spend is the sum over the sessions labelled with its id, all time. It keeps
the sessions it saw in `backlog/quota-sessions.json`, so one whose terminal is gone still counts
until it has not been seen for 30 days, and reads only what a transcript gained since the last
count. It writes the count to `backlog/quota-spend.json`:
`{ version: 1, at, day, spentTodayTokens, byEntry }`. A dispatched session labelled only
`backlog.request` counts toward the day, not toward an entry.

### GitHub account per repository

gh can be signed in with several GitHub accounts, and a review must read and post as the right one.
The Agents tab lists each repository shown in [the IDE's own list](#repositories), or a button to
that tab while none is, with a dropdown of **Active
account** — whichever account gh has active, the default — and each github.com account
`gh auth status --json hosts` reports. The choice is kept in
`<herdr app home>/backlog/github-accounts.json` as `{ "<owner/name>": "<login>" }`; Active account is
no entry. A chosen account gh no longer has, or has with a failing token, stays chosen and reads
*no longer signed in*: it is never replaced by another.

Only the review features and the [error reports](#error-reports) use the choice; every other gh call
runs as gh's active account. Error reports are filed as a chosen account only, never as the active one. They run gh through `runGh(repository, args)` in `mods/backlog-area/github-accounts.js`,
copied into each mod or skill that needs it and as `scripts/github-accounts.mjs`, which
`scripts/report-errors.mjs` imports. All copies are held
byte for byte by `tests/shared-copies.test.mjs`:

| Step | Does |
| --- | --- |
| Look up | the repository's login in `github-accounts.json`, without regard to case; none runs gh as it is |
| Token | `gh auth token --hostname github.com --user <login>`, passed to that one child process as `GH_TOKEN` (and `GITHUB_TOKEN` dropped from it). Never `gh auth switch`, so no other session's gh changes account. The fetch of a pull request's head reads the token the same way, through `accountToken(repository)`, which answers `{ account, token, error, code }` to `review.mjs` for its one git process; with no account chosen it is gh's active account's token, or none |
| Answer | `{ ok, code, stdout, stderr, repository, account, error }`; `error` names the account and the repository and what to do — sign the account in with `gh auth login`, or choose another here. With an account chosen and gh not startable, it says *gh could not be started* and to check that gh is installed and on the PATH, never to sign in |

No token is stored, logged or shown, and `runGh` never answers one; `accountToken` hands it only to
the caller that runs that one child: output that holds one, or anything shaped like a
GitHub token, reads `[token hidden]`. `tests/github-accounts.test.mjs` holds the lookup, a
signed-out account, a gh that cannot be started, the token read (`accountToken`) and the output.

## The Backlog layout

`layouts/backlog.json` is the whole window: the top bar above, then left to right the menu, the
running session with its Activity pane on the right ([The Activity pane](#the-activity-pane)), the
tool panes and the Queue. `layout.switch {"name":"backlog"}` shows it;
`ctrl-shift-l` cycles back.

| Area | Node id | Shows | Mod |
| --- | --- | --- | --- |
| Top bar | `topbar` | the window's title bar: the Backlog mark, Claude's weekly limit, today's token budget, the notifications bell — the [needs-you](#needs-you) poll — Stop all agents and, on Windows and Linux, the window buttons | `backlog-topbar` |
| Menu | `sidebar` | the mode switcher in the header, then one mode at a time in the `menu-modes` stack: Work — shaping sessions, the long-running agents, the sessions by repository — or the bell, the open questions; New session and the session menu, over a one-row footer: Add machine with the layout settings and Settings buttons beside it | `backlog-area` (`props.modes`, the switcher), `backlog-shaping`, `backlog-agents`, `backlog-projects`, `backlog-notify` (`props.role: "menu"`), `backlog-sessions` (the session menu popup), `backlog-area` (`props.footer`) |
| Session | `session` | the selected or focused agent's chat, or the tab's terminals, or New session, or one of its two pages: the Notifications page or a [pull request's page](#a-pull-requests-page) | `backlog-chat`, the tab, `backlog-sessions` (New session), `backlog-notify` (`props.view: "question"`) and `backlog-reviews` (`props.view: "review"`) in a `views` stack: `chat`, `main`, `new`, `question`, `review` |
| Activity, inside Session | `activity` | that session's entry, branch, pull request, tasks and artifacts, on the right of the `views` stack; shown and hidden by the Session header's Activity button, and hidden on both pages | `backlog-session` |
| Tool panes | `tools` | a `tool-tabs` stack, a tab each — drawn only while it has content: Changes, the selected session's diff; Devbook, the followed session's repository devbook; Artifacts, what the session published; Plan, a plan session's entries in waves; Delivery, a task session's delivery run; Evidence, the files its runs left in `.evidence/`; Factory, the factory map of a project manager's repository; Scout, what a repository's scout suggested | `backlog-changes`; `backlog-devbook`; `backlog-artifacts`; `backlog-delivery` (`props.view: "plan"`); `backlog-delivery`; `backlog-evidence`; `backlog-factory`; `backlog-scout` |
| Queue | `queue` | Backlog's queue across every session and repository, and the Dispatch switch | `backlog-queue` |

Each area column has a `backlog-area` header and a hidden 36 px sibling `<id>-rail`, pinned at that
width by `min` and `max` since herdr's `resizable` covers the whole body row, not one boundary.
The header names no area — its content already does — so `props.label` is the rail's text and the buttons'
tooltips; the Menu's rail draws its modes' icons in place of the text ([The menu column](#the-menu-column)). Collapse toggles both (`layout.toggle`); the session and tool columns are weights, so they take the width.
Full screen hides every other area and rail (`layout.hide`) and shows them again on the way out
(`layout.show`); the Menu and the Queue have none (`props.full: false`); the Menu's header draws New session and Collapse (`newSession`, `mods/backlog-area/buttons.js`), New session showing the Session area's `new` view; the Session header draws Chat, Terminal and Activity before Full screen and Collapse (`activity`), and on either page — the Notifications page, a pull request's — only the last two (`onPage`, `sessionTabs` and `headerButtons` in `mods/backlog-area/buttons.js`). Each page hides the Activity pane and shows it again once the pages are left, only when a page hid it (`activityOnPage`): a pane the person hid stays hidden, also while moving from one page to the other. The session's full screen also zooms the focused pane of a split tab
(`pane.zoom`); a fixed-width area is given a weight while full screen
(`layout.resize`) and its width back after. The Queue starts open, unlike the design, so its mod
starts polling at once and keeps the rail's count current once collapsed.

The tool panes' header draws the `tool-tabs` tabs itself (`backlog-area` with `props.stack`, one tab
per child `title`, `layout.select` on click): herdr-app 0.1.20 takes a stack's `header` only as an
object naming a mod, and refuses the whole layout on the `"tabs"` shorthand. `tests/layout.test.mjs`
holds every `header` in the layout to the fields that version accepts.

It draws only the tabs that have content for what the panes follow, for a session picked in the menu,
a question picked in Notifications and a pull request picked in Reviews alike. Each pane says whether it has content for the
terminal it follows in herdr shared state `backlog.toolContent` (`{ [tab]: { key, has, at, mark } }`), and
the header draws a tab when Layout settings has it on and its pane said yes for the current key: the
picked terminal while it lives, `q:<question id>` for a question with no live terminal, `r:<owner/name>#<number>` for
a pull request's page, else the focused agent. A
tab whose pane has not said yet for that key is pending and is not drawn, so no tab shows only to
vanish once clicked. herdr keeps shared state across restarts, so a report from before this window
started (`backlog.toolsStarted`, which the first `backlog-area` copy writes once per app start) counts
as not said (`currentReports`): its tab is pending until the pane says again. A herdr
mod copy starts only the first time its block shows, so a pane never
selected would never say: the header warms it instead. Once a tab has been pending for three
seconds (`WARM_MS`), and only while the Tool panes are open, not under another area's full screen
and in a visible window, the header selects it for one frame (`WARM_DWELL_MS`) and then selects the
person's tab back, unless the person picked another meanwhile — one tab per tick, each at most once
per session followed. The copy then keeps running hidden and reports for every later session; the
person sees a brief flicker per warmed tab once per window or layout start. A pending active tab
keeps its place until its pane says. For a question with no live terminal the panes follow nothing,
and only the tabs its own evidence supports are drawn — Delivery for a run question, Devbook when it
names the devbook; for a pull request's page the panes follow nothing too, and Changes alone is drawn. A tab the evidence supports is drawn whatever its pane said. A tab is hidden by
not drawing it, never by `layout.hide`, so it never fights Layout settings; when the active tab is
not drawn, the first drawn one is selected. With no tab to draw the header says *Nothing to show for
this session* (or *… for this question*), and the Tool panes collapse to their rail on their own,
coming back once a tab has content. Pending tabs hold the area open for up to ten seconds after the
session or question changes (`PENDING_MAX_MS`); past that a pending tab counts as having no content,
so a pane that never knows does not keep the area open. The rule reopens only a collapse it made: a
collapse the person made stays, and an area the person opens with nothing to show stays open until
content comes and goes, or another session or question is picked. It leaves the area alone while an
area is full screen or the Tool panes are off. A pane may also report a `mark` for its tab's title —
`{ count }` a count chip (the Plan tab's done/total), `{ live: true }` a working dot (the Delivery
tab's run in progress) — which the header draws beside the title while the report is for the current
key (`tabMark`). `mods/backlog-area/tool-tabs.js` holds the rules —
byte copies in each pane and in `backlog-notify` (`tests/shared-copies.test.mjs`) — and
`tool-tabs.test.mjs` their tests.

`props.scope` on a header says what the area covers (`mods/backlog-area/scope.js`). The Session
header is `"session"`: it carries an accent underline and names the session it shows, the menu's
pick while focus stays on its tab or else the focused tab's agent, and its Activity pane follows
the same session. The
Queue's header carries the Dispatch switch: `backlog-area` draws it from what `backlog-queue`
publishes (`backlog.queue`) and hands a click back as `backlog.queue.dispatch`, which
`backlog-queue` carries out, since only it talks to Backlog. The tool panes' tabs sit on the left.

`backlog-queue` reads `list_session_requests` and `list_deliveries` under the Herdr mods grant
every 5 seconds while the window is visible, and redraws only when they changed: the listener has
no change feed a mod may reach. It lists the requests still on their way to a session
(`requested`, `claimed`, `started`) by their entry's title, with the dispatcher holding each claim;
a plan request also carries its plan's progress — *done / total* and the bar the Projects menu
draws, done, in a session and ready — from `get_plan_items` for its tag on every read, through
`progress.js`, a byte copy of `backlog-projects`' (`tests/shared-copies.test.mjs` holds it); and
the answers not yet delivered with the session each goes to, named from `list_sessions`. Its
Dispatch switch pauses and resumes the orchestrator's dispatching through `set_dispatch_paused`;
while paused it lists the repositories the pause holds back, each with Resume. Backlog pauses the
queue as a whole, so Resume resumes every repository.

Apart from that switch, a repository Backlog paused after three failed sessions in a row (local
ADR 0094 §19) is listed under *Paused after failures* with its own Resume, through
`resume_repository`, and its waiting requests read as held; while the kill switch is on (§20) a
banner says every agent is stopped. Both come in the `list_session_requests` answer
(`pausedRepositories`, `killSwitch`).

What each kind being [off](#a-mods-grant-on-backlogs-listener) takes from the Queue (`queue.js`, held by
`queue.test.mjs`):

| Off | The Queue |
| --- | --- |
| `queue` | reads nothing, draws nothing and leaves `backlog.queue` null, so the Dispatch switch and the rail's count go too |
| `entries` | names an entry request by its short id and a plan request by its tag, without a progress bar |
| `sessions` | names a delivery's session by its short id |

### Layout settings

The **Backlog settings** dialog is one window in five tabs — Layout, Agents
([Launch settings](#launch-settings)), Repositories ([Repositories](#repositories)), Sources ([Sources](#sources)) and Mods ([Mods update](#mods-update)) — hosted by
`backlog-area`. It opens on Layout from the layout button in the Menu's footer, beside Settings, or
the palette's **Backlog layout settings**, and on Agents from the Agents header's gear or the
palette's **Backlog agents settings** (`backlog-area.agent-settings`), and on Repositories from the
**Choose repositories…** button in Reviews and New session, and on Sources from the palette's **Backlog sources**
(`backlog-area.sources`); an opener names the tab in
the shared `backlog.settingsTab` just before `mod.open`. Its body scrolls between the tabs and a
footer holding Close.

The Layout tab lists the parts in one column, each part of a column indented under it, and turns
them on or off, kept per person in
`<herdr app home>/backlog/layout-settings.json` — the app home as [Launch settings](#launch-settings)
resolves it, never the repository. Settings beside it still opens herdr's own settings.

| Part | Node ids |
| --- | --- |
| Top bar | `topbar` |
| Menu, and each of its Work mode's parts: Shaping, Agents, Projects (the bell mode goes with the Menu) | `sidebar`; `backlog-shaping`, `backlog-agents`, `backlog-projects` |
| Tool panes, and each tab: Changes, Devbook, Artifacts, Plan, Delivery, Evidence, Factory, Scout | `tools`; `changes`, `devbook`, `artifacts`, `plan`, `delivery`, `evidence`, `factory`, `scout` |
| Queue | `queue` |

The Session area is always on, and its Activity pane is no part: the Session header's Activity button shows and hides it. A switch applies at once: off hides the part and its rail
(`layout.hide`), on shows it again with its rail hidden (`layout.show`); a full screen is left
first. Each start hides the parts that are off once, from the first `backlog-area` copy to start, and leaves the rest
as they are, so a collapsed area stays collapsed. A part whose [source](#sources) is off stays hidden,
and its switch is drawn off and disabled with *Off in Sources*. The last tool tab and the last Work list cannot
be turned off: the switch says *The last Work list shown: turn the Menu off instead.*, or the same
of the tool tab and the Tool panes. Hiding the shown tab selects the first tab left.
A part inside a column that is off keeps its own switch for when the column comes back. With the
Menu off, the palette's **Backlog layout settings** is the way back. With the top bar off the
window has no title bar to drag and, on Windows and Linux, no window buttons; the switch says that
it also stops notifications, the menu's needs-you badges and the Reviews poll, since the top bar's
bell is the [needs-you](#needs-you) poll and the bar runs the [Reviews](#reviews) poll. The palette's **Answer what Backlog is waiting on** still opens the
Notifications page, or the Sources tab while questions are off. The Menu's bell mode has no switch of its own: it goes with the Menu. The
[menu's modes](#the-menu-column) are no parts either: switching one selects a child of the
`menu-modes` stack and never hides or shows a part, so a part turned off stays off in every mode.
`mods/backlog-area/layout-settings.js`
holds the rules, held by `tests/layout-settings.test.mjs` against the layout's own ids.

#### Sources

The dialog's **Sources** tab sets, per kind of data, whether it comes from Backlog or is off
([the kinds and their tools](#a-mods-grant-on-backlogs-listener)), and below that
[the skill each job starts](#skills) and [the counting of opened tool panes](#counting-opened-tool-panes). Another source than Backlog does not exist yet.

| Kind | What it feeds | What the window hides while it is off |
| --- | --- | --- |
| Questions | The bell and its notifications, the Notifications page and the question card in the chat | The Menu's bell. A menu on the bell goes to Work, and a Session area on the Notifications page to the chat. The palette's **Answer what Backlog is waiting on**, and whatever else opens that page, opens the Sources tab |
| Entries | The titles of entries and the progress of plans in the Queue | No whole pane |
| Queue | Session requests, answers to deliver and the Dispatch switch | The Queue and its rail |
| Sessions | Backlog's session titles in the chat header and the Queue | No whole pane |

**The file** is `<herdr app home>/backlog/sources.json`, and it holds only what the person chose:

```json
{ "sources": { "queue": "off" }, "skills": { "goals": "off" } }
```

A choice applies at once. It is written against the text last read: a file changed elsewhere is read
again, and the tab says why the choice was not kept. A kept choice gives the shared `backlog.sources`
a new stamp, on which the mods read the file again. It also clears what a kind that went off had
published (`backlog.needsYou`, `backlog.queue`). A source never writes `layout-settings.json`, so turning
it on again brings back the parts as the person had them. Entering or leaving full screen shows no part
a source hides.

**A file that cannot be read** as the window starts leaves the layout as herdr restored it. The window reads the
file again every 2 seconds and applies it once it can; until then the tab says that the sources cannot be
read. A later read that fails leaves the choices as they were until the retry.

**Without Backlog** the tab opens with *Backlog was not found on this computer. What you have not
chosen is off, and turns on once Backlog is set up.* A kind that is off for that reason stands on Off
with *Not chosen*; picking Off or Backlog saves it as a choice. Backlog may be picked too, and the parts
then show their own message. Outside this tab nothing
speaks of Backlog then: the Activity pane has its *Backlog entry* section only for a session that named an entry,
and the pickup quotas and the tooltip of Stop all agents leave out Backlog's own limits and kill switch.

**Backlog set up later** is noticed without a restart. While it is not found, `backlog-area` looks
again every 20 seconds and when the tab opens. Once it is found, every kind never chosen turns on and a saved
choice stays. The looking then stops, and nothing turns off by itself in a running window.

`mods/backlog-area/source-choices.js` holds these rules, held by `tests/source-choices.test.mjs`. Which
parts hide is in `layout-settings.js` and `menu-modes.js`. `sources-tab.js` draws the tab.

##### Skills

Five jobs run a skill, and the tab's **Skills** part names it per job:

| Job | Setting | Starts as, with Backlog set up | Without Backlog |
| --- | --- | --- | --- |
| Project manager | `manager` | `backlog-herdr:project-manager` | `herdr-ide:project-manager` |
| Orchestrator | `orchestrator` | `backlog-herdr:orchestrator` | `off` |
| Tidy the inbox | `inbox` | `backlog-tools:tend-brain` | `off` |
| Track goals | `goals` | `backlog-tools:track-goals` | `off` |
| Scout | `scout` | `herdr-ide:scout` | `herdr-ide:scout` |

The scout also needs its switch for the repository, under [Repositories](#repositories).

A skill is `<plugin>:<skill>` or the bare name of a personal skill, each part letters, digits, `-`, `_`
or `.`, and no part only dots. It has no leading slash. Enter in a job's box keeps the name, **Off**
turns the job off, and **Reset** takes the job out of the file, back to its starting value. The tab
refuses a name of another shape and says why. In the file such a value counts as not chosen, so nothing
else reaches a command line. A saved name is used with and without Backlog.

A change applies at the next Start. An agent, project manager or scout that runs keeps its row and its Stop
until it ends.

**While the file cannot be read** and never was, no job can start, because nobody knows which one is off:
an agent that runs keeps its row, and the rest have none. The file is read again after 2 seconds or more,
until a read succeeds. After an earlier good read the last choices stand until the retry.

**Whether a skill can start** is looked up in the Claude folder it starts under
(`installed-plugins.js`):

- A plugin's skill needs the plugin in `plugins/installed_plugins.json`, not turned off in that folder's
  `settings.json`, and `skills/<skill>/SKILL.md` in the installed plugin.
- A bare name needs `skills/<skill>/SKILL.md` in the Claude folder itself.
- `herdr-ide` and `backlog-herdr` may be turned off there, because
  [the launcher](#claude-after-a-reboot) turns both on. For the same reason `herdr-ide` counts only
  from `jsdotnet-herdr`, and `backlog-desktop` never.

A starting skill that is not found offers no Start. A skill the person named that is not found is kept:
the tab warns and names the accounts that lack it, and the menu shows *skill not found* in place of
Start. For a skill of `backlog-tools` or `backlog-herdr` the message has the install command.

**What a replacement must do.** herdr cannot check it.

| Job | Contract |
| --- | --- |
| Orchestrator, Tidy the inbox, Track goals | It runs as `/loop /<skill>` with no argument, does one round per turn and sets its own pace. It gets no text from herdr. |
| Orchestrator | It claims Backlog's queue itself; otherwise the queue waits. It holds to [`quotas.json`](#pickup-quotas): herdr only stores the quotas and Stop all, and enforces neither. |
| Project manager | [Its own contract](#replacing-it). |
| Scout | [Its own contract](#replacing-the-scout). |

`tests/skills-setting.test.mjs` runs the tab, Agents and Projects over these rules.

##### Counting opened tool panes

The tab's **Count opened tool panes** counts how often each tab of the Tool panes is opened, on this
computer only. It is off until the person turns it on, and kept in `<herdr app home>/herdr-ide/usage-counting.json`:

```json
{ "mode": "on" }
```

No file, or any other text, is off. A change applies from the next opening. Off stops the counting and leaves the files.

| | Rule |
| --- | --- |
| Counts | A tab the Tool panes show for 5 seconds without a break, with the Tool panes open and herdr the active app. The tab a window starts on counts too |
| Counts again | Only after another tab was shown. Closing and opening the Tool panes, or going to another app and back, is no new opening |
| Does not count | A tab the header selects itself: to warm it, or because the active one has no content |

Each day (UTC) has its own file, `<herdr app home>/herdr-ide/usage/<yyyy-mm-dd>.json`, with a number per tab by its node id:

```json
{ "version": 1, "toolTabs": { "changes": 3 } }
```

It holds no session, repository, text or time. A count also deletes the day files older than 90 days. A count
that cannot be written is lost, and no pane says so.

`mods/backlog-area/usage-counting.js` holds the rule, held by `usage-counting.test.mjs` beside it. Only the Tool
panes' header looks, so the other `backlog-area` copies add nothing; `tests/usage-window.test.mjs` runs them all.

#### Repositories

The dialog's **Repositories** tab holds the repositories the IDE works with, its own list: no mod
asks the Backlog app for one. [Reviews](#reviews), [New session](#new-session), the
[GitHub account rows](#github-account-per-repository) and the [bell's](#needs-you) group names read
it from `<herdr app home>/backlog/repositories.json`:

```json
{ "repositories": [{ "repository": "acme/webshop", "alias": "webshop", "folder": "D:/Repos/webshop", "shown": true, "scout": false }] }
```

| In the tab | Does |
| --- | --- |
| **Choose folder…** | adds the repository a picked folder is a clone of: `owner/name` from git's `origin`, the folder the clone itself when a worktree or subfolder was picked. A folder that is no clone, or has no GitHub origin, is refused and says so |
| An `owner/name` and **Add** | adds one without a clone folder: Reviews and a pull request's Overview work; New session, its changes and its review sessions need the folder |
| Short name | what the lists call it; Enter keeps it, empty is the repository's own name. Reviews names two that share one by owner/name |
| **Choose…**, **Clear** | its clone folder. A clone of another repository is kept, as a fork's is, and the row says in red whose it is; so does a folder that is gone or that git cannot check |
| **Shown** / **Hidden** | a hidden one stays in the list and is left out of Reviews, whose poll never reads it, of New session and of the account rows |
| **Scout** | lets the scout look for improvements in that repository: its row in [Projects](#projects) then offers Start. It starts nothing itself. Off until it is turned on: only `"scout": true` is on, and any other value, or none, is off |
| **Remove** | takes it off the list; nothing on disk or GitHub changes |

While the list is empty the tab offers the repositories the IDE already knows, each ticked, and
**Add** keeps the ticked ones. They come from the folders of herdr's terminals and spaces, New
session's recent folders, `reviews.json`, `agent-settings.json` and `github-accounts.json`
(`find-repositories.js`), never from Backlog. Nothing is added without that click. Until then
Reviews keeps reading the repositories it last read, and New session lists the folders of live and
recent sessions; both show **Choose repositories…**.

A file that cannot be read whole counts for the part that can, and is never written over: the tab
says what is wrong, and only **Replace the file** writes it, with the old text kept as
`repositories.json.bak`; a file that cannot be opened at all has no such button. Each kept change sets the shared `backlog.repositories`, on which the other
mods read the file again, so no restart is needed. `mods/backlog-area/repositories.js` holds the
rules, copied byte for byte into the mods that read the list; `tests/repositories.test.mjs` holds them.

#### Mods update

The dialog's **Mods** tab compares the newest herdr-ide version Claude Code has installed, in
`~/.claude` or any [account](#accounts)'s folder (`plugins/installed_plugins.json` in each), with
the version stamped in `<herdr app home>/backlog/mods-version.json`. When the plugin is newer, or
nothing is stamped yet,
its one status line reads `Mods <plugin version> available — installed <stamp>` (or `installed
version unknown`) and the tab carries a dot; **Update**, shown only then, runs that plugin's
`scripts/install-mods.mjs` ([Pinned mods and layouts](#pinned-mods-and-layouts)) and herdr reloads
every mod and layout the copy changed. Nothing updates on its own, and herdr-app's own updates stay
herdr's (Settings). `mods/backlog-area/mods-update.js` holds the comparison and the lock file's
rules, held by `tests/install-mods.test.mjs`, which also runs the script end to end.

## The Backlog theme

`theme/backlog-theme.js` is the one module every Backlog mod imports for its look: the plugin's own
dark design tokens in `theme/tokens.json` — the colours, the Inter, Poppins and Fira Code families,
type sizes, weights, spacing, radii and border widths, in px — the state colours the design draws for working, needs
you, done and idle, herdr's theme colour names, `palette` (below), and helpers that style an
element a mod built and return it: `row`, `badge`, `sectionHeader`, `button`, `message`, `chip`,
`hoverItem` and `hoverButton`.

`message` is every inline error, warning or info line a mod shows: a bordered strip on the tone's
surface, led by a round marker whose glyph says the tone (✕ error, ! warning, i info), so the tone
never rests on colour alone. The helpers build no element, so the mod passes its own `div()` as
`marker`, then adds the text and any action. `messageTone(tone)` returns the tone's `surface`,
`ink` and `glyph`; any other tone is an error.

```js
import { row, badge, sectionHeader, message, state } from "./backlog-theme.js";

sectionHeader(h_flex(), "2 · agents");
row(h_flex().id("agent-x"), { selected }).child(...).child(badge(div(), { tone: "needsYou" }).child("1"));
message(h_flex().mx(8), { tone: "warning", marker: div() }).child(div().flex_1().min_w(0).child(text));
```

| State | Colour | Token |
| --- | --- | --- |
| working | `#7FD1C1` | `state.working` |
| needs you (herdr's `blocked`) | `#F0A868` | `state.needsYou` |
| done | `#72C086` | `state.done` |
| idle | `#8595AD` | `state.idle` |

The module is generated: `node plugins/herdr-ide/theme/generate.mjs` rewrites it from
`tokens.json`, appending the hand-written `theme/helpers.js`, copies it byte for byte into every
`local:` mod's folder `mods.lock.json` lists — a herdr mod imports only from its own folder, so each
imports `./backlog-theme.js` and the copy travels with the mod — and sets the root of
`layouts/backlog.json` from the same values — `theme` (herdr's dark `graphite`, for its ANSI
colours), `colors` (every herdr colour name the mods draw with), `font` Fira Code and `ui_font`
Inter. `--check` exits 1 when the module, a mod's copy or the layout is stale. Edit
`tokens.json` or `helpers.js`, never the module or a copy. The plugin owns these values: they
started as Backlog's `components.css` tokens and no longer follow that stylesheet, so a Backlog
restyle reaches herdr only by an edit here. The generator refuses a `tokens.json` group that is
missing, extra or holds a value of the wrong kind. `tests/theme.test.mjs` holds every token the
module exports to `tokens.json`, and the module and layout to what the generator writes; `tests/shared-copies.test.mjs`
fails on any mod's copy that drifted from `theme/backlog-theme.js`.

Every mod draws from it, Backlog's own and the four vendored ones alike, so each matches its
artboard in the design. A mod reads its colours as `palette(theme())`: herdr's theme names with
Backlog's value for each, whatever theme the person picked in herdr (a theme pick overrides the
layout's `colors`), plus the design's tints herdr has no name for — `strong`, `light`,
`warning`, `error`, `errorText`, `success`, `successText` and `info`. Words are in Inter, titles
in Poppins, code and figures in Fira Code. `tests/theme.test.mjs` fails on a local mod whose
`main.js` does not import the module or that reads `theme()` outside `palette()`. Each vendored
mod's `CHANGES.md` says what the restyle changed against its original. `mods.lock.json` pins no
gallery mod; the layout's `pane` and `workspace-chrome` are herdr's own built-ins, drawn in the
layout's `colors`.

[`docs/backlog-layout.png`](docs/backlog-layout.png) is a `herdr-app shot` of the whole layout,
taken on herdr-app 0.1.20 from a sandbox home with no Backlog app running.

### Buttons on hover

An item's secondary button shows only while the pointer is on the item, as in Claude Desktop. This
holds for every mod, and for a new button too.

| A button | Shows |
| --- | --- |
| An icon that acts on the one row, message, code block or section header it sits on | while the pointer is on that item |
| The same, while it has something to say: a tick after a copy, a spinner, its own open menu | until that is over |
| One that answers something waiting on the person: Approve, Resume, Send to session, Try again | always |
| A `×` that takes off what the person just added, or closes or dismisses | always |
| A labelled button, a tab, a filter, a fold chevron, and an area's, a card's or the top bar's own buttons, such as the usage card's Refresh | always |

At rest the button is transparent and keeps its place, tooltip and accessibility label: nothing moves
when it shows. State never hides: a dot, a badge, a count or a time shows at rest.

Today these are Start, Stop, **+** and the gear in [Agents](#agents) and [Projects](#projects), the
copy buttons and a pull request's `⋯` in [the Activity pane](#the-activity-pane), and in
[the chat](#the-chat) the fork button of a message and the copy button of a code block.

A mod wraps the item in `hoverItem(el, view, key)`, which keeps `view.hovered`, and the button in
`hoverButton(el, view.hovered === key)`. The chat passes `restMs`, so a button shows once the pointer
rests, and scrolling quickly past redraws nothing.

## The top bar

`backlog-topbar` is the design's TopBar, 48 px above every area. Left to right: the Backlog mark,
as wide as the menu under it; Claude's weekly limit and today's token budget; on the right the
notifications button and Stop all agents.

The bar is also the window's title bar. The layout sets `"titlebar": "none"` on its root, so herdr
draws no system title bar, and `"window_drag": true` on `topbar`. Dragging the brand or the empty
space between the meters and the actions moves the window, and a double-click there maximises or
restores it. The meters, the bell, Stop all agents and the window buttons take their own press, so
none of them starts a drag. On Windows and Linux, where herdr's `window().buttons` is true,
minimise, maximise — restore once maximised — and close sit flush at the right end, each the bar's
full 48 px high and 46 px wide; close turns the error colour on hover. On macOS the system's traffic
lights stay, at the root's `traffic_lights`, and the brand leaves them room inside the menu's width.

The weekly meter runs Agent Usage's limits step — `collect.mjs --limits` in the installed
`backlog-usage`, the same light poll its glance makes — every minute while the window is visible,
and takes the reading the Agent Usage dialog publishes in `backlog-usage.limits` when that one is
newer. It reads *—* until a statusline has written a reading into
`<account folder>/statusline/.usage-cache.json`; nothing Backlog installs writes one, and
`backlog-usage`'s `statusline.mjs` is the writer to wire in by hand (below). A click opens the Agent
Usage dialog. The meter is the Default account's (`~/.claude`); once another
[account](#accounts)'s folder holds a statusline reading, a short line beside it names each, as
`Work 70%`. The Agent Usage dialog offers a choice of account over its ranges, and shows a row for
each account under the verdict: its reading, else the weekly limit its transcripts say it hit and
when that resets, else why there is nothing — never a percentage no reading gave.

`statusline.mjs` takes the document Claude Code pipes to an account's `statusLine` command, writes
its `rate_limits` to that account's cache file, and hands the same document on to the command given
after `--`, printing what that prints. To wire it, put it in front of the account's own command in
its `settings.json`:
`"statusLine": { "type": "command", "command": "node <herdr app home>/mods/backlog-usage/statusline.mjs -- <the command there before>" }`.
Claude Code passes `rate_limits` only to claude.ai subscribers, after a session's first reply.

The budget meter and Stop all agents are the IDE's own [pickup quotas](#pickup-quotas) (local ADR
0094 §18 and §20), not Backlog's limits: the bar reads `quotas.json` every 5 seconds and counts today's
spend every minute while the window is visible. The meter is the uncached tokens the sessions herdr
started spent today, the UTC day, over the IDE's daily budget; it reads *—* while no budget is set,
turns blocked once the budget is reached, and its tooltip names the entries at the per-entry cap. A
click opens the Agents tab, where the quotas are set. Stop all agents writes `stopAll` to
`quotas.json`: the orchestrator and every project manager stop at their next check-in, and running
sessions finish their turn. While it is on the button reads Release agents and clears it. Backlog's
kill switch stays the app's and the phone's.

The notifications button is the [needs-you](#needs-you) bell: it polls Backlog, raises the toasts
and shows the count `backlog.needsYou` holds, from byte copies of `backlog-notify`'s `needs-you.js` and
`backlog-area`'s `sources.js` (`tests/shared-copies.test.mjs` holds them). A click opens the
Notifications page in the Session area on the oldest open question. With `questions`
[off](#a-mods-grant-on-backlogs-listener) the bar has no bell, polls and raises nothing, and leaves
`backlog.needsYou` empty; everything else on it stays. `bell.js` holds the poll, with
`bell.test.mjs`.

The bar also runs the [Reviews](#reviews) poll every 2 minutes while the window is visible, from its
copy of `backlog-reviews`' `reviews-poll.js`, and publishes `backlog.reviews`. After a herdr start
it publishes the list kept in `backlog/reviews.json` until the first read answers.

Every ten minutes, hidden or not, the bar starts the [error reporter](#error-reports), which ends at
once while reporting is off.

## Needs you

The top bar's bell reads `list_needs_you` every 5 seconds while the window is visible, backing off to
30 seconds after a failure: every question Backlog holds open for the person — a Claude session's
through the question relay (local ADR 0094 §9), a delivery run's gate, a long-running agent's `ask`. It
raises a herdr notification through `notify()` for each new one and shows the count on the bell.
With the top bar off nothing polls: the chat's question card reads Backlog itself only while `backlog.needsYou` was never published; turned off mid-session, the last list stays until the next restart.

With `questions` [off](#a-mods-grant-on-backlogs-listener) there is no bell, no toast and no badge for a
question, and the bell mode and the Notifications page read and draw nothing. What was listed goes
within seconds. A question asked meanwhile stays open in Backlog, and raises its toast once questions
are on again.

The questions are listed in the Menu's bell mode (`backlog-notify`, props `{ "role": "menu" }`), the
last child of the [menu's](#the-menu-column) `menu-modes` stack: the filters, then the groups. The
mode draws no header row; the count sits on the switcher's bell. It polls nothing itself.

- **Groups.** One foldable group per project, with its count, named by the repository's short name in
  [the IDE's list](#repositories), else its owner/name. The questions without a repository sit under *No
  project*, last; the other groups are ordered by their oldest open question, so a filter never
  reorders them, and the questions inside a group oldest first.
- **Rows.** The title, then its kind, where it came from and its age; the picked one highlighted. A
  delivery run's question (subject `sessions/run/<runId>`) is an *Approval*, every other one a
  *Question*. Where it came from: *Delivery run*, the name of the session it waits in (its herdr
  tab's, else its terminal's; *Claude session* when it runs nowhere here), else the place or system
  its origin names.
- **Filters.** A project dropdown, *All projects* first, then *All*, *Approvals* and *Questions*
  with their counts in the chosen project. They live in `backlog.notificationFilter`
  (`{ project, kind }`), so the page's pager reads them too. With nothing waiting they are hidden and
  the list says *Nothing waiting on you.*, at 13 px, or *Backlog could not be read. The bell in the top bar says why.*; with nothing let through, *Nothing matches
  these filters.*

A question is answered on the **Notifications page**, the Session area's `question` view
(`backlog-notify`, props `{ "view": "question" }`), the phone's card filling the area: on top the
pager — Previous, *n / total* with a dot per question, Next — then the meta line — the kind and
severity as glyphs, the system, then the project, the source and the age — then the whole title, the summary and
the question's Markdown body, the evidence the asker gave, scrolling above the answers. A delivery run's
stages in that body (its `run-stages` fence) are a row of steps, as on the Backlog app's cards: a press
opens what a stage reported, and a blocked stage or one without evidence starts open. Under the
choices, only where the question or one of its choices takes text, the label *Or answer in your
words* stands above a free-text field that reads *Type your answer*; a question that offers only
choices shows its choices alone. It answers
through `answer_question`, as this desktop, so the phone app and the Backlog app see the same
question answered, then moves to the next open question; with none left it says *Nothing waiting on
you.*, at 13 px as in the list, and stays. It reads `list_needs_you` for the full questions only while it shows. Previous,
Next and the move after an answer follow the list: its order, through what its filters let through. The Session
header names it *Notifications* and draws no Chat, Terminal or Activity there, and the Activity pane
is hidden; picking a session in the menu or New session leaves it.

Everything that opens the page writes the question to show to `backlog.selectedQuestion`
(`{ id, at }`) and runs `backlog-area.notifications`, which expands a collapsed Session area — leaving
full screen — selects the page, and switches the Menu to its bell mode:

| From | Question |
| --- | --- |
| A row of the Menu's bell mode | that one |
| The bell | the list's first row under its filters, else the first row unfiltered |
| A toast's click (`backlog-topbar.notification-<id>`) | the one it raised |
| The palette's **Answer what Backlog is waiting on** (`backlog-area.answer-notifications`) | the first open one, with the filters cleared; it works with the top bar off |

Previous, Next and an answer move the pick, so the highlighted row is always the question shown; a
pick no longer open settles on the question shown. A toast or the bell that opens a question the
filters hide clears the filters first, so the list shows it. The palette's Answer clears them
always, hidden question or not (`answerWrites` in `mods/backlog-area/buttons.js`, held against
`needs-you.js`'s `FILTER` and `ALL` by `tests/layout.test.mjs`). herdr delivers a `<mod>.<command>` to shown copies
only, which is why the toasts go to the top bar, always on screen while it is on.

The question shown sets the session the tool panes follow
(`backlog.selectedSession`, `from: "notifications"`, with the question's `id` and its `evidence`): a
session's question (subject `sessions/session/<transcript id>`) the terminal labelled
`claude.session=<id>`; a delivery run's (subject `sessions/run/<runId>`) the terminal found by looking
the run up in [the run files](#the-run-files) of every live terminal's worktree and matching its
`sessionIds` (the only terminal there when none matches). A question with no live terminal selects `terminal: null`, which every
pane reads as nothing to follow — never the focused agent — until the page is left. A run question
also offers **Changes**, **Delivery**, **Artifacts**, **Evidence** and, when its evidence names the devbook, **Devbook** — only those the Tool panes draw:
each expands the Tool panes and selects that tab, and the page stays. `mods/backlog-notify/` holds
the logic in `needs-you.js`, `notifications.js`, `review.js` and `stages.js`, each with its tests.

The bell publishes what waits in herdr's shared state, for the menu mods' badges, the switcher's
bell and the bell mode:

```js
shared("backlog.needsYou") // { count, sessions: [transcript id], questions: [{ id, title, session, askedAt, repository, project, kind, source }], error }
```

Each question carries its `repository` (owner/name, null without one), the `project` it is listed
under (the alias, else the owner/name), its `kind` (`approval` or `question`) and its `source`; the
bell takes the aliases from [the IDE's list](#repositories). Every copy of
`needs-you.js` — `backlog-notify`'s, `backlog-topbar`'s and `backlog-chat`'s — stays byte-equal.
`sessions` holds each Claude session with an open question once, by the transcript id its
`link_session` carries and the orchestrator labels its terminal with (`claude.session=<id>`);
`error` is true while Backlog cannot be read, so a menu keeps its badges rather than clearing
them.

## The menu column

The menu column is a mode switcher over one mode at a time. The switcher sits in the
Menu header (`sidebar-head`, `backlog-area` with `props.modes`), on one row with New session and
Collapse: **Work**, **Reviews**, then a bell. Under it the `menu-modes` stack holds one child per mode — `menu-work`, a column of Shaping, Agents
and Projects, `backlog-reviews`, the team members' [pull requests](#reviews), and
`backlog-notifications`, the [Notifications](#needs-you) list. A click selects that child
(`layout.select`), as the Session header switches its `views`; it never hides or shows a part, so
[Layout settings](#layout-settings) keeps its switches, and it changes the menu alone: the Session
area and the tool panes stay as they were. The window starts in Work and keeps the chosen mode until
it closes. herdr keeps a stack's child across restarts, so the first `backlog-area` copy to start
selects Work once per app start (`backlog.menuStarted`); a window with the Session area collapsed
starts in Work too. The bell is left out while [questions are off](#sources). It draws no word, only its icon and the count `backlog.needsYou` holds; Reviews
draws its word and the count of pull requests waiting on the person that `backlog.reviews` holds.
Every count shows in every mode; a tooltip, herdr's accessible name, reads *Notifications, 4
waiting* or *Reviews, 3 for you*. The top bar's bell, a
toast's click and the palette's **Answer what Backlog is waiting on** switch the menu to the bell
mode as they open the page. Each mode is as wide as its word, or its icon and count, with the switcher's
spare width shared out, and none wraps, so at the Menu's 240 px minimum every mode stays readable. Collapsed, the Menu's rail shows Expand, then one
icon per mode with its count under it; an icon opens the Menu in that mode.
`mods/backlog-area/menu-modes.js` holds the rules, held by `menu-modes.test.mjs` and, against the
layout, `tests/layout.test.mjs`.

The lists are five mods, each installed, updated and restyled on its own: Shaping,
Agents, Projects, [Reviews](#reviews) and [Notifications](#needs-you). They replace herdr's shipped sidebar (its `spaces`
and `agents` lists) and share the session selected in the menu, as herdr shared state
`backlog.selectedSession` (`{ terminal, tab, from }`; a pick from Notifications adds `question` and
`evidence`, and may have `terminal: null`), the question picked, as `backlog.selectedQuestion`
(`{ id, at }`), and the rows marked unread, as `backlog.unread`; the tool panes report their content
as `backlog.toolContent`. Every key they share starts `backlog.`. A sixth, `backlog-sessions`, draws in none of them: it is the [New
session](#new-session) view the Menu header's + shows in the Session area, and the [session
menu](#the-session-menu) they open.

### Reviews

`backlog-reviews` is the Reviews mode: every pull request still open in the repositories shown in
[the IDE's list](#repositories), by someone else, also when nobody asked for the person's review. Drafts, bots
and anything opened by one of the accounts gh is signed in with are left out. A pull request whose
author's account is gone is listed, its author shown as *deleted account*. It reads GitHub
through gh, not Backlog's own pull request contract: `reviews.mjs`, a Node script beside the mod,
reads each repository with `gh api graphql` as the account chosen for it ([GitHub account
per repository](#github-account-per-repository)) and asks the same call which pull requests ask for
the viewer (`review-requested:@me`, by name or through a team).

Both lists, the open pull requests and those that ask for the viewer, are read to their end, 100 a
page and one gh call a page, up to 10 pages each. A repository with more than was read is marked
`cut` in the document, and its group says *This list is not complete: the repository has more open
pull requests than are read.* A page that cannot be read fails that repository's whole read.

One foldable group per project, named by its alias, with the number waiting on the person. Inside
a group, by place and then longest waiting first:

| Place | When | Row says |
| --- | --- | --- |
| 1 | the person's review is requested | *asked 2d ago* |
| 2 | new commits since the person's last review | *changed 1d ago* |
| 3 | nobody asked and the person has not reviewed it | *open 3d* |
| 4 | the person commented or asked for changes, and nothing is new | *waiting on author* |
| 5 | the person approved it, and nothing is new | *approved* |

A row also shows the author, the number and, in red, *checks failing*, else what its review stands at — *reviewing* or *3 to decide* ([the Remarks tab](#the-remarks-tab)); a click opens [its
page](#a-pull-requests-page) in the Session area, and the row stays highlighted while it shows.
The count on the switcher, the rail and each group is places 1 and 2 only. Two filters, a project
and a team member, sit above the groups, hidden while there is nothing to filter; with nothing open
the mode reads *No team member is waiting for your review.*, and with nothing left by the filters
*Nothing matches these filters.*

The read runs every 2 minutes while the window is visible, from the [top bar](#the-top-bar), so it
runs in every mode and with the Menu collapsed, as the bell's does, and once more when the mode
opens on a list older than 30 seconds. Each read covers the repositories
shown in [the IDE's list](#repositories) and publishes the script's answer as `backlog.reviews`; a
change to the list starts a read, and a hidden repository leaves the mode before that read ends. The script keeps the repositories it read and the rows in
`<herdr app home>/backlog/reviews.json`. While the list is missing or cannot be read, the kept
repositories are read again and the mode says so, with **Choose repositories…**. After a herdr start the mode shows that kept list
until the first read answers, and the top bar publishes it for the counts. A project that cannot be read keeps its last rows
and says *Could not be read from GitHub.* with **Try again**, which reads that project alone; the
others are unaffected. When GitHub answers for no project at all, the mode shows *Pull requests
could not be read from GitHub. Check your GitHub sign-in, then try again.* and **Try again**. The
mode raises no toast. `reviews.mjs` (the read), `reviews.js` (the groups, filters and words) and
`reviews-poll.js` (the poll, copied byte for byte into `backlog-topbar`) are held by
`reviews.test.mjs` on recorded gh answers in `tests/fixtures/reviews`.

### A pull request's page

A click on a row of Reviews writes the pull request to `backlog.selectedReview`
(`{ repository, alias, number, at }`), makes the tool panes follow nothing
(`backlog.selectedSession` `{ terminal: null, from: "review", review: "<owner/name>#<number>",
evidence: ["changes"] }`) and runs `backlog-area.review`, which expands a collapsed Session area —
leaving full screen — and selects the `review` view: `backlog-reviews` with `props.view: "review"`.
The Menu stays in Reviews. The Session header reads `webshop #412` — the project's alias and the
number — with *Review* beside it, and draws no Chat, Terminal or Activity; the Activity pane is
hidden as on the Notifications page ([the Backlog layout](#the-backlog-layout)). Picking a session,
a question or New session leaves the page.

The page opens with the title and why it is listed, from the row's place: *Sanne asked for your
review 2 days ago*, *… pushed changes after your review*, *… opened it …; nobody asked you yet*,
*Waiting on … since your review …*, *You approved this …*. Its tabs are **Overview** and
**Walkthrough** ([the Walkthrough tab](#the-walkthrough-tab)) and **Remarks** ([the Remarks
tab](#the-remarks-tab)). The Overview shows, above the [skill cards](#the-review-session):

| Line | From |
| --- | --- |
| the description's first paragraph | plain text: a template's `<!-- -->` and Markdown heading lines dropped, cut at 600 characters |
| Checks | the head commit's: *14 of 14 passed*, *1 of 9 failing* (red), *2 of 9 running*, *No checks* |
| Other reviewers | each one's latest review but yours, then the open requests: *Milan approved, team web is asked*; *None yet* |
| Since your review | *You have not reviewed this yet*, *Nothing new*, *2 commits since your review*, or that the branch was pushed again |
| Reviews posted as | the account chosen for the repository ([GitHub account per repository](#github-account-per-repository)), else gh's active one |
| **Open on GitHub** | `https://github.com/<owner/name>/pull/<number>`, built from the pick, never an address GitHub gave |

Every word from GitHub is drawn as text: nothing is rendered as Markdown, run or followed.

On each pick the page runs `review.mjs` once: one `gh api graphql` call as the repository's account,
then, when [the IDE's list](#repositories) holds a clone folder for the repository, one `git fetch` there of
`refs/pull/<number>/head` into `refs/backlog/reviews/<number>` and the base branch into
`refs/backlog/review-bases/<number>`, from `https://github.com/<owner/name>.git`. The account's token
reaches that one git process as an HTTP header in git's environment (`GIT_CONFIG_*`), never in an
argument, a file or the clone's config. The fetch writes those two refs and their objects only — no
tag, no `FETCH_HEAD`, never the working tree, a branch or the index. The page publishes the result
as `backlog.reviewChanges` for [the Changes tab](#the-changes-tab). Without a clone folder the
overview still shows. `review.mjs` and `review-page.js` are held by `review.test.mjs`, the fetch on a
temporary repository.

### The Walkthrough tab

The tab draws the stored `walkthrough.json` ([pr-walkthrough](#pr-walkthrough)), read again with the
session's status every 5 seconds while the page shows, so it reads finished as soon as the skill
saves the file, without a reload. While the walkthrough runs the tab title says *running*.

| State | Shows |
| --- | --- |
| Not started | what the skill does and **Walk me through it**, which starts it as the card does; off, saying why, while it cannot start |
| Running | *Claude is reading 3 files for the walkthrough.* — the files the fetch counted — and **Stop**; *Claude is waiting for your permission or an answer.* with **Show progress** while it waits on the person |
| Finished | the gist, then the numbered steps — title, text, and file with its lines — and under them the files in `rest`, folded, each with why it can be skimmed |
| Older head | the same, under *The pull request changed since this walkthrough: its lines may have moved.* with **Walk me through it again** |
| Cannot be read | that the stored walkthrough cannot be read and why — an empty file, not JSON, or no gist or steps — with **Walk me through it again** |

A step's click publishes `backlog.reviewJump` (`{ review, file, start, end, side, at }`) and opens the
Changes tab, which shows its file at its lines, on the old side for removed code, marked. The step
whose lines Changes shows is marked in the tab. Opening the tab on a finished walkthrough shows its
first step in Changes, unless a step is shown already. **Walk me
through it again** sends the skill to the session again; sent after the stored file was written and
neither stopped nor its session gone, the walkthrough reads running until the new file is saved
(`review-session.js` `skillState`, from the file times `review-session.mjs status` answers).

Under the steps, **Ask Claude about this change** sends the question typed to the pull request's
session — resuming or starting it as a card does — and shows its chat, where the answer appears;
it is no skill run, so no card changes. Beside it, while the installed `herdr-ide` has
`pr-review`, **Review it** starts the review, **Show progress** shows it while it runs, and **See
remarks** shows the [Remarks tab](#the-remarks-tab) once the review is done. `walkthrough-tab.js`
holds the rules, held by `walkthrough-tab.test.mjs`.

### The Remarks tab

The tab draws the stored `remarks.json` ([pr-walkthrough](#pr-walkthrough)): the remarks
[`pr-review`](#pr-review) drafted, those the person made in a walkthrough, and the person's own from the
Changes tab, read again with the session's status every 5 seconds. Only a press on the bar under the
remarks posts them, as one GitHub review; no skill or session posts.

| State | Shows |
| --- | --- |
| Not started | what the skill does and **Review it**, which starts it as the card does; off, saying why, while it cannot start |
| Running | *Claude is reviewing 3 files. Its remarks appear here.* — the files the fetch counted — and **Stop**; *Claude is waiting for your permission or an answer.* with **Show progress** while it waits on the person |
| Finished, nothing found | *Claude found nothing to remark on.* |
| Finished | each remark: its kind, file and line, words, and **Approve**, **Reject** and **Edit**; a posted one says *Posted* with **Show the review on GitHub** instead |
| Older head | the same, under *The pull request changed since this review: its remarks may be on lines that moved.* with **Review it again**, when the last review ran at another head commit than the page's; the page first reads the pull request again, once, so a review of a head pushed since it opened is not called old; a remark kept from an earlier head says *on an older commit* on its row |
| Cannot be read | that the stored remarks cannot be read and why, with **Review it again** |

| Action | Does |
| --- | --- |
| **Approve**, **Reject** | records the decision (`approved`, `rejected`); the one chosen, pressed again, takes it back. A rejected remark stays, struck through |
| **Edit** | opens a box with the words; what is typed is saved 0.4 seconds after the last key, keeping the drafted words as `drafted`, and does not approve; a rerun of the review keeps an edited remark and drafts nothing on its place ([pr-review](#pr-review)). **Done** closes it |
| a remark's click | publishes `backlog.reviewJump` with the remark and opens the Changes tab, which shows its line, marked, with the remark under it |

The bar under the remarks is drawn once a review is finished, and in any state while a remark waits
to be posted, the person's own before any review included.

The tab's title says *3 to decide* while remarks wait, *running* while the review runs, and *all
decided* only after a finished review with remarks of which none waits; the
Reviews row says *reviewing* while it runs and *3 to decide* while remarks wait — `review-session.mjs
marks`, read every 5 seconds while the mode shows and at once after a remark is saved
(`backlog.reviewRemarks`). A rerun of the review replaces only its own undecided remarks the person did not edit. Every change
runs `remarks.mjs` (`decide`, `edit`, `add`), which writes through the shared store.
`remarks-tab.js` holds the rules, held by `remarks.test.mjs` with the store, two writers at once and
the script. A decision pressed while another is saved waits its turn: the presses run one at a
time, in the order pressed (`pressQueue` and `failureToShow` in
`mods/backlog-reviews/remark-actions.js`, held by `remark-actions.test.mjs`). A save that failed
stays said after the presses behind it saved, while its pull request is still the one shown.

#### Posting the review

The bar under the remarks says what will be posted and to whose pull request — *2 approved remarks
will be posted to sanne's pull request, all marked "AI: " as Claude drafted them. 1 still to decide
and 1 rejected stay here.* — with an optional
message and **Comment only**, **Request changes** and **Approve pull request**. The clause names how
many of them Claude drafted and is left out when it drafted none. A press runs
`post-review.mjs`, which posts one review through gh as the account chosen for the repository, pinned
to the head commit the remarks were made for:

| Part | Goes to GitHub as |
| --- | --- |
| each approved remark not posted before, on a line | a review comment on that line; on a removed line the diff's old side (`LEFT`) |
| one on a whole file | the review's body, under the file's name, after the message: a review holds no comment on a whole file |
| a remark Claude drafted | its words after `AI: `, also when the person edited them |
| the person's own remarks and the message | their words, unlabelled |

Rejected and undecided remarks stay in the tab, and so does one approved at an older head commit,
since its line may have moved; the bar counts each. The bar and `post-review.mjs` count what a press
posts by one rule (`isPending` in `remarks-tab.js`): approved, not posted before, made for the head
commit, and drawable by the tab. A remark the tab cannot draw is not posted. **Comment only** and **Request changes** are off
until a remark is approved or a message typed; **Approve pull request** posts without either. While a
review posts, all three are off, so a double press posts once.

| What happens | The bar |
| --- | --- |
| GitHub takes it | marks each posted remark `posted: { id, url, at }` in `remarks.json`, clears the message, reads the list again and says *The review is posted.* with **Open on GitHub** |
| GitHub's head is not the one the remarks were made for (read again right before posting) | posts nothing, says so, reads the pull request again, and offers **Review it again** |
| GitHub refuses it (HTTP 4xx) | shows GitHub's reason and keeps every remark and the message |
| the answer is lost (a timeout, a dropped connection, a 5xx) | reads the pull request's reviews first: one by the same account with the same head, kind and body since the press is taken as posted only when its comments are the ones sent, each file and its words as often; up to three such reviews are read, the newest first. None that holds them says to post it again; reviews or comments that cannot be read, or more than three that look like it, say to look on the pull request before posting again. An approval without remarks or words is an equal bare approval |
| `post-review.mjs` exits 2, as it does under any Claude session: `BACKLOG_REVIEW` is 1 or `CLAUDECODE` is set in its environment | posts nothing and says *The review was not posted: herdr was started from a Claude session's shell. Start herdr from another shell, then post again.* |

`post-review.test.mjs` holds the request each button sends, the label, the moved head, the lost answer,
the exact match of a lost answer by its comments, the refusal under any Claude session
and a refusal against recorded gh answers, and the bar's rules; nothing is sent to GitHub.
The bar's command, when a press may post and what a posted answer clears are `postArgv`, `mayPost`
and `afterPost` in `mods/backlog-reviews/remark-actions.js`; `remark-actions.test.mjs` holds them
and `main.js`'s use of them, and holds the bar's wait (`POST_TIMEOUT_MS`, 390 seconds) above the
script's slowest run: the 12 gh processes it can start (`GH_RUNS_MAX`), a token read before each of
six calls included, 30 seconds apiece.

### The review session

The walkthrough and the review of a pull request run in one Claude session. The Overview ends on
its skill cards: **Walkthrough** (`/herdr-ide:pr-walkthrough`) and, only while the installed
`herdr-ide` has a `skills/pr-review/SKILL.md` (read from the
`plugins/installed_plugins.json` of the account the session runs under, under the id
`herdr-ide@jsdotnet-herdr`, as the [hook](#held-read-only) is), **Review** (`/herdr-ide:pr-review`).

| Card | When | Offers |
| --- | --- | --- |
| Not started | never sent, stopped since, or its session is gone | *Walk me through it* or *Review it*; off, saying why, while the other skill runs |
| Running | sent to the live session | **Show progress** and **Stop**; *Claude is waiting for your permission or an answer.* while herdr reports it blocked or `backlog.needsYou` lists its conversation |
| Done | the walkthrough is stored (`walkthrough.json`), or a review ran (`review.json`, written also when it found nothing) | **Open**, which shows the session as Show progress does, while the session is there |

| Step | Does |
| --- | --- |
| Start | `tab.new` in the repository's clone folder ([Repositories](#repositories)), in the background (`focus: false`), named `Review <alias> #<number>`, running `bin/start-claude.ps1 --session-id <new id>` under the entry sessions' permission mode and the repository's account ([Launch settings](#launch-settings), [Accounts](#accounts)), with `--backlog-review --disallowedTools Edit,NotebookEdit,mcp__*` ([read-only](#held-read-only)); its first message is the skill and `https://github.com/<owner/name>/pull/<number>`. No worktree: the session reads the clone's files and the pull request through `walkthrough.mjs`. No card starts before the session's record has been read |
| Label | the terminal whose argv names the conversation gets `backlog.review=<owner/name>#<number>` and `claude.session=<id>`. Shaping, Agents and Projects leave a terminal with `backlog.review` out, so Work does not change; the session is reached from its page alone |
| The other skill | `hc send` to the labelled terminal; an unlabelled one herdr restored on the same conversation is labelled and sent to; with none, the launcher on `--resume <id>`, under the account recorded at the start, with that skill as its first message, labelled again. A live session that is not held read-only is never sent to (below) |
| Show progress | picks the terminal (`backlog.selectedSession` from `review`), shows the chat and focuses the tab; the Session header then offers *← webshop #412*, back to the page |
| Stop | Esc to the session, as the chat's Stop: the skill is interrupted, the session kept, and the card reads not started; an Esc that did not reach it says so and leaves the card running |
| A failed start or resume | no terminal within 30 seconds, a label refused, or Claude not reporting within 90: the card says why, the tab is closed — found by its name among the tabs new since the start when its terminal never showed — and the record is dropped, so the next click starts a new conversation |

The session's record is `session.json` in the pull request's [stored review folder](#pr-walkthrough),
`{ transcriptId, configDir, sent, stopped }`, written by `review-session.mjs`. After a Reviews read,
at most every 10 minutes, the mode asks GitHub (`gh pr view --json state`, as the repository's
account) about each stored pull request the read no longer listed in a repository it did read;
merged or closed, `refs/backlog/reviews/<number>` and `refs/backlog/review-bases/<number>` are
deleted from the clone, the stored folder is removed, and its session is ended once idle (`tab.close`,
else `terminal.kill`); one still working is ended on a later tick, the keys kept across window restarts.
While the clone is not known, or a ref could not be removed, the stored folder stays and a later
pass tries again; the reason is logged to `<herdr app home>/backlog/reviews-cleanup.log`.
`review-session.js` holds the rules and `review-session.mjs` the file and git work, both held by
`review-session.test.mjs`: the state rules, the label filter and the clean-up on a temporary repository.

#### Held read-only

A review session changes no file of the clone and posts nothing to GitHub. Four parts hold it:

| Part | Does |
| --- | --- |
| The flags | `--disallowedTools Edit,NotebookEdit,mcp__*` starts the session without those tools |
| The marker | `start-claude.ps1 --backlog-review` sets `BACKLOG_REVIEW=1` on the `claude` process and keeps the option in the resume command; without the option it clears the variable |
| The hook | `hooks/review-policy.mjs`, a `PreToolUse` hook on every tool (`hooks/hooks.json`), in sub-agents too. In a marked session it allows by name and denies the rest, and never asks; unmarked it answers nothing. Its handler carries `"onFailure": "block"`: a hook that cannot start, runs past its 60-second timeout, exits with a code other than 0 or 2 or writes output Claude Code cannot read blocks the call |
| The poster | `post-review.mjs` exits 2, with nothing read or sent, where `BACKLOG_REVIEW` is 1 or `CLAUDECODE` is set: no Claude session's shell posts a review through it. It reads the environment it is handed, so a session that clears the variables, imports its `post` itself or calls `gh api` is not stopped by it |

What the hook lets a marked session do; `hooks/review-policy.mjs` holds the exact lists:

- **Tools by name.** The tools that read, search, ask the person, hand work on, or keep the
  session's own to-do and task list. Every other tool
  is denied, one added later too, and so are the tools that read a background shell's output. A
  sub-agent that asks for `isolation` is denied: its worktree would have git run in the clone.
- **Shell.** One command: `node`, this plugin's `walkthrough.mjs` by its absolute path with no
  option before it, one of the script's commands, the pull request, and what that command reads —
  a path in the repository, a step number, or `"@<scratch file>"` by its full path.
  No `git` and no `gh`: either runs what a repository's configuration or its own options name.
  The session reads the clone with Read, Grep and Glob, and GitHub through the script. A call
  that chains commands, redirects, holds a character outside printable ASCII and the tab, or
  quotes part of a word is denied; a word holding `#`, `@`, a comma, `~`, a bracket, `*` or `?`
  is quoted whole. Git Bash rewrites a word it takes for a POSIX path, so in Bash a path in the
  repository is plain segments — letters, digits, `_`, `.`, `-`, spaces, no `_` first — and any other file is
  read from PowerShell or with Read in the clone; `/c/…` names a drive in Bash alone. In Bash a
  path holding a bracket, a parenthesis, `@`, `#` or a comma, or starting with `_`, is refused even
  quoted; both skills send such a path through the PowerShell tool, quoted whole. A path starting
  with `@`, `-` or `~` is refused there too and is read off `diff <pr>`.
- **Write.** Only a scratch file: a `.json`, `.md` or `.txt` file by a plain name, directly in
  `backlog-herdr-review` under the system temp folder, which nothing else reads, and outside the
  clone. No other folder under temp: the launcher's `--settings` file is there, which the launcher
  [writes again](#claude-after-a-reboot) at each start unless it holds exactly what the start merges.
- **Anything it cannot read.** Denied.

The limits:

- The session still reads GitHub as the account chosen for the repository.
- The hook guards tool calls, not what a person types in the tab's shell.
- A hook that cannot start, or runs past its 60-second timeout, blocks the call (`"onFailure":
  "block"` in `hooks/hooks.json`), in every session that loads the plugin, a marked one or not, on
  Claude Code 2.1.295 or later; an older Claude Code lets the call through. A hook entry has no
  condition on the environment, so the hook starts in every session; the 60 seconds are there for a
  busy PC, where node can take more than 5 to start and an ordinary session's calls were blocked.
  A plugin whose installed `hooks/hooks.json` registers the hook without `"onFailure": "block"`
  starts no session (`blocksOnFailure` in `review-session.mjs`), so the fail-open case left is a
  Claude Code older than 2.1.295, which nothing checks.

A start, resume or send is refused, with the reason on the card, where the session could not be held:

| When | The card says |
| --- | --- |
| the account the session runs under — the recorded one for a resume — has no `herdr-ide` installed as `herdr-ide@jsdotnet-herdr`, the id the launcher enables, an install of it has no `hooks/review-policy.mjs`, or its `hooks/hooks.json` does not register that hook with `"onFailure": "block"` | *Install or update the herdr-ide plugin for this session's account first: it is not installed there as herdr-ide@jsdotnet-herdr, the installed one has no review hook, or it lets a call through when its hook fails, so the session could not be held read-only.* |
| the installed launcher has no `# accepts: --backlog-review` line | *Update the Backlog mods first, from the Mods tab: the installed launcher does not take --backlog-review, so the session could not be held read-only.* |

A terminal started marked is labelled `backlog.review.held=1`. A live review session without the label
is stopped on the next card click and its conversation resumed marked. `tests/review-policy.test.mjs` holds the hook and its `onFailure`, `tests/start-claude.test.mjs` the marker, and `mods/backlog-reviews/review-session.test.mjs` the id against the launcher, the installed `hooks/hooks.json` and the account `status` reads.

### Shaping

`backlog-shaping` is part 1, at the top of Work: one row per session a person marked as shaping work by
starting its name with `ARTIFACT`, `DESIGN`, `RESEARCH`, `PLAN` or `+PLAN` (a colon, dash or space
after it), and one per run of devbook's `plan-check` skill, which reads `CHECK`. The name is the first
of the pane's name, the tab's name and the terminal's title that carries a prefix, Claude's spinner
left off; a check run is known by a name that starts with the skill's, or by its argv naming the
skill. `final-check`, the skill's name before it moved from backlog-tools, is read the same way.

| Row | From |
| --- | --- |
| Prefix, title | the name, split at the prefix |
| Dot | herdr's state: needs you (`blocked`, or a question in `backlog.needsYou` for its `claude.session`), working, idle, done |
| Badge | needs you; the header counts those rows |
| Order | needs you, working, idle, done; within a state the tab's latest change first |

A click focuses the session (`agent.focus`) and writes it to `backlog.selectedSession`. Long-running
agents (`backlog.agent`) belong to Agents, and the sessions a plan starts (children of its terminal,
labelled `backlog.entry`) to Projects, under their project; the `+PLAN` session itself stays here.
A pull request's [review session](#the-review-session) (`backlog.review`) is listed nowhere in Work.

With no row the section collapses to its header (`1 · SHAPING`, 34 px, `COLLAPSED_PX`), so
Agents and Projects take Work's height, and it takes its weight of 1 back when a row
appears. A one-second tick compares the rows with the block's size in herdr's `layout()` and runs
`layout.resize` only when the section empties or fills; a height dragged open while it is empty
goes back to the header, and one dragged while it has rows stays. The layout's `min` for the block
is 34 so herdr does not hold it open. The collapsed section draws no hint: a session is marked as
shaping work by its prefix, as above.
The model is `shaping.js` (`resizeFor` for the size), held by `shaping.test.mjs`.

### Agents

`backlog-agents` is part 2: one row per long-running agent, each a pinned herdr tab. The skill of each
but the assistant is [a setting](#skills): the orchestrator's, tend-brain's (*Tidy the inbox*) and the
Goal tracker's (*Track goals*). Title, glyph, folder, account and model stay the same for any skill.

An agent has a row while its skill is found in the Claude folder it starts under: its account's,
`~/.claude` for Default. The mod looks at its start, within seconds of a change in Sources, at each
Start, and otherwise once a minute (`job-skills.js`). A look that fails keeps the earlier answer.

| The agent's job | Not running | Running |
| --- | --- | --- |
| Its starting skill, not found | no row; its palette commands do nothing | its row, with Stop |
| A skill the person named, not found | its row, with *skill not found* in place of Start | its row, with Stop |
| Off | no row; its palette commands open the Sources tab | its row, with Stop |

The Agents tab of the settings has no folder, account or model rows for a job that is off.

| Row | Glyph | Runs, unless changed | Tick |
| --- | --- | --- | --- |
| Orchestrator | network | `/loop /backlog-herdr:orchestrator` | 30 min |
| tend-brain | brain | `/loop /backlog-tools:tend-brain` | 30 min |
| Goal tracker | target | `/loop /backlog-tools:track-goals` | 30 min |
| Assistant | chat bubble | Claude, no loop | — |

Each row carries its agent's own glyph (`icon` in `agents.js`, an SVG beside the mod) after the dot,
coloured as its title: muted while the row offers Start. Start and Stop are square icon buttons — a
play and a stop glyph (`play.svg`, `stop.svg` beside the mod) — whose label, such as `Start
tend-brain` or `Stop tend-brain: closes its tab`, is their tooltip and accessibility label. They and the
header's gear [show on hover](#buttons-on-hover).

A row reads herdr's live data, never Backlog itself: its dot is the agent's herdr state, a
needs-you badge shows while it is `blocked` on the person or `backlog.needsYou` lists its session
(the header counts them), and the tick column
says `now` while it works, else how long ago its last tick started and when the next is due — the
last working start herdr reported, kept by the mod across window restarts, plus the skill's
fallback pace (the `/loop` interval is not visible to herdr). A click opens the agent's tab
(`agent.focus`) and selects it in the menu.

An agent is the live terminal labelled `backlog.agent=<key>`. A row without one offers **Start**:
`tab.new` named for the agent, focused, in the agent's folder ([Launch settings](#launch-settings)),
running Claude through `bin/start-claude.ps1` under the long-running agents' profile with
`/loop /<skill>` as its first message,
so a reboot brings it back on the same conversation, which it names up front (`--session-id`). The
mod then labels that tab's terminal `backlog.agent=<key>` and `claude.session=<id>`, and pins it
(`terminal.pin`) once its agent reports. The palette's **Open the orchestrator** and its siblings
(`backlog-agents.open-<key>`) do what a click does. A running agent's row offers **Stop**, as does
the palette's **Stop the orchestrator** and its siblings (`backlog-agents.stop-<key>`): it cancels a
Start still in progress and closes the agent's tab (`tab.close`, which herdr confirms while the
agent works; `terminal.kill` when the tab is not known), so the row reads missing and offers Start
again. A **stopped** row — its labelled terminal a shell Claude left — opens that tab on a click, as a
running row does, and its **Start** resumes the conversation the terminal names (`claude.session`)
with `--resume <id>` and the `/loop /<skill>` message when its transcript
(`<account folder>/projects/<folder>/<id>.jsonl`, `~/.claude` for Default) is under the account it
starts under; else it starts a new one. Each agent runs under its account ([Accounts](#accounts)). Either
way the old tab is closed (`tab.close`, else `terminal.kill`), so no unlabelled agent shell lingers.
An agent with no folder, or only the home
folder, starts nowhere else: Start opens the folder picker first and keeps the folder chosen;
cancelling starts nothing. The gear on the header, and the palette's **Backlog agents settings**,
open the Agents tab of the [Backlog settings dialog](#layout-settings).

Props: `{ "agents": { "<key>": { "folder", "pace", "skill" } }, "launcher" }` — a `folder` serves only
while the Agents tab sets none for that agent; `pace` (minutes) matches a `/loop` given an
interval; a `skill`, a name as in Sources with or without a leading slash, serves only while the person
chose none there, also where the starting value is `off`.

### Projects

`backlog-projects` is part 3, below Agents: one folding group per repository, each headed by its
project-manager row and its scout's, then the sessions working there, ordered by their delivery state: needs you,
running, parked, idle, landed, ended.

The head row is the repository's [project manager](https://github.com/JSdotNet/Backlog/blob/main/plugins/backlog-herdr/README.md#the-project-manager): the live terminal
labelled `backlog.agent=project-manager`, its group found from its folder. It shows a clipboard
glyph (`clipboard.svg`), coloured as its title, the agent's herdr state and the needs-you badge,
and a click opens its tab. With none running — or only one whose agent stopped, a tab left at its shell that reports no status — the row offers
**Start**, while [its skill](#skills) is found in the Claude folder it would start under (looked for as
[Agents](#agents) does; without it the stopped one's row goes too, or says *skill not found* for a skill
the person named). With the job off there is no head row, but a running one keeps its row and Stop
until it ends. Start is `tab.new` named `PM <name>` in the clone folder (git's common dir), running Claude
through `bin/start-claude.ps1` under the long-running agents' profile ([Launch
settings](#launch-settings)) and its repository's account ([Accounts](#accounts)) on a conversation named up front, with
`/loop /<skill> <owner/name>` (its `origin`) as its first message; the mod
labels the terminal `backlog.agent=project-manager`, `backlog.repository=<owner/name>` and
`claude.session=<id>`, and pins it once its agent reports; while it starts, the button shows a
spinner. A running project manager's row offers **Stop**: it drops a Start still in progress and
closes the manager's tab (`tab.close`, which herdr confirms while the agent works; `terminal.kill`
when the tab is not known), so the row offers Start again. It is found by its label, so it stays the
repository's project manager when the skill changes. Start and Stop are the Agents rows' play
and stop icon buttons (`play.svg`, `stop.svg` beside the mod), their label the tooltip and
accessibility label. They and a repository row's **+**
[show on hover](#buttons-on-hover); the starting spinner always shows. The row carries no `PM` tag. A project manager is not listed in
Agents, and a group with only a project manager still shows.

**The Scout row** is directly under it, for the repository's [scout](#a-scout-skill), labelled
`backlog.agent=scout`, with a compass glyph (`scout.svg`). It has the same Start, Stop and *skill not found*
(`group-heads.js` holds the rules of both rows, `head-rows.js` draws them), but for this:

| | The scout |
| --- | --- |
| Shows | Only while the repository's **Scout** switch is on ([Repositories](#repositories)), or while a scout runs there. Turned off while it runs, the row and its Stop stay until the scout ends |
| Starts | Only by the person's press on Start, in a tab named `Scout <name>`, under the project manager's account |
| Is held | Start passes `--backlog-scout`, which [holds it to reading](#a-scout-held-to-reading). When the installed launcher does not take that flag, or the `herdr-ide` in its account's Claude folder has no hook that reads it, nothing starts and the menu says why. Without an account it also passes `--default-account`, so it runs under the folder that was checked |

`tests/scout-row.test.mjs` holds these rules.

| Row | Is | Shows |
| --- | --- | --- |
| Repository | every session whose folder is in a clone or one of its worktrees, named by the clone's folder (two clones with one folder name share a group) | its name; folded, a needs-you badge; a **+** that opens [New session](#new-session) on its clone |
| Session | a live terminal that reports an agent status or carries `claude.session`, not a long-running agent: one labelled `backlog.agent`, or whose launch argv runs `/loop` of an Agents skill, the starting ones and those [set](#skills) (a label cleared or not yet written), and not a [review session](#the-review-session) (`backlog.review`) | its delivery state's dot, the reason as its tooltip, its tab's name, the provider (Claude as its icon, the name its tooltip; any other by name), the needs-you badge |
| Plan | the terminal execute-plan starts its entry sessions under (their `parent`, labelled `backlog.entry`), or one whose tab execute-plan titled `<tag>:execute-plan` or whose launch argv runs `execute-plan +<tag>` | its plan state's dot, `done / total`, and a bar marked as the plan-based task list marks it: done green, in a session yellow, ready teal |
| Sub-session | one of the plan's entry sessions, live or finished | its delivery state's dot, its entry's status read from [the plan file](#the-plan-file) by its `backlog.entry` label; a finished one dimmed |

A session, plan or sub-session row whose branch has a pull request shows its icon, the number and state its
tooltip: open green, a draft grey, merged purple with the merge glyph, closed red (`projects.js` `pullRequestLook`).
The project manager, the scout, sessions and plans start level with their repository's name row, so more of a name fits;
only a plan's sub-sessions are indented.

A row's state, first match wins (`projects.js` `deliveryStateOf`; the reason is the dot's tooltip):

| State | Dot | When | Reason |
| --- | --- | --- | --- |
| Ended | dim | the terminal finished | — |
| Needs you | orange, with the ringed badge | herdr reports it blocked, `backlog.needsYou` lists its session, its run waits at Personal Validation (not when parked on an open draft into a `plan/` branch, which branch landing merges itself, unless Backlog asks the person at its gate — `run-state.js` `landsItself`; that row reads Parked), or its run is blocked or an open run has a blocked stage | the gate's stage name, *Question waiting* or *Blocked* |
| Running | the working colour | its turn is under way | — |
| Landed | green | its turn ended, and its entry is Done, its pull request merged, or its run is done with no pull request still open | *PR #n merged*, *Entry done* or *Run done* |
| Parked | yellow (the brand colour) | its turn ended on an open or draft pull request (a finished run's too), an entry in progress, or a run still open or parked | *PR #n draft*, *PR #n open*, the run's current stage or *Entry in progress* |
| Idle | the idle colour | its turn ended, with none of those | — |

A session's run is its own: for one labelled `claude.session`, the newest run of its worktree whose
`sessionIds` name it; for an unlabelled one, only its worktree's open run, so an old finished run of
a shared clone never marks a fresh session landed. A plan row needs you when its own row or any
sub-session does; is landed when its plan file is read and every entry not archived is done, by the file or by a merged pull request — the
sign-off entry is Done only once the closing pull request merged, so a finished run alone never
lands a plan; is ended when every one of its sessions ended; else running while any of them
runs, else parked. The group's needs-you count includes the rows waiting at a gate.

A row reads herdr's live data. Its repository is the one `git rev-parse --git-common-dir` names
for its folder, read once per folder; until git answers, a worktree folder under
`…/worktrees/<host>/<repo>/` or `<clone>/.claude/worktrees/` names it. A plan's bar counts its
entries from [its plan file](#the-plan-file), read every 30 seconds while the window is
visible (archived entries left out) once the plan's tag is known, an entry whose sub-session's pull
request merged as done and one whose run is open as in a session; without a file it can read,
it counts the sub-sessions, a finished terminal as done. The count's tooltip says when the file was
written, or that there is none. A row's delivery facts are one batched
poll a tick (every 5 seconds while the window is visible): [the run files](#the-run-files) of at
most four of the listed rows' worktrees (`git rev-parse --show-toplevel`), the longest unread first,
each again after 30 seconds; and `gh pr view --json
number,state,isDraft,baseRefName` in the worktree of a live row, or of a plan's finished session until its
pull request merged, at most every two minutes per worktree — `gh` missing or failing means no pull request known. Nothing here asks the Backlog app. Until
a worktree's runs are first read, a row reads as herdr says alone: blocked or asked needs you, working, idle, a turn ended unseen green
(done), a finished terminal ended; a plan row takes its most urgent session's state. A click opens
the session's tab (`agent.focus`, else `tab.select`) and selects it in the menu
(`backlog.selectedSession`); the chevron folds a group or a plan, kept across window restarts.
A New session start not claimed yet (`backlog.pendingStarts`) lists in its folder's group as its
tab's name and Starting…, until its terminal lists as a row of its own; while the menu's pick waits
on that start, that row is the selected one, so no other session reads as picked.

Props: `{ "launcher" }`.

### New session

New session is a view of the Session area, Claude Desktop's New session screen, not a dialog: the
`views` stack's third child, `new`, drawn by `backlog-sessions` (`props.view: "new"`). The Menu
header's **+** expands the Session area and selects it (`layout.select { stack: "views", child:
"new" }`). The palette's **New session** (group Backlog) does the same through `backlog-area`'s own
command, `backlog-area.new-session`, which the first header or rail shown runs. The **+** on a
project's header in Projects runs that command too, with the project's clone folder chosen
(`backlog.newSessionFolder`, cleared once taken); with no clone known, the choice stays as it was. While it shows,
the Session header reads *New session* and draws no third tab beside Chat and Terminal; Esc, Chat or
Terminal in that header, or picking a session in Shaping, Agents or Projects leaves it for the chat.
It asks git about new folders only while it shows. It starts a person's own Claude session, outside Backlog's
queue, never a review session: those start from a pull request's page and are held read-only
([the review session](#the-review-session)).

Under the box and its chips, the project select lists the repositories shown in [the IDE's
list](#repositories) (by short name with owner/name beside, those with no clone folder left out), then the
recent folders that are not a repository's clone, then **Browse…** (herdr's `pickFolder`); the chosen
one is checked, and the last folder used is chosen while it is offered, else the first repository.
When the list is missing, cannot be read or offers no repository with a clone, the clone of every repository a
live session works in (git's common dir), the live sessions' folders and the recent starts stand in, under a
**Choose the repositories listed here…** row that opens the Repositories tab (*Set a clone folder…*
when the list holds only repositories without one). In the middle, under a greeting that follows the
hour, sits one box, at most 720 px wide with the list — *Describe a task or ask a question*, two
lines high until the text needs more, Enter starts, Shift+Enter a new line, **+** at its bottom left
and the chat's talk button at its bottom right. It stays in the middle while the / menu, which takes
the greeting's place, attachments or notes show over it. Once the session starts, the chat takes
over with its composer at the bottom. Under the box are the chips, each with a small dropdown of its own:

| Chip | Offers | Becomes |
| --- | --- | --- |
| Folder | the same folders, and Browse… | `tab.new.folder`; nothing starts without one |
| Worktree | for a folder inside a clone; on until the person unticks it, kept across starts and folders | `git -C <clone> worktree add -b <branch> <root>/<repo>/<slug>` first, the branch `claude/` and the message's first words (else `claude/session-<hex>`), `<root>` being `BACKLOG_HERDR_WORKTREES` or else `D:/worktrees/herdr`; a git failure shows above the box and starts nothing |
| Model · effort | Default, Opus, Fable, Sonnet, Haiku; Default, Low, Medium, High, Extra high, Max; the last picks, kept across windows | `--model <alias>`, `--effort`; Default adds neither |
| Permission mode | Auto (default), Accept edits, Manual, Plan, Don't ask — most permission to least, each with Claude Code's one-line description; the last pick, kept across windows | `--permission-mode`; never `bypassPermissions`, which the launcher refuses |
| Account | only once the Agents tab lists an account: Default and each account with its login email (`oauthAccount` in the account's `.claude.json`, `~/.claude.json` for Default; the name alone when none can be read), the chosen repository's account selected until another is picked; a new folder choice goes back to it | `--config-dir <folder>` ([Accounts](#accounts)); Default picked while accounts exist adds `--default-account`, else none |

Each model shows its version, `Opus 5.6`: the newest of its family in the built-in names (`models.js`)
and in Claude's own list, once the chat has read that. The start still passes the alias.

Files dropped anywhere on the view, files copied in Explorer and a clipboard image pasted into the
box attach to the first message as in the chat: chips over the box, each a line after the text. A
pasted image is saved under the new conversation's id, `%TEMP%\backlog-herdr\<id>\paste-<n>.png`, as
the tab does not exist yet; a paste with nothing to attach says so and starts nothing. Attachments
alone may start a session. They clear once it started, and stay when the start fails. Every minute
the view deletes each folder under `%TEMP%\backlog-herdr` that no tab, labelled conversation or pending
start names, on its second stale pass and only once herdr has read this computer's tabs, so a closed
tab's images go with it.

The box's text is the first message (`tab.new.task`), and its first words name the tab — a Shaping
prefix it starts with (`PLAN: …`) kept, so the session lists in Shaping. Start runs `tab.new` in the
focused space, focused, running `bin/start-claude.ps1 --session-id <new id>` with those flags, so a
reboot resumes it on the same conversation, hands the start on as `backlog.pendingStarts`, sets
the menu's pick (`backlog.selectedSession`) to wait on that start — no terminal yet, which every
reader takes for no pick, and Projects selects the start's row — and turns the Session area to
Chat, where the new session is; the Session header, like the chat, follows the focused tab once focus leaves the picked one's. `backlog-projects` labels the new tab's
terminal — the one whose launch argv names that id — `claude.session=<id>`, never `backlog.agent`,
and selects it in the menu unless the person picked another session meanwhile, so it appears in
Projects (or Shaping) and the Session area follows it;
one not found within 30 seconds is dropped with an error line under Projects. A value Claude would
not take is refused before anything starts. The model is `sessions.js`, held by
`sessions.test.mjs`, and the attachments' is `attachments.js`, held by `attachments.test.mjs`.

The box has the chat's / menu and **+** menu ([The chat](#the-chat)), from copies of its
`composer.js`, `skills.js` and `commands.js`. A new session has no transcript to list its skills,
so the / menu offers Claude's commands and the skills Claude Code would offer in the chosen folder,
found on disk:

- each enabled plugin's skills as `plugin:skill`, from `~/.claude/plugins/installed_plugins.json`
  (a project-scope install only for its own folder) and the `enabledPlugins` of
  `~/.claude/settings.json`, then the folder's `.claude/settings.json` and
  `.claude/settings.local.json`, a plugin counting when the last of those to name it says `true`;
  each read from
  `<installPath>/skills/*/SKILL.md`, or the folders its `.claude-plugin/plugin.json` names;
- `~/.claude/skills/*/SKILL.md` and the folder's `.claude/skills/*/SKILL.md` by bare name.

A skill whose frontmatter says `user-invocable: false` is left out; its description is the
frontmatter's. Claude's built-in and claude.ai skills are on no disk, so they are not offered.
The folder is read off the UI thread, again when the folder changes or **+** opens, and never
while `herdr-app check` loads the mod. The menu ranks and scrolls as the chat's does, with fewer rows in a short pane, but Enter
always fills the name in, since nothing runs until the session starts; Esc closes it, and a second
Esc leaves the view.

On the **+** menu, Add files or photos and Slash commands do what they do in the chat, and Plugins
drills into the same folder's plugins. Add folder takes herdr's folder picker and puts the folder
as a removable chip above the box; Start passes each as `--add-dir <folder>`, which
`start-claude.ps1` hands on to Claude. They go before the other settings: `--add-dir` takes a list,
and right before the first message it would take the message as one more folder.

### The session menu

A right-click on a Projects session, plan or sub-session row, or on a Shaping row, opens
`backlog-sessions` as a popup at the pointer. The Agents rows, a project manager's row, a scout's and any
terminal labelled `backlog.agent` open none.

| Item | Does |
| --- | --- |
| Rename | `tab.rename { id }`; herdr asks for the name |
| Move to Shaping › | Projects session rows only, not a plan or its sub-sessions (Shaping never lists those): `PLAN`, `ARTIFACT`, `DESIGN` or `RESEARCH`, renaming the tab `<PREFIX>: <name>` so Shaping lists it |
| Mark as unread / Mark as read | the row's terminal address in `backlog.unread`, herdr shared state and the marks' only copy; Projects and Shaping draw an accent dot, and opening the row clears it |
| Archive | `tab.close { id }`; herdr asks first, and the transcript stays on disk to resume |
