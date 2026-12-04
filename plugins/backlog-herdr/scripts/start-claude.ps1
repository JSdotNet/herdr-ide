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

# No param block: every argument belongs to claude, its options included.
$ErrorActionPreference = 'Stop'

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
  $resume = @($shell, '-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath) +
    (Get-ResumeArguments -Arguments $claudeArguments)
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

& $claude.Source @claudeArguments
$code = $LASTEXITCODE

# claude ended on its own, crash included: the kept terminal comes back as a shell rather than
# restarting a session that may fail the same way.
if ($announced) { Send-ResumeReport -Fields 'clear=1' }
exit $code
