<#
.SYNOPSIS
  Starts Claude Code so that a kept herdr-core terminal brings it back on the same conversation.

.DESCRIPTION
  herdr-core restores a kept terminal (hc run --keep, hc keep) after a reboot, a crash or
  `hc server stop` with the resume command its program announced through OSC 7577. Claude Code
  announces none, so this launcher announces one for it: rerun this script, in the same folder,
  on the same conversation. Then it starts claude with the arguments it was given, waits for it,
  and, when claude ends on its own (whatever its exit code), withdraws the announcement so the
  terminal comes back as a shell.

  Outside a herdr-core terminal (no OSC7577_TOKEN) it only starts claude.

  --config-dir <folder> is the launcher's own option, never claude's: the Claude config folder of
  the account the start runs under. herdr passes no environment to a tab, so the launcher takes it
  out of claude's arguments, sets CLAUDE_CONFIG_DIR to it for claude, and puts it first in the
  resume command, so a restored terminal comes back under the same account. A folder that does not
  exist, or the option without one, is refused with exit code 2: never a silent start under
  ~/.claude. Without it CLAUDE_CONFIG_DIR is left as it is.

  --default-account is the launcher's own flag as well: Default (~/.claude) was chosen on purpose
  while other accounts exist. It is taken out of claude's arguments, removes any CLAUDE_CONFIG_DIR
  the herdr core passed on, and is kept first in the resume command. With no accounts configured only
  a scout's start passes it; for any other the environment is left as it is.

  It refuses, with exit code 2, to start claude in bypassPermissions as its arguments ask:
  --dangerously-skip-permissions, --allow-dangerously-skip-permissions, a --permission-mode value
  of bypassPermissions (either spelling, any case), and a --settings value — inline JSON or a file —
  whose permissions.defaultMode is bypassPermissions once parsed as JSON (so a \u-escaped spelling
  is caught too). A --settings value it cannot check — unreadable, not JSON, or split by PowerShell
  at a colon — is refused as well. Any other argument, the prompt included, may name
  bypassPermissions freely. It cannot see settings Claude Code loads from anywhere else, a
  --config-dir folder's own settings.json among them. The other
  flags of the person's launch profile — --permission-mode, --settings, --add-dir — pass to claude
  and into the resume command unchanged.
  It never answers a dialog Claude Code shows, nor records workspace trust for it.

  Claude Desktop and herdr share ~/.claude/settings.json, so the launcher scopes the Backlog plugins
  to herdr: claude gets one --settings file whose enabledPlugins sets herdr-ide@jsdotnet-herdr true,
  herdr-ide@jsdotnet-backlog, the herdr-ide of Backlog's marketplace, and
  backlog-desktop@jsdotnet-backlog false, so neither ever loads beside it, and backlog-herdr@jsdotnet-backlog true only where the
  Claude folder claude starts under lists it as installed — false in a --backlog-review session, since
  one before the split carries a review hook of its own that refuses herdr-ide's scripts. It is merged
  over every --settings value the arguments carry (Claude Code keeps only the last --settings),
  written under the temp folder and named by its content. The resume command keeps the arguments as given, so a restore merges again.

  --backlog-unattended <plan|orchestrator> is the launcher's own option, never claude's: execute-plan
  passes plan for its entry sessions and the orchestrator passes orchestrator for each session it
  starts. The launcher takes it out of claude's arguments, sets BACKLOG_UNATTENDED to its value in
  claude's environment — the marker herdr-ide's pull-request hook (hooks/pr-policy.mjs) reads to
  let such a session open a pull request unattended — and keeps it in the resume command, so a
  restored terminal stays marked. Without it, BACKLOG_UNATTENDED is cleared, so a marked shell
  passes no marker on. Any other value, or none, is refused with exit code 2. The starters read the
  line below to know this launcher takes the option:
  # accepts: --backlog-unattended

  --backlog-worktree <folder> is the launcher's own option as well: the orchestrator passes the
  worktree it started the session in. The launcher takes it out of claude's arguments, sets
  BACKLOG_WORKTREE to it in claude's environment — the path the session's compose, devcontainer and
  Aspire runs label their containers, volumes and networks with (backlog.worktree=<folder>), so the
  project manager's Release removes only what this worktree owns — and keeps it in the resume command.
  Without it, BACKLOG_WORKTREE is cleared, so a labelled shell passes no worktree on. The option
  without a folder is refused with exit code 2. The orchestrator reads the line below:
  # accepts: --backlog-worktree

  --backlog-review is the launcher's own flag as well: the Reviews mod passes it for a pull request's
  review session. The launcher takes it out of claude's arguments, sets BACKLOG_REVIEW to 1 in
  claude's environment — the marker herdr-ide's review hook (hooks/review-policy.mjs) reads to
  hold such a session read-only and unable to post — and keeps it in the resume command, so a
  restored review session stays held. Without it, BACKLOG_REVIEW is cleared, so a marked shell
  passes no marker on. The Reviews mod reads the line below:
  # accepts: --backlog-review

  --backlog-scout is the launcher's own flag as well, for a scout. The launcher takes it out of
  claude's arguments, sets BACKLOG_SCOUT to 1 in claude's environment — the marker the same hook reads
  to hold a scout to reading — and keeps it in the resume command. Without it, BACKLOG_SCOUT is cleared.
  A starter reads the line below:
  # accepts: --backlog-scout

  The orchestrator starts this script as pwsh -NoExit -File: when claude ends, this script's own
  PowerShell stays as the tab's shell, with the BACKLOG_UNATTENDED and CLAUDE_CONFIG_DIR it set, so
  a bare `claude --resume <id>` the person types there stays marked and on the same account. A start
  whose PowerShell had -NoExit before -File keeps it in the resume command too.

  The report follows crates/herdr-core/src/resume/protocol.rs of herdrdev/herdr-core (0.1.23):
    ESC ] 7577 ; pid=<pid>:time=<unix seconds>:argv=<b64>,<b64>...:cwd=<b64>:mac=<hex> BEL
  where mac is the SHA-256 of "<everything before :mac>:<OSC7577_TOKEN>" in lowercase hex. The
  pid must be a process of the terminal's own process tree and alive while the program runs:
  it is this script's PowerShell, which waits for claude.

  The conversation is named, not guessed: unless the arguments already pass --session-id,
  --continue or --resume, the launcher gives claude --session-id <new GUID>, and the resume
  command carries --resume <that id> in its place. --continue, the most recent conversation in
  the folder, would pick up another session's conversation when two share a folder.

  The resume command keeps the other arguments except the prompt, so a resumed session is not
  handed its first task again: an argument that does not start with '-' is dropped unless it is
  the value of the option before it. An option that takes several values keeps only its first,
  and a prompt after a value-less option this script does not know is kept as its value.
  --fork-session is dropped, so a restore does not fork again. Nothing is announced for --print
  (it runs once), --no-session-persistence (nothing to resume) or -w/--worktree (a restore would
  make a new worktree).

