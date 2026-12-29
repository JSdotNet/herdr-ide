# Tests run on Node's own runner, and each safety rule has a proof

```meta
date: 2026-12-29
c4: [system.ide]
related: [.devbook/architecture/adr/0003-mods.md, .devbook/architecture/adr/0004-runtime.md, .devbook/architecture/adr/0007-backlog-as-a-setting.md]
```

Tests use `node --test` and sit beside the module they test, or in `tests/` when they cover the whole
plugin. A test proves one claim, and its writer has seen it fail. A count may fail the build; a duration
or a coverage figure may not.

## Why

```meta
```

- **The runner is part of Node.** It fits a plugin without installed packages.
- **A test that never failed proves little.** This matters most for the rules that hold a session back.
- **A count gives the same answer on every machine.** A duration depends on how busy the machine is, and a
  failure without a cause teaches people to ignore the check.

Four rules hold a session back, and each needs a test that fails when the rule is switched off:

| Rule | Where it is enforced |
| --- | --- |
| A session not marked as unattended asks before it opens a pull request | `hooks/pr-policy.mjs` |
| A review session stays read-only | `hooks/review-policy.mjs` |
| A scout started from Projects can change no file outside its scratch folder and memory | `hooks/review-policy.mjs` |
| The launcher refuses to start Claude Code in `bypassPermissions` | `scripts/start-claude.ps1` |

## Rejected

```meta
```

- **A test framework from npm.** It adds packages for features these tests do not need.
- **A coverage threshold.** It rewards tests that run code without checking anything.
- **Tests that drive the herdr window in CI.** They would need the app and a desktop.

## Consequences

```meta
```

**`main.js` stays untested.** A person checks a changed pane in the running app.

**CI runs on Linux only.** Tests that need Windows are skipped there, so they run only on a developer's
machine.

**The proof runs with the tests.** `safety-rules.test.mjs` switches each rule off in a copy of the plugin
and expects the tests that guard it to fail. The rule for the scout has its proof there too.
The file adds about 20 seconds.
