---
name: run-herdr-trial
description: "Open a separate herdr window on this worktree's mods, drive it, take pictures of it, and end it, without touching the person's own herdr. Use when: a changed pane, layout or launcher has to be seen in the running app, or a fault shows only inside herdr. DO NOT USE FOR: the sample board (run-herdr-board)."
---

# Run a trial herdr window

Windows, from Git Bash, at the root of the worktree. `$S` is this session's scratch folder as a
`C:/...` path, `<name>` a word no other trial uses. Set the two variables again in every call: a
call without them drives the person's own herdr.

## Open

1. Note what already runs, so that you end only your own: `tasklist | grep -iE 'herdr|hc\.exe' > $S/before.txt`.
2. Install this worktree's mods into a home of the trial's own, and start the window:

   ```bash
   export HERDR_APP_HOME="$S/home" HC_SESSION=<name>
   mkdir -p "$S/home/backlog"
   node plugins/herdr-ide/scripts/install-mods.mjs --home "$S/home" --json | tail -c 600
   echo '{"appearance":"dark","sounds":{"enabled":false}}' > "$S/home/settings.json"
   echo '{"layout":"backlog","frame.welcomed":true}' > "$S/home/shared.json"
   echo '{"sources":{"questions":"off","entries":"off","queue":"off","sessions":"off"}}' > "$S/home/backlog/sources.json"
   (herdr-app > "$S/win.log" 2>&1 &)
   for i in $(seq 20); do sleep 1; timeout 5 herdr-app status && break; done
   ```

`shared.json` picks the layout; a `layout` in `settings.json` is ignored. Leave the sources off
unless the check is about them: the mods read the person's real Backlog, also in a trial.

No window after 20 seconds: end that `herdr-app` by its pid and start it once more. A core that
"did not start within 15 s" is a fault of the machine (`docs/sources-check.md`, *Found beside the checks*).

## Drive

| To | Run |
| --- | --- |
| List the commands | `herdr-app commands` |
| Make a space, which `tab.new` needs first | `herdr-app do space.new '{"name":"trial","folder":"D:/..."}'` |
| Show a pane | `herdr-app do layout.select '{"stack":"tool-tabs","child":"<pane>"}'` |
| Take a picture, then read it | `herdr-app shot "$S/1.png"` |
| Read a terminal | `hc read <terminal>` |

- A changed mod reloads once `install-mods.mjs` has copied it again.
- herdr passes no environment to a tab. A Claude started in one uses the person's app home, unless
  the tab runs a script that sets `HERDR_APP_HOME` first.
- What was measured about trial windows is in `plugins/herdr-ide/docs/rehearsal.md`, *Menu modes in
  a trial window*. Read that section only.

## End

1. `hc kill <terminal>` for each of the trial's terminals, then `herdr-app do window.close '{}'`.
2. `hc server status` names the trial core's `pid` and its holder's. Check that neither is in
   `before.txt`, then stop those two by pid. Never use `hc server stop`: it has stopped a core that
   was not the trial's.
3. Remove `$LOCALAPPDATA/herdr-core/<name>`.