.EXAMPLE
  hc run --keep --bg pwsh -NoProfile -ExecutionPolicy Bypass -File $HOME\.config\herdr-app\bin\start-claude.ps1 --permission-mode acceptEdits "the task"
#>

#Requires -Version 7

# No param block: every argument belongs to claude, its options included.
$ErrorActionPreference = 'Stop'

# The error reporter, only in the copy herdr runs (<herdr app home>/bin) and only once the person has
# switched reporting on: then it takes this launcher's own failures, and runs at each session start.
$reporter = $null
try {
  if ((Split-Path -Leaf $PSScriptRoot) -eq 'bin' -and
    (Test-Path -LiteralPath (Join-Path $PSScriptRoot '../herdr-ide/error-reporting.json') -PathType Leaf)) {
    $node = Get-Command -Name 'node' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $script = Join-Path $PSScriptRoot 'report-errors.mjs'
    if ($node -and (Test-Path -LiteralPath $script -PathType Leaf)) { $reporter = @{ Node = $node.Source; Script = $script } }
  }
} catch { $reporter = $null }

# An error nothing below catches ends the start. It is recorded and then ends it as it would have.
trap {
  if ($reporter) {
    try {
      $entry = @{
        component = 'scripts/start-claude.ps1'; operation = 'start'; urgent = $true
        kind = $_.Exception.GetType().Name; message = $_.Exception.Message; stack = $_.ScriptStackTrace
      }
      $entry | ConvertTo-Json -Compress | & $reporter.Node $reporter.Script --record 2>&1 | Out-Null
    } catch { $null = $_ }
  }
  break
}

