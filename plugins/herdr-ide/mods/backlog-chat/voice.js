// The talk button of the chat's and New session's boxes: Windows voice typing (Win+H), opened on the
// box that has the keyboard. Windows does the listening, in the person's own input language, and
// types the words in as they are said; pressing it again stops it. backlog-sessions holds a
// byte-for-byte copy. herdr has no microphone of its own to offer a mod.

export const VOICE_TOOLTIP = "Talk (Windows voice typing, Win+H)";

const NOT_IN_FRONT = 3;

// The PowerShell that presses Win+H, only while `app`'s window is in front: the words go to
// whichever window that is, so with another one there it presses nothing and exits 3.
export function voiceScript(app = "herdr-app") {
  return [
    "$ErrorActionPreference = 'Stop'",
    "$u = Add-Type -PassThru -Name Keys -Namespace BacklogVoice -MemberDefinition '"
      + "[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); "
      + "[DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process); "
      + "[DllImport(\"user32.dll\")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);'",
    "$id = [uint32]0",
    "[void]$u::GetWindowThreadProcessId($u::GetForegroundWindow(), [ref]$id)",
    `if ((Get-Process -Id $id).ProcessName -ne '${app}') { exit ${NOT_IN_FRONT} }`,
    // Left Windows (an extended key) and H, down then up.
    "$u::keybd_event(0x5B, 0, 1, [UIntPtr]::Zero)",
    "$u::keybd_event(0x48, 0, 0, [UIntPtr]::Zero)",
    "$u::keybd_event(0x48, 0, 2, [UIntPtr]::Zero)",
    "$u::keybd_event(0x5B, 0, 3, [UIntPtr]::Zero)",
  ].join("; ");
}

// What to tell the person after the script ran ({ code, stderr }), or null when it pressed the keys.
export function voiceNote(result) {
  if (result?.code === 0) return null;
  if (result?.code === NOT_IN_FRONT) return "Voice typing didn't start: another window was in front.";
  return `Couldn't start voice typing: ${String(result?.stderr || `exit ${result?.code}`).trim().slice(0, 200)}`;
}
