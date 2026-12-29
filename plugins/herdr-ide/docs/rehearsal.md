# herdr rehearsal: one Claude Code session

What herdr does on this Windows machine when Backlog drives a Claude Code session through it,
measured on 2026-12-03 against herdr-app 0.1.18, hc (herdr-core) 0.1.23 and Claude Code 2.1.333
(first pass, stopped at the CLI's expired login) and 2.1.335 (second pass, after `claude /login`),
and compared with the `commands.md` of [herdr-app](https://github.com/herdrdev/herdr-app/blob/master/docs/commands.md)
and [herdr-core](https://github.com/herdrdev/herdr-core/blob/HEAD/docs/commands.md) on `master`.
The exact command and API surface of those versions sits beside this file in
[`herdr-reference/`](herdr-reference/): `herdr-app-0.1.18-commands.json` is `herdr-app commands`,
`hc-0.1.23-schema.json` is `hc schema` (OpenRPC), pretty-printed.

| Step | Result |
| --- | --- |
| `install-herdr.ps1` twice | Both runs exit 0 and change nothing, after the `sh` prerequisite was worked around (below); steps 4 and 6 skipped, the lock file being empty |
| `tab.new` with `argv` and `task` | Starts Claude, but through a shell, with the task as a command-line argument |
| States in `hc ls --json` | `idle`, `working`, `blocked` (kinds `question`, `permission`, `auth`) and `done` all reported |
| Answer with `hc send`, read with `hc read --lines 40` | Works, but only with `--force`: a plain `hc send` to a blocked terminal is refused |
| End an open `AskUserQuestion` with `hc interrupt`, then `hc send` (2026-12-07) | Works: Esc ends the dialog as declined and the message lands once as the next turn — how the orchestrator delivers a dialog's answer from Backlog (below) |
| Child with `hc run --bg claude` from inside the tab, note to the parent | Child started as the tab's child after a permission prompt; **no note when its turn ended**, a note when it exited |
| Window closed | The agent keeps running; the tab comes back when the window reopens |

The first pass stopped at Claude's own login (`Login expired · Please run /login`); the person
logged in and a second pass in a fresh trial worktree ran every step.

## Install script

- **`sh` prerequisite not met.** The first run stopped at its own check: `sh is not on PATH`.
  Git for Windows is installed, but neither `C:\Program Files\Git\usr\bin` nor `...\Git\bin` is
  on the machine or user PATH. The runs below define a session-only alias
  (`Set-Alias sh 'C:\Program Files\Git\usr\bin\sh.exe'`) before calling the script; the user
  PATH was left alone. `hc run` of a template needs the real PATH entry.
- **Second run changes nothing.** A snapshot of the herdr-app and herdr-core binaries (SHA-256
  and write time), every file under `mods/`, `layouts/`, `themes/` and the settings files in
  `~/.config/herdr-app`, the `D:\worktrees\herdr` folder and the user PATH was identical before
  the first run, after it, and after the second; the two runs printed the same lines. herdr
  0.1.18 was already installed, so the first run changed nothing either; the app installer
  re-ran (`Installing Herdr 0.1.18`) without rewriting a file.
- **`-BacklogRoot` must point at a checkout that has the lock file.** The default,
  `D:\Repos\Backlog`, is on `main`, which does not have `mods.lock.json` until plan `herdr-ide`
  merges; the script would write an empty one there. Both runs passed this worktree.
- **The script's exit-code checks on `herdr-app` do not work from PowerShell.** `herdr-app.exe`
  is a Windows GUI-subsystem program (PE subsystem 2; `hc.exe` is a console program). Called
  from PowerShell it is not waited for, its output is not captured (`$o = herdr-app status`
  is empty) and `$LASTEXITCODE` is not set. Steps 4 (`herdr-app check` per mod) and 6
  (`herdr-app status`, `layout.switch`) read `$LASTEXITCODE` and will misjudge as soon as a
  mod or the `backlog` layout is pinned; both steps were skipped in these runs, the lock file
  being empty. From Git Bash, or through `Start-Process -Wait -RedirectStandardOutput`, the
  output and the exit code arrive; when the reading end closes early it panics with
  `failed printing to stdout: The pipe is being closed`.

## Differences from the docs

| Where | The docs say | 0.1.18 / 0.1.23 does |
| --- | --- | --- |
| `herdr-app commands` | Prints the actions `commands.md` lists | Prints JSON — `name`, `args` (`name`, `required`), `about` — for 78 actions; `app.restart` and `terminal.send_key` are on `master`'s list but not in 0.1.18 |
| `tab.new` `argv` | Runs the agent the argv names | Wraps it in the default shell: `pwsh.exe -NoExit -Command "& 'claude' '--permission-mode' 'acceptEdits' '<task>'"`. Claude is never started directly by `tab.new`, whatever argv says |
| `tab.new` `task` | The agent's first message | Appended to argv as one more argument, so Claude reads it as its command-line prompt; nothing is typed in. Delivery therefore does not depend on issue 1288's typing path |
| `tab.new` terminal | — | Started with `keep: true` and labels `herdr.space`, `herdr.tab`, `herdr.seen`, `where`; `hc run` gives `keep: false` and only `where` |
| `hc ls --json` | No field list | Per terminal: `address`, `agent`, `cwd`, `state` (`live`/`finished`), `turn`, `where`, plus `parent` for a child and `status` (one word) once the program reported. `agent` is the shell (`pwsh.exe`) until Claude's first OSC 7501 report, then `claude-code`. Labels are not in the row (`hc get` has them; `hc ls --label` filters by them) |
| `hc get` `status` | "The program's own word" | An object, e.g. `{"app":"claude-code","state":"blocked","kind":"auth","msg":"Login expired · Please run /login"}`; `hc ls` flattens it to `blocked` |
| `hc send` to a blocked terminal | "waits for a person's unfinished draft" | Refuses at once, exit 9: `{"error":{"kind":"blocked","message":"t14 is blocked (question)","hint":"typing would answer its dialog; read its screen first (hc read t14), or --force"}}`. Answering a question block therefore always takes `--force`; `hc send t14 "Blue" --force` picked the matching option of Claude's `AskUserQuestion` and answered `{"started":true,"status":"blocked","turn":1}` |
| Child notes | The plan doc: a note when a child's turn ends, it blocks or it fails | A note only when a child cannot report — blocked, error, exited (`hc --skill`: "hc itself notifies you when a child cannot report"). A child whose turn ends `done` sends nothing; it is expected to report with `hc send $parent` itself |
| `hc read --lines 40` while blocked | History above the screen | The screen only, ending `[hc] only its screen: it is blocked; history is not scrolled in this state` |
| `hc kill` | Ends its program | Also prints the finished terminal as JSON (`reason: killed`, `exit_code: 1`) |
| `herdr-app do` from Git Bash | `'{"folder":"D:\\..."}'` | `args are not JSON: invalid escape`: Git Bash rewrites the backslashes; forward slashes (`D:/worktrees/...`) work |

## States for Claude Code

Claude Code sends OSC 7501 (`reported: true`, `app: claude-code`), so herdr-app issue 537 does
not apply to these versions. Every state herdr knows was reported. The second pass, polled once
a second (`t14`, started by `tab.new` with the task):

| Time | `hc ls` | `hc get` `status` | What Claude was doing |
| --- | --- | --- | --- |
| 22:40:53 | no status, `agent: pwsh.exe` | `null`, `reported: false` | Its first-run dialogs (below) |
| 22:41:42 | `idle`, turn 0 | `{"state":"idle"}` | Dialogs dismissed, the task not yet started |
| 22:41:45 | `working`, turn 0 | `{"state":"working","msg":"Showing working tree status"}` | Running `git status` |
| 22:41:49 | `blocked`, turn 1 | `{"state":"blocked","kind":"question","msg":"answer: Which colour do you prefer, red or blue? (Red · Blue)"}` | Its `AskUserQuestion` |
| 22:42:33 | `working`, turn 1 | `{"state":"working"}` | After `hc send --force "Blue"` |
| 22:42:34 | `done`, turn 2 | `{"state":"done"}` | Turn ended |
| 22:43:09 | `blocked`, turn 3 | `{"state":"blocked","kind":"permission","msg":"approve Bash: hc run --bg claude \"Say hello in one line, then stop.\""}` | A Bash permission prompt |

The first pass added `blocked` with kind `auth` (`Login expired · Please run /login`). `turn`
goes up each time the status leaves `working`, and a `done` turn leaves the status at `done`
until the next message; Claude never went back to `idle` between turns.

**First-run dialogs are invisible.** Before Claude first reports, it raised two dialogs in a
fresh worktree, each with `status: null` and `reported: false` in herdr: "4 new MCP servers
found in this project" (dismissed with `hc keys <t> esc`, which rejects them all) and, on the
second pass, "Claude in Chrome extension detected" (Esc keeps browser tools off). A dispatcher
has to read the screen of a terminal that has no status, or a fresh session sits there for
good. The child (`hc run claude`, below) also showed "Teach auto mode about your environment?"
after its turn, while reporting `done`.

**A permission prompt needs the person.** `blocked` with kind `permission` names the command in
`msg`; the person answered it in the herdr window.

**A dialog answered in Backlog ends with Esc.** Measured 2026-12-07 with hc 0.1.23 and Claude
Code 2.1.336, a `hc run --bg claude` terminal asking one `AskUserQuestion` (Red · Blue):

| Step | Answer |
| --- | --- |
| `hc get --json t1b` | `status` `{"app":"claude-code","kind":"question","msg":"answer: Which colour do you prefer? (Red · Blue)","state":"blocked"}`; `hc ls` flattens it to `blocked` |
| `hc send --json t1b <answer>` | Refused, exit 9, `t1b is blocked (question)` |
| `hc interrupt --json t1b` | `{"key":"esc","outcome":"stopped"}`, exit 0; the status goes to `working`, and the transcript shows `Declined to answer Claude's questions` |
| `hc send --json t1b <answer>` | `{"started":true,"status":"idle","turn":2}`: the message is the next turn, typed nowhere near the dialog; Claude answered `Blue.` |

`herdr-host.mjs` `deliver` does exactly this for a dialog's answer (local ADR 0094 §9), and only
when `hc get` names the block a `question`: Esc on a `permission` or `auth` block would refuse
what the person is asked. A prose question's answer never interrupts.

## Terminal to transcript

Nothing in `hc ls` or `hc get` names the Claude session or its transcript, and the transcript
(`~/.claude/projects/D--worktrees-herdr-Backlog-trial/<session>.jsonl`) names no herdr
terminal: t14's transcript holds neither `HC_TERMINAL_ID` nor `t14`. What ties them is the
environment every hc terminal gets, read from a probe terminal (`t10`) started for it:

| Variable | Example |
| --- | --- |
| `HC_TERMINAL_ID` | `t10` |
| `HC_SCOPE` | `0-<hash>` |
| `HC_TERMINAL_SOCKET` | `\\.\pipe\herdr-core-<user>-default.sock` |
| `TERM_PROGRAM`, `TERM_PROGRAM_VERSION` | `ghostty`, `1.3.2-dev` |

A Claude Code `SessionStart` hook can read `HC_TERMINAL_ID` and its own `session_id` and run
`hc label $HC_TERMINAL_ID claude.session=<session_id>`; `hc ls --label claude.session=<id>` then
finds the terminal, and `hc get` shows the label. Not tried here.

## Sub-sessions

Asked through `hc send`, the parent (t14) ran `hc run --bg claude "Say hello in one line, then
stop."` with its Bash tool. Under `acceptEdits` that was a permission prompt (above); once the
person approved it, the child started as `t15` with `parent: t14`, `die_with_parent: true`,
`notify: true` and `argv: ["claude","Say hello in one line, then stop."]` — directly, no shell —
and `herdr-app ls` listed it under t14's `sub_agents`. It came up in the person's default
permission mode (auto), not the parent's `acceptEdits`: a child needs the flag itself.

The child answered `Hello, ready when you are.` and reported `done`. **No note reached the
parent**: several minutes later t14's screen and transcript held nothing from herdr, well past the
60-second hold after the person's last key (`draft_wait`). `hc wait t14 --children any`, run
from outside, did return `{"terminal":"t15","status":"done","reason":"status","ended":true}`.
Once the child was ended (`hc kill t15`), herdr typed into the parent at once:

```text
<hc>t15 exited (exit 1). Read: hc read t15</hc>
```

Claude took it as a new turn and passed it on. The tag carries no `from` attribute, unlike the
`<hc from="t7 review">` reports in `hc --skill`, which are what a child sends with `hc send`. So
a sub-session that should hand its result back has to be told to `hc send $parent` it, or the
parent has to `hc wait --children any`; a turn ending on its own says nothing.

The first pass, with the CLI logged out, started a child from this session's shell instead
(`hc run --bg --parent t9 ...`, `t11`); it showed the same parent link.

## Window closed

`herdr-app do window.close` answered `{"ok":true}` and the `herdr-app.exe` process ended;
`hc get t9` still answered `live` with the same `claude.exe` pid (61080), which kept running.
Starting `herdr-app` again brought back the `trial` tab with t9 in it, still `blocked`. A
reboot was not tried.

## Claude after a core stop

Measured on 2026-12-03 with hc 0.1.23 and Claude Code 2.1.336 (logged in by then), on an isolated
core (`HC_SESSION=resume-trial`) so the person's own core and its terminals kept running; its
uptime was unbroken afterwards. A `hc server stop` and `hc server start` stand in for the reboot:
the stop ends every program and parks the kept terminals, as a shutdown does.

`hc run --keep --bg pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File start-claude.ps1
--permission-mode acceptEdits "Remember the word PELICAN-4417. Reply with just OK."` started `t1`.

| Step | Result |
| --- | --- |
| Report before Claude starts | Accepted. The terminal's saved record named the launcher's PowerShell (pid 5520) as owner and the argv `pwsh.EXE -NoLogo -NoProfile -ExecutionPolicy Bypass -File …\start-claude.ps1 --continue --permission-mode acceptEdits`, the prompt dropped. herdr does not ignore a command announced before the program starts: the owner is the launcher, alive while Claude runs |
| First stop and start | Both processes ended; on start `t1` ran `hc __resume <launch file> --first`, which ran the launcher, which ran `claude --continue --permission-mode acceptEdits` in the trial folder. Asked for the word, it answered `PELICAN-4417`. The resumed launcher announced again, under its new pid |
| Second and third stop and start | `t1` came back each time, now as `pwsh -NoExit` running `hc __resume` (herdr-core's documented Windows behaviour from the second resume on). A number given after the second start was still known after the third: `PELICAN-4417, 9182` |
| `/exit` in Claude | The launcher withdrew its command (`clear=1`); the next stop and start brought `t1` back as a shell |

**A core started from inside a Claude Code session leaks its environment into resumed
programs.** The first start was run from this session's shell, which carries
`CLAUDE_CODE_CHILD_SESSION`; the resumed Claude said *Transcript saving is off — inherited
CLAUDE_CODE_CHILD_SESSION marker*, reported no status to `hc ls`, and the turn it took was gone
after the next resume. Starting the core with the `CLAUDE*` variables removed cured both. After a
reboot the core starts from the login environment and does not meet this; a person restarting the
core by hand from a Claude Code terminal does.

**The launcher now names the conversation.** The runs above resumed with `--continue`, the most
recent conversation in the folder, which picks up another session's conversation when two share a
folder. The launcher now starts Claude with `--session-id <new GUID>` and announces
`--resume <that id>`; run again the same way (`OSPREY-2208`, two stops and starts, a number given
between them), it came back answering `OSPREY-2208, 5531`, and every turn landed in the one
transcript named after that id, beside the earlier run's.

The launcher therefore replaces a restart step in `install-herdr.ps1`: a kept terminal started
through it needs nothing restarted.

## Clean-up

`hc kill` and `hc rm` on t9, t11, t14 and t15 closed the `trial` tabs; the trial worktree
(`D:\worktrees\herdr\Backlog\trial`) and its branch `herdr/trial` were removed after each
pass, and the herdr window was closed again. The trial transcripts under
`~/.claude/projects/D--worktrees-herdr-Backlog-trial/` were left in place, beside one from an
earlier attempt on 2026-12-01.

## Gallery mods on Windows

Measured on 2026-12-03 with the gallery mods `mods.lock.json` pinned before this change, each
copied into `~/.config/herdr-app/mods/` the way `install-herdr.ps1` steps 2 and 3 copy them,
checked with `herdr-app check`, and opened in the Backlog layout (`layout.switch backlog`).

| Mod | Pinned at | `herdr-app check` | On Windows | Outcome |
| --- | --- | --- | --- | --- |
| Herdr Zoo `claude-chat` | `b5f79d4` | passed | Opens in the Session area's Chat view and shows *Starting Claude…* for a `claude` tab; nothing further could be exercised (below) | Kept as pinned; copied as `backlog-chat` later to add Backlog's header and question card, not for Windows |
| Power Tools `git-diff` | `a611f0b` | passed | Works once `sh` is on PATH: shows a working tree's diff, file list and hunks | Kept as pinned; since replaced by `backlog-changes` |
| Power Tools `agent-usage` | `a611f0b` | passed | Misbehaves: every project lands in "Other folders", every worktree is a project of its own | Copied and fixed as `backlog-usage` |

### Agent Usage: every project in "Other folders"

The dialog (`mod.open agent-usage`) collected 14 GB of transcripts in 62 s the first time and
25 s after, and drew the week's tokens and costs correctly, but:

- **Projects showed one row, "Other folders", at 100 %.** `reduce.js` calls a folder the home
  folder when it has two parts or fewer (`/Users/you`), split on `/`. A Windows path has
  backslashes, so `D:\Repos\Backlog` is one part, and every project joined "Other folders".
- **Worktrees were not folded into their project.** `collect.mjs` folds
  `<repo>/.claude/worktrees/<name>` and herdr's worktree folder with patterns on `/`. Of 1,178
  projects in the collector's answer, 1,116 were Claude Code worktrees under `\.claude\worktrees\`.
- **The machine was called "This Mac".**
- **Windows' Temp folders were projects**, where `/tmp` and `/var/folders` join "Other folders".

`backlog-usage` (in [`../mods/backlog-usage/`](../mods/backlog-usage/), its `CHANGES.md` the
list) writes project folders with forward slashes, knows the Windows home and Temp folders, and
says "This computer". With it the same transcripts give 65 projects, none a worktree, Backlog
first at 43 % of the week. The top bar still reads *No reading yet*: Claude's limit comes only
from `~/.claude/statusline/.usage-cache.json`, a file the upstream author's own statusline
writes and this machine does not have. That is no Windows fault and is left as it is.

### Git Diff: needs `sh`, and needs the Git panel to ask

- Every read goes through `sh -c` (with `awk`, `printf` and `pwd -P`), as does the probe that
  finds the checkout. With Git for Windows' `usr\bin` on PATH, which `install-herdr.ps1`
  requires and this machine still lacks, the diff, the file list and the hunks showed for this
  worktree, with *Stage hunk* offered (not clicked: no action was driven, the pane takes no
  command from outside); without it the pane stays empty. herdr-app takes PATH when it
  starts, so it must be started after PATH is fixed.
- **In the Backlog layout the pane never shows a diff, on any platform.** It shows what the
  Power Tools Git panel asks for in shared state `git-diff.open`, for the tab the pane was given
  as props `{ tab }`. The layout places it as a block with no props, and no Git panel, so it
  keeps saying *Click a file in the Git panel*. Driven the Git panel's way, split beside the
  terminal with `{ tab }`, it worked. This is the layout's gap, not Windows': plan entry 16
  (the Changes mod) replaces this pane. It has: `backlog-changes` follows the selected session
  instead of the Git panel, and the layout no longer pins `git-diff`.

### Chat: not exercised past its start

The `claude` CLI on this machine is not logged in (`claude auth status`: `loggedIn: false`), the
blocker plan entry 2's session rehearsal met too. A `claude` tab stopped at the project's MCP server
prompt, and the Chat view showed *Starting Claude…* and its *Show terminal* button. The mod's
own code has Windows branches for everything it shells out for — the process list through
`Get-CimInstance Win32_Process`, a fork through PowerShell, an image paste through .NET — so it
is kept as pinned. Whether its transcript view, question card and fork work here is still to be
seen once the CLI is logged in.


## Menu modes in a trial window

Measured on 2026-12-17 and 2026-12-18 against herdr-app 0.1.21 and hc 0.1.23 (plan entry 13 of
`herdr-menu-modes`), with the Backlog layout installed into a trial app home by
`install-mods.mjs --home`, a gh stand-in first on PATH and a stand-in Backlog listener. Nothing
reached GitHub: every write went to the gh stand-in.

**A trial window reads the person's real Backlog settings and listener.** `HERDR_APP_HOME` moves
herdr's own home, not Backlog's: QuickJS has no `process.env`, so each mod's `sources.js` ignores
`LOCALAPPDATA` and reads `home()/AppData/Local`. A trial reaches a stand-in listener only by
editing `localAppData()` in the copies installed into the trial home, which this run did; the
repository's files have no such switch.

The run showed how a trial window is set up and driven, and that switching the Menu's mode redraws
the menu alone. It did not prove a walkthrough or a review: no Claude session of either ran, and
nothing here claims that path. Plan entry 14, the person's own first review, covers the way from a
pull request's page to a session and back.

### What is recorded per scenario

Plan entry 13 lists seven scenarios; the plan holds their titles, this repository does not. The
table gives each the result that is on record, and no more.

| Scenario | Recorded result |
| --- | --- |
| Menu-only mode switching (its number in the plan is not recorded here) | Pass: the *Switching modes* row below |
| 1 | No pass recorded |
| 4 | No pass recorded |
| 5 | Never ran a real session: see *No walkthrough or review session ran* below |
| 6 | No pass recorded |
| 7 | No pass recorded |
| The remaining number | Not recorded here |

A scenario without a recorded pass is not a failure on record either: the run kept no result for
it.

### What the run showed about a trial window

| Step | Result |
| --- | --- |
| A trial window: `HERDR_APP_HOME` and `HC_SESSION` set before `herdr-app` | Works; the trial core keeps its state in `%LOCALAPPDATA%\herdr-core\<HC_SESSION>`, the person's window stays untouched |
| First launch against a fresh `HC_SESSION` | **Hangs** (*the window did not answer*); ending that herdr-app and launching again comes up at once |
| `USERPROFILE`/`HOME` pointed at a fake home | The window never answers; a trial home has to come from `HERDR_APP_HOME` alone |
| `exec` from a mod | Inherits the PATH herdr-app started with: a gh stand-in put first on PATH answers every mod |
| Driving the window: `herdr-app status`, `do <command> '<json>'`, `shot <file.png>` | All work; `layout.select {stack, child}` switches the menu mode, `layout.resize {id, px}` sets the menu's width |
| `overlay.close` on the welcome dialog | Does not close it; `mod.open frame-welcome` toggles it, and it shows despite a copied `seen.json` |
| Switching modes | Only the menu redraws: a pixel diff of the three modes differs inside the menu's rectangle alone |

The run found five faults in the layout, fixed in the same change:

- The Changes pane refused a pull request's diff (*Choose a local or remote branch.*): the page
  fetches into `refs/backlog/reviews/<n>` and `refs/backlog/review-bases/<n>`, which
  `review.js` did not take as a branch.
- The Overview showed the description's first heading (`## What changed`) as its gist.
- A click on a diff line to add a remark of the person's own failed to render: herdr refuses a
  CSS colour name (`"transparent"`); clear is `#00000000`.
- The bar under the remarks did not say that a remark Claude drafted is posted with `AI: ` in
  front.
- The Notifications group counts used the needs-you card's surface colour and could not be read.

### What the run did not prove

- **No walkthrough or review session ran.** The Claude tab of a pull request's page stopped at
  Claude Code's *trust this folder* prompt, which only the person may accept. The remarks the run
  showed were written through `walkthrough.mjs review`, not by a session.
- **The installed plugin had no `pr-review` skill.** Claude Code had backlog-herdr 0.34.0 installed.
- **The Reviews mode with every project unreadable was not seen.**
- **The bell mode's header was missed.** The mode drew a *NOTIFICATIONS* header row the design does
  not have, and the run did not report it. The row has been removed since.
- **No trial ran on trial Backlog settings as installed.** The mods read the person's own (see the
  set-up above); the stand-in listener answered only the copies the trial had edited.
- **The trial core was not kept apart.** `hc server stop` with `HC_SESSION` set stopped a core that
  was not the trial's. Stop a trial core by its pid instead.
- **The evidence was not kept.** The run's stand-ins, recordings and screenshots were never
  committed, so the results above rest on this record alone.

## Gates: a delivery run and the project manager

On 2026-12-29, with delivery 1.53.0, a copy of `samples/herdr-board` was run through `flow-code` three times.
One agent was the flow-runner in an unattended session, a second did the project manager's round, and a third,
in a fresh context, was the judge. Personal Validation was handed over. `gh` was a stand-in with green checks.

| Run | Reached the gate | What the project manager did |
| --- | --- | --- |
| 1 | Yes | Left it to the person, wrongly: Scope wrote *No criterion is unchaptered, and there are no specs to write*, which was read as naming one |
| 2, after the fix | Yes | Every scripted check passed. The judge did not approve: two advisory review findings were open, with no recorded acceptance |
| 3, told to fix advisory findings too | Yes | Every scripted check passed. The judge did not approve: the error message moved 24 px when the cards fail to load, and nobody had accepted it |

**What it changed.** The runner now lists the unchaptered criteria in `unchaptered`. On the Factory tab a
`flow-spec` lane keeps *You* on Personal Validation while the override is on.

**What it showed**

- The flow-runner passes Spec Check's whole output on, with the path of the marked `trace.json`, and `gates.mjs`
  finds the trace by it.
- Delivery leaves advisory findings open by design, and no step records that one is accepted. The judge's brief
  asks for a fix or a recorded acceptance, so most runs with an advisory will go to the person.
- An unattended run gets *left to the person* as a refusal. Its run record then says that the sequencer was lost,
  and the run parks.

**What it did not prove.** No real judge approved, so no real runner recorded a delegated approval. That path is
held only by `tests/rehearsal.test.mjs`, where the test itself answers as the judge. The six scenarios of plan
entry 8 all pass there.

The Factory tab in a trial window. The captures are older than the present text of *Clean up after a merge*,
which no longer says that it moves the entry to Done. They show the tab with the override off, on, and disabled because the repository binds no
sequencer:

![The override off: You answer Personal Validation in every lane](rehearsal/01-override-off.png)

![The override on: the project manager answers it in the code lanes, You in the Spec lane](rehearsal/02-override-on.png)

![The override disabled](rehearsal/03-override-disabled.png)