$escape = [char]27
$bell = [char]7

# Options of claude that take no value, so an argument after one of them is the prompt.
$flags = @(
  '-c', '--continue', '-p', '--print', '--verbose', '--bare', '--brief', '--chrome', '--no-chrome',
  '--ide', '--fork-session', '--strict-mcp-config', '--disable-slash-commands',
  '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--ax-screen-reader',
  '--bg', '--background', '--include-partial-messages', '--replay-user-messages',
  '--no-session-persistence', '--restricted', '--safe-mode', '--tmux', '--include-hook-events',
  '--forward-subagent-text', '--exclude-dynamic-system-prompt-sections', '--desktop'
)

# Arguments after which a restore would not come back on this conversation.
$unresumable = @('-p', '--print', '--no-session-persistence', '-w', '--worktree')

function Get-ResumeArguments {
  param([string[]]$Arguments)

  $kept = New-Object System.Collections.Generic.List[string]
  $continues = $false
  $previous = $null
  $positional = $false
  for ($i = 0; $i -lt $Arguments.Count; $i++) {
    $argument = $Arguments[$i]
    if ($positional) { continue }
    if ($argument -eq '--') { $positional = $true; continue }

    if ($argument -eq '--session-id' -and $i + 1 -lt $Arguments.Count) {
      $kept.Add('--resume'); $kept.Add($Arguments[$i + 1])
      $continues = $true; $previous = $Arguments[$i + 1]; $i++
      continue
    }
    if ($argument -like '--session-id=*') {
      $kept.Add('--resume'); $kept.Add($argument.Substring('--session-id='.Length))
      $continues = $true; $previous = 'value'
      continue
    }
    if ($argument -in @('-c', '--continue', '-r', '--resume') -or $argument -like '--resume=*') {
      $continues = $true
    }

    $isOption = $argument.StartsWith('-')
    $isValue = (-not $isOption) -and $null -ne $previous -and $previous.StartsWith('-') -and
      -not $previous.Contains('=') -and $previous -notin $flags
    if (($isOption -and $argument -ne '--fork-session') -or $isValue) { $kept.Add($argument) }
    $previous = $argument
  }
  if (-not $continues) { $kept.Insert(0, '--continue') }
  return , $kept.ToArray()
}

function Get-ShellKeptOpen {
  # -NoExit when this script's own PowerShell was started with it, before -File (after -File
  # every argument is the script's), so a restored terminal keeps the shell, and the marker and
  # account in it, the way the first start did; else nothing. PowerShell takes any prefix of
  # -NoExit from -noe, and of -File from -f.
  $line = [Environment]::GetCommandLineArgs()
  for ($i = 1; $i -lt $line.Count; $i++) {
    if ($line[$i] -match '^[-/]f(i|il|ile)?$') { return }
    if ($line[$i] -match '^[-/]noe(x|xi|xit)?$') { return '-NoExit' }
  }
}

function ConvertTo-Base64 {
  param([string]$Text)
  return [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($Text))
}

function Send-ResumeReport {
  # Writes one authenticated OSC 7577 report to the terminal: the resume command, or a clear.
  param([string]$Fields)

  $token = $env:OSC7577_TOKEN
  if ([string]::IsNullOrEmpty($token)) { return }

  $time = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $body = "pid=$($PID):time=$($time):$Fields"
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $digest = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes("$($body):$token"))
  } finally {
    $sha.Dispose()
  }
  $mac = -join ($digest | ForEach-Object { $_.ToString('x2') })
  [Console]::Out.Write("$escape]7577;$($body):mac=$mac$bell")
  [Console]::Out.Flush()
}

