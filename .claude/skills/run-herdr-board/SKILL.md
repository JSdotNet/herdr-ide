---
name: run-herdr-board
description: "Start the herdr-board sample, check that it is healthy, and stop it again. Use when: running, starting or opening the herd board, or a flow's verify phase needs the application running."
---

# Run herdr-board

Every command runs from the repository root and works in PowerShell and in bash, unless it is
labelled for one of them.

## Setup

Node.js 24.2 or later. There are no packages to install and there is no build step.

## Launch

1. Run the first check under **Healthy**. If a board answers on 4317, it is this worktree's only
   when you hold its start line from a launch in this worktree. Reuse that one and say so.
   Otherwise the board belongs to another worktree: leave it running and take another port.
2. Start the server as a background process, with the host's own background option, and keep its
   output:

   ```text
   node samples/herdr-board/server.mjs
   ```

   On another port, for example 4318:

   ```bash
   PORT=4318 node samples/herdr-board/server.mjs
   ```

   ```powershell
   $env:PORT = '4318'; node samples/herdr-board/server.mjs
   ```

3. Read the start line, `Herd board on http://127.0.0.1:<port>/ (pid <pid>)`. Keep the pid for
   **Stop**. `EADDRINUSE` instead means something else holds the port, a board or not: leave it
   running and repeat step 2 on another port.
4. Check that the board is healthy at the logged URL, then report the command, the verdict and the
   URL. Leave the board running.

## Healthy

`/` answers 200 and the body holds `Herd board`. This prints `200 true`; use the logged port:

```text
node -e "fetch('http://127.0.0.1:4317/').then(async r => console.log(r.status, (await r.text()).includes('Herd board')))"
```

`ECONNREFUSED` means nothing is listening.

## Entry points

| Entry point | URL |
| --- | --- |
| The board | The URL in the start line, `http://127.0.0.1:4317/` by default |

## Stop

Stop the process whose pid the start line logged, and nothing else:

```text
node -e "process.kill(<pid>)"
```

## Never

- Stop a board by its port or by the name `node`: it may belong to another worktree.
- Report the URL before the check under **Healthy** passes.
