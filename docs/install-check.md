# Install check of the herdr IDE

Whether `herdr-ide` installs and loads from its own marketplace, `jsdotnet-herdr`, for step 11 of the
plan `+herdr-repo`. Checked on 2026-12-28 on the development machine (Windows 11, Node 24.22.3, Claude
Code 2.1.358), at `main` commit `ae0ecea`, plugin version 0.90.1.

The first run was unattended, so it left out the parts that open herdr, start a session in it or copy
mods into it. The person did those later the same day and reported that all of them passed; no output or
screenshot of them was kept. Check 1c, the contract workflow, failed at first and passed later that day.

| Check | Result |
| --- | --- |
| 1a. Plugin tests | pass, after JSdotNet/herdr-ide#55 fixed the one test that failed |
| 1b. Sample tests | pass |
| 1c. Contract workflow | pass, after JSdotNet/Backlog#3032 refreshed the one copy that was behind |
| 2a. Installed plugins | pass |
| 2b. Session started through the launcher | pass, reported by the person |
| 2c. Load from a scratch config folder | pass |
| 3. `install-mods.mjs` | pass, reported by the person; the stamp names the installed version |
| 4. herdr on the `backlog` layout | pass, reported by the person; no screenshot |
| 5a. The IDE's own repository list | pass, once the person had added herdr-ide with its folder |
| 5b. Backlog's `list_repositories` | pass, once the person had set the clone folder |
| 6. Orchestrator and project manager | pass, reported by the person |

## What ran

### 1. Tests and the contract workflow

| Command | Tests | Pass | Fail | Skipped |
| --- | --- | --- | --- | --- |
| `node --test '**/*.test.mjs'` in `plugins/herdr-ide` | 2288 | 2274 | 1 | 13 |
| `node --test 'samples/**/*.test.mjs'` in the repository root | 11 | 11 | 0 | 0 |

**The failing test** is *record, status and forget keep and drop the session's record beside the
walkthrough*, `mods/backlog-reviews/review-session.test.mjs:576`. It expects no installed skills and got
`pr-review` and `pr-walkthrough`. The test reads the person's own `~/.claude`: it records a
`transcriptId` without a `configDir`, and `statusConfigDir` in `review-session.mjs` then ignores the
`--config-dir` the test passes. `herdr-ide@jsdotnet-herdr` is installed in this machine's `~/.claude`, so
the two skills are found. Run alone with `USERPROFILE` and `HOME` set to an empty folder, the test passes;
with the machine's own home it fails again. The fault is in the test, not in the install.
JSdotNet/herdr-ide#55 fixed it. With `main` merged in, all tests of the repository pass on this machine
with its own home: 2768 tests, 2731 pass, 0 fail, 37 skipped.