$claudeArguments = @($args | ForEach-Object { [string]$_ })

function Stop-Refused {
  param([string]$Why)
  [Console]::Error.WriteLine("start-claude: refused $($Why)")
  exit 2
}

# The account's config folder, taken out of claude's arguments (see --config-dir above).
$configDir = $null
$at = [array]::IndexOf($claudeArguments, '--config-dir')
if ($at -ge 0) {
  if ($at + 1 -ge $claudeArguments.Count) { Stop-Refused '--config-dir: it names no folder.' }
  $configDir = $claudeArguments[$at + 1]
  if (-not (Test-Path -LiteralPath $configDir -PathType Container)) {
    Stop-Refused "--config-dir $($configDir): no such folder. Create it and log in to that account there first."
  }
  # @(...) outside the if: an if's output is unrolled on assignment, so one argument before the
  # flag would be a string, and string + array concatenates.
  $before = @(if ($at -gt 0) { $claudeArguments[0..($at - 1)] })
  $claudeArguments = $before + @($claudeArguments | Select-Object -Skip ($at + 2))
}

# Default chosen on purpose (see --default-account above), taken out of claude's arguments.
$defaultAccount = $claudeArguments -contains '--default-account'
if ($defaultAccount) { $claudeArguments = @($claudeArguments | Where-Object { $_ -ne '--default-account' }) }

# No agent herdr starts asks for bypassPermissions. Refused here, before claude starts: the two
# flags that skip the permission checks, a --permission-mode of bypassPermissions, and a --settings
# value whose permissions.defaultMode is. Only those options are read: a prompt may name the mode.
# Settings Claude Code loads from elsewhere are not this script's to check.

# What a --settings value asks for: 'bypass', 'ok', or 'unchecked' when it cannot be read as JSON.
# PowerShell splits an argument that starts with '-' at its first ':', so '--settings=C:\x' arrives
# as '--settings=C' and '\x': such a value reads as no file, and is unchecked.
function Get-SettingsVerdict {
  param([string]$Value)
  try {
    $text = $Value
    if (-not $Value.TrimStart().StartsWith('{')) {
      if (-not (Test-Path -LiteralPath $Value -PathType Leaf)) { return 'unchecked' }
      $text = Get-Content -LiteralPath $Value -Raw -ErrorAction Stop
    }
    $json = $text | ConvertFrom-Json -ErrorAction Stop
  } catch {
    return 'unchecked'
  }
  $mode = $null
  if ($json -is [System.Management.Automation.PSCustomObject] -and $json.permissions -is [System.Management.Automation.PSCustomObject]) {
    $mode = $json.permissions.defaultMode
  }
  if ([string]$mode -eq 'bypassPermissions') { return 'bypass' }
  return 'ok'
}

# --backlog-unattended <plan|orchestrator>, the launcher's own option, taken out of claude's
# arguments before anything else reads them; after '--' everything is claude's.
$unattendedValues = @('plan', 'orchestrator')
$unattended = $null
$ownArguments = New-Object System.Collections.Generic.List[string]
$positional = $false
for ($i = 0; $i -lt $claudeArguments.Count; $i++) {
  $argument = $claudeArguments[$i]
  if ($positional -or -not ($argument -eq '--backlog-unattended' -or $argument -like '--backlog-unattended=*')) {
    if ($argument -eq '--') { $positional = $true }
    $ownArguments.Add($argument)
    continue
  }
  $value = if ($argument -ne '--backlog-unattended') { $argument.Substring('--backlog-unattended='.Length) }
    elseif ($i + 1 -lt $claudeArguments.Count) { $i++; $claudeArguments[$i] }
    else { $null }
  if ([string]$value -cnotin $unattendedValues) {
    Stop-Refused "--backlog-unattended $($value): it takes plan or orchestrator."
  }
  $unattended = [string]$value
}
$claudeArguments = $ownArguments.ToArray()

