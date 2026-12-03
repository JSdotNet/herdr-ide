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

## Clean-up

`hc kill` and `hc rm` on t9, t11, t14 and t15 closed the `trial` tabs; the trial worktree
(`D:\worktrees\herdr\Backlog\trial`) and its branch `herdr/trial` were removed after each
pass, and the herdr window was closed again. The trial transcripts under
`~/.claude/projects/D--worktrees-herdr-Backlog-trial/` were left in place, beside one from an
earlier attempt on 2026-12-01.