**The contract workflow**, started by hand on `main`, passes:
[run 52227870607](https://github.com/JSdotNet/herdr-ide/actions/runs/52227870607), 12 tests, 12 passed, none
skipped. It ran on 2026-12-28 at 04:57 UTC, on commit `d14f114` here and `99dca2d` in Backlog, and all four
copies match.

The first run that day,
[run 52202674726](https://github.com/JSdotNet/herdr-ide/actions/runs/52202674726), failed with 9 of 10 tests
passed. Backlog's `plugins/backlog-herdr/tests/fixtures/herdr-ide/start-claude.ps1` was behind
`plugins/herdr-ide/scripts/start-claude.ps1`: commit `b659946` of 2026-12-28 made the launcher switch off
bracketed paste (mode 2004) as well, after JSdotNet/Backlog#2971 had merged on 2026-12-25.
JSdotNet/Backlog#3032 copied the file again.

### 2. Installed plugins and a clean load

`D:\.herdr\shared\plugins\installed_plugins.json`, which the `gmail` and `outlook` account folders link
to, lists:

| Plugin | Version |
| --- | --- |
| `herdr-ide@jsdotnet-herdr` | 0.89.0 |
| `backlog-herdr@jsdotnet-backlog` | 0.69.1 |

It lists no other `herdr-ide`. The installed version is one release behind `main`, whose 0.90.1 merged
after the plugins were last updated.

In an empty `CLAUDE_CONFIG_DIR` in a temporary folder, `claude plugin marketplace add JSdotNet/herdr-ide`
and `claude plugin install herdr-ide@jsdotnet-herdr` both exited 0 and installed 0.90.1 from commit
`ae0ecea`. A `claude -p` start there, with a debug log, showed:

- `herdr-ide` as the only installed plugin; the others are built into Claude Code.
- `herdr-ide:pr-review` and `herdr-ide:pr-walkthrough`, each once.
- The four hook commands of `hooks/hooks.json` registered.
- No plugin error in the start message or the debug log.

The folder held no sign-in, so the start ended at its first model request. That is after the plugins had
loaded; no skill or hook was run.

### 5. Repository lists

Last read on 2026-12-28 at 05:29, after the person set the folder in Backlog and in herdr:

| List | JSdotNet/herdr-ide |
| --- | --- |
| `~/.config/herdr-app/backlog/repositories.json` | listed, with `folder` `D:/Repos/herdr-ide`; it was missing in the first run |
| `list_repositories` of the `backlog` server | listed, with `cloneDirectory` `d:\Repos\herdr-ide`; it was null in the first run |

The clone itself exists: `D:\Repos\herdr-ide`, with `origin` JSdotNet/herdr-ide.

The steps, kept so that it can be repeated:

1. In the Backlog app, open Settings and set the clone folder of JSdotNet/herdr-ide to
   `D:\Repos\herdr-ide`.
2. In herdr, open **Backlog layout settings** from the palette, then the **Repositories** tab. Click
   **Choose folder…** and pick `D:\Repos\herdr-ide`.
3. Read both lists again. Pass when each names JSdotNet/herdr-ide with that folder.

## What the person checked

The steps of each check, kept so that it can be repeated.

### 2b. A session started through the launcher

1. In a herdr terminal, in `D:\Repos\herdr-ide`, run:

   ```powershell
   pwsh -NoProfile -ExecutionPolicy Bypass -File $HOME\.config\herdr-app\bin\start-claude.ps1 --config-dir D:\.herdr\gmail
   ```

2. Type `/herdr-ide:` and then `/backlog-herdr:`. Pass when the menu offers each of these once:
   `pr-review`, `pr-walkthrough`, `execute-plan`, `orchestrator`, `project-manager`, `sequencer`.
3. Run `/plugin` and look for errors. Pass when it reports none.
4. End the session.

Without `--config-dir` or a `CLAUDE_CONFIG_DIR`, the session starts under `~/.claude`, which has no
`backlog-herdr`, and offers only the first two.

### 3. `install-mods.mjs`

This copies mods into the running herdr, which reloads each one that changed. The script stamps
`~/.config/herdr-app/backlog/mods-version.json` only when every mod passed its check. The stamp says
0.89.0, the installed version, at 2026-12-27T23:44:20Z. That is before this check began, so it is from an
earlier successful run.

1. To check the newest version, update the plugin first. Skip this to check 0.89.0.

   ```powershell
   $env:CLAUDE_CONFIG_DIR = 'D:\.herdr\gmail'
   claude plugin marketplace update jsdotnet-herdr
   claude plugin update herdr-ide@jsdotnet-herdr
   ```

2. Run the script from the installed version's folder:

   ```powershell
   $plugin = (Get-Content D:\.herdr\shared\plugins\installed_plugins.json | ConvertFrom-Json).plugins.'herdr-ide@jsdotnet-herdr'[0]
   node "$($plugin.installPath)\scripts\install-mods.mjs" --json
   $LASTEXITCODE
   Get-Content $HOME\.config\herdr-app\backlog\mods-version.json
   ```

3. Pass when the exit code is 0, every entry of `checks` in the output has `"ok":true`, and the stamp is
   `$plugin.version`.

### 4. herdr on the `backlog` layout

Do 5 first. Projects draws a group for each repository with a session working in it, not for each
repository in the list, so both repositories need a session for this check.

1. Open a Claude session in `D:\Repos\Backlog` and one in `D:\Repos\herdr-ide`, both in herdr.
2. Run `herdr-app do layout.switch '{"name":"backlog"}'`.
3. Pass when the window shows the top bar, the menu with JSdotNet/Backlog and JSdotNet/herdr-ide under
   Projects, the Session area and the tool panes.
4. Save a screenshot of the window as `docs/install-check/herdr-layout.png` and link it here. None has
   been made.

### 6. Orchestrator and project manager

1. Note whether the Orchestrator row under Agents and the project manager's row of JSdotNet/Backlog
   under Projects are already running.
2. Click **Start** on each one that is not. The orchestrator can start queued work once it runs: turn
   **Dispatch** off in the Queue first when nothing should start.
3. Open each tab and wait for its first tick. Pass when both report one.
4. Click **Stop** on each one that step 1 found not running, and put **Dispatch** back as it was.