# --backlog-worktree <folder>, the launcher's own option (see above), taken out the same way.
$worktree = $null
$ownArguments = New-Object System.Collections.Generic.List[string]
$positional = $false
for ($i = 0; $i -lt $claudeArguments.Count; $i++) {
  $argument = $claudeArguments[$i]
  if ($positional -or -not ($argument -eq '--backlog-worktree' -or $argument -like '--backlog-worktree=*')) {
    if ($argument -eq '--') { $positional = $true }
    $ownArguments.Add($argument)
    continue
  }
  $value = if ($argument -ne '--backlog-worktree') { $argument.Substring('--backlog-worktree='.Length) }
    elseif ($i + 1 -lt $claudeArguments.Count) { $i++; $claudeArguments[$i] }
    else { $null }
  if ([string]::IsNullOrWhiteSpace([string]$value)) { Stop-Refused '--backlog-worktree: it names no folder.' }
  $worktree = [string]$value
}
$claudeArguments = $ownArguments.ToArray()

# --backlog-review and --backlog-scout, the launcher's own flags (see above), taken out the same way.
$review = $false
$scout = $false
$ownArguments = New-Object System.Collections.Generic.List[string]
$positional = $false
foreach ($argument in $claudeArguments) {
  if (-not $positional -and $argument -eq '--backlog-review') { $review = $true; continue }
  if (-not $positional -and $argument -eq '--backlog-scout') { $scout = $true; continue }
  if ($argument -eq '--') { $positional = $true }
  $ownArguments.Add($argument)
}
$claudeArguments = $ownArguments.ToArray()

for ($i = 0; $i -lt $claudeArguments.Count; $i++) {
  $argument = $claudeArguments[$i]
  $next = if ($i + 1 -lt $claudeArguments.Count) { $claudeArguments[$i + 1] } else { $null }
  if ($argument -in @('--dangerously-skip-permissions', '--allow-dangerously-skip-permissions')) {
    Stop-Refused "$($argument): agents started through this launcher never run in bypassPermissions."
  }
  $mode = if ($argument -eq '--permission-mode') { $next }
    elseif ($argument -like '--permission-mode=*') { $argument.Substring('--permission-mode='.Length) }
    else { $null }
  if ([string]$mode -eq 'bypassPermissions') {
    Stop-Refused "--permission-mode $($mode): agents started through this launcher never run in bypassPermissions."
  }
  $settings = if ($argument -eq '--settings') { $next }
    elseif ($argument -like '--settings=*') { $argument.Substring('--settings='.Length) }
    else { $null }
  if ($argument -eq '--settings' -or $argument -like '--settings=*') {
    switch (Get-SettingsVerdict -Value ([string]$settings)) {
      'bypass' { Stop-Refused "--settings $($settings): its permissions.defaultMode is bypassPermissions, which agents started through this launcher never run in." }
      'unchecked' { Stop-Refused "--settings $($settings): this launcher cannot check it for bypassPermissions (not a readable JSON file or inline JSON; pass a file as --settings <file>)." }
    }
  }
}

$claude = Get-Command -Name 'claude' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $claude) {
  [Console]::Error.WriteLine('start-claude: claude is not on PATH.')
  exit 127
}

$resumable = -not [string]::IsNullOrEmpty($env:OSC7577_TOKEN) -and
  @($claudeArguments | Where-Object { $_ -in $unresumable -or $_ -like '--worktree=*' }).Count -eq 0
$announced = $false
if ($resumable) {
  $named = @($claudeArguments | Where-Object {
      $_ -in @('-c', '--continue', '-r', '--resume', '--session-id') -or $_ -like '--resume=*' -or $_ -like '--session-id=*'
    }).Count -gt 0
  if (-not $named) { $claudeArguments = @('--session-id', [guid]::NewGuid().ToString()) + $claudeArguments }

  # herdr-core takes an absolute program path or a bare name, at most 64 arguments, none with a
  # control character, and a report of at most 8 KB; it drops any other report without a word.
  $shell = (Get-Process -Id $PID).Path
  $own = if ($configDir) { @('--config-dir', $configDir) } elseif ($defaultAccount) { @('--default-account') } else { @() }
  $marker = if ($unattended) { @('--backlog-unattended', $unattended) } else { @() }
  if ($worktree) { $marker += @('--backlog-worktree', $worktree) }
  if ($review) { $marker += @('--backlog-review') }
  if ($scout) { $marker += @('--backlog-scout') }
  $resume = @($shell, '-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass') + @(Get-ShellKeptOpen) + @('-File', $PSCommandPath) +
    $own + $marker + (Get-ResumeArguments -Arguments $claudeArguments)
  $argv = ($resume | ForEach-Object { ConvertTo-Base64 -Text $_ }) -join ','
  $folder = ConvertTo-Base64 -Text (Get-Location).ProviderPath
  $controls = @($resume | Where-Object { $_ -match '\p{Cc}' }).Count -gt 0
  if ($resume.Count -le 64 -and -not $controls -and $argv.Length + $folder.Length -lt 7900) {
    Send-ResumeReport -Fields "argv=$($argv):cwd=$folder"
    $announced = $true
  } else {
    Write-Warning 'These arguments do not fit an OSC 7577 resume command; this terminal will come back as a shell.'
  }
}

# Whether the Claude folder claude starts under lists an install of plugin $Id. A file that is absent
# or cannot be read lists none.
function Test-PluginInstalled {
  param([string]$Id)

  $userHome = if ($IsWindows -and $env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
  $folder = if ($configDir) { $configDir }
    elseif (-not $defaultAccount -and $env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR }
    else { Join-Path $userHome '.claude' }
  try {
    $listing = Get-Content -LiteralPath (Join-Path $folder 'plugins/installed_plugins.json') -Raw -ErrorAction Stop | ConvertFrom-Json
    return @($listing.plugins.$Id | Where-Object { $_ }).Count -gt 0
  } catch { return $false }
}

# Each host loads only its own Backlog plugins: herdr this one and backlog-herdr, never
# backlog-desktop nor a herdr-ide left installed from Backlog's marketplace, whatever the shared
# ~/.claude/settings.json enables. Claude Code keeps only the last --settings, so the overlay
# is merged over every --settings value the start carries — each already checked above — into one
# file claude gets in their place. The resume command, announced above, keeps the arguments as
# given, so a restore merges again.
$hostPlugins = [ordered]@{ 'herdr-ide@jsdotnet-herdr' = $true; 'herdr-ide@jsdotnet-backlog' = $false; 'backlog-desktop@jsdotnet-backlog' = $false }
if ($review) { $hostPlugins['backlog-herdr@jsdotnet-backlog'] = $false }
elseif (Test-PluginInstalled -Id 'backlog-herdr@jsdotnet-backlog') { $hostPlugins['backlog-herdr@jsdotnet-backlog'] = $true }

function Get-HostSettingsArguments {
  param([string[]]$Arguments)

  $merged = [ordered]@{}
  $rest = New-Object System.Collections.Generic.List[string]
  $positional = $false
  for ($i = 0; $i -lt $Arguments.Count; $i++) {
    $argument = $Arguments[$i]
    $value = $null
    if (-not $positional -and $argument -eq '--settings' -and $i + 1 -lt $Arguments.Count) { $value = $Arguments[$i + 1]; $i++ }
    elseif (-not $positional -and $argument -like '--settings=*') { $value = $argument.Substring('--settings='.Length) }
    else {
      if ($argument -eq '--') { $positional = $true }
      $rest.Add($argument)
      continue
    }
    $text = if ($value.TrimStart().StartsWith('{')) { $value } else { Get-Content -LiteralPath $value -Raw }
    $json = $text | ConvertFrom-Json
    if ($json -isnot [System.Management.Automation.PSCustomObject]) { continue }
    foreach ($property in $json.PSObject.Properties) { $merged[$property.Name] = $property.Value }
  }

  $plugins = [ordered]@{}
  if ($merged['enabledPlugins'] -is [System.Management.Automation.PSCustomObject]) {
    foreach ($property in $merged['enabledPlugins'].PSObject.Properties) { $plugins[$property.Name] = $property.Value }
  }
  foreach ($name in $hostPlugins.Keys) { $plugins[$name] = $hostPlugins[$name] }
  $merged['enabledPlugins'] = $plugins

  $text = ConvertTo-Json -InputObject $merged -Depth 64 -Compress
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $digest = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($text))
  } finally {
    $sha.Dispose()
  }
  $name = -join ($digest[0..7] | ForEach-Object { $_.ToString('x2') })
  $folder = Join-Path ([System.IO.Path]::GetTempPath()) 'backlog-herdr-settings'
  [void](New-Item -ItemType Directory -Path $folder -Force)
  $file = Join-Path $folder "$name.json"
  # Named by its content, yet a file already there is this one only when it holds these bytes: the
  # temp folder is writable by anything, and claude loads whatever the file says. A missing or
  # different one is written through a file of its own moved into place; one that then still
  # differs stops the start.
  $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($text)
  $expected = [Convert]::ToBase64String($bytes)
  $same = {
    try { (Test-Path -LiteralPath $file -PathType Leaf) -and [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($file)) -ceq $expected }
    catch { $false }
  }
  if (-not (& $same)) {
    $own = Join-Path $folder "$name.$PID.tmp"
    [System.IO.File]::WriteAllBytes($own, $bytes)
    try { Move-Item -LiteralPath $own -Destination $file -Force -ErrorAction Stop }
    catch { Remove-Item -LiteralPath $own -ErrorAction SilentlyContinue; if (-not (& $same)) { throw } }
    if (-not (& $same)) { throw "The settings overlay $file could not be written." }
  }
  return , (@('--settings', $file) + $rest.ToArray())
}

$claudeArguments = Get-HostSettingsArguments -Arguments $claudeArguments

if ($configDir) { $env:CLAUDE_CONFIG_DIR = $configDir }
elseif ($defaultAccount) { Remove-Item -Path Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }

# The marker reaches claude, and every hook it runs, only from here.
if ($unattended) { $env:BACKLOG_UNATTENDED = $unattended }
else { Remove-Item -Path Env:BACKLOG_UNATTENDED -ErrorAction SilentlyContinue }

# The worktree that owns what the session's Docker runs create, likewise only from here.
if ($worktree) { $env:BACKLOG_WORKTREE = $worktree }
else { Remove-Item -Path Env:BACKLOG_WORKTREE -ErrorAction SilentlyContinue }

# The review and scout markers, likewise only from here.
if ($review) { $env:BACKLOG_REVIEW = '1' }
else { Remove-Item -Path Env:BACKLOG_REVIEW -ErrorAction SilentlyContinue }
if ($scout) { $env:BACKLOG_SCOUT = '1' }
else { Remove-Item -Path Env:BACKLOG_SCOUT -ErrorAction SilentlyContinue }

if ($reporter) {
  try {
    $hidden = if ($IsWindows) { @{ WindowStyle = 'Hidden' } } else { @{ RedirectStandardOutput = '/dev/null' } }
    Start-Process -FilePath $reporter.Node -ArgumentList "`"$($reporter.Script)`"" @hidden
  } catch { $null = $_ }
}

& $claude.Source @claudeArguments
$code = $LASTEXITCODE

# A claude that crashed or was killed leaves the mouse and focus reporting it turned on, and the
# shell after it then reads every mouse move as typed text ("[555;148;44M", "[I"); with bracketed
# paste (2004) left on, a message herdr sends arrives as "[200~…[". Off again. The keyboard protocol
# claude turned on goes too (all its levels, <9u): with it left on, the Esc the chat's Resume types
# arrives as "[27u", which PowerShell reads as a repeat count, and the resume line no longer parses.
[Console]::Out.Write(-join (@(1000, 1002, 1003, 1005, 1006, 1015, 1004, 2004) | ForEach-Object { "$escape[?$($_)l" }))
[Console]::Out.Write("$escape[<9u")
[Console]::Out.Flush()

# claude ended on its own, crash included: the kept terminal comes back as a shell rather than
# restarting a session that may fail the same way.
if ($announced) { Send-ResumeReport -Fields 'clear=1' }
exit $code
