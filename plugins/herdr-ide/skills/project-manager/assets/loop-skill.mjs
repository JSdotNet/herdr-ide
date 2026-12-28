// Which skill a terminal's Claude runs under /loop, by its command line: how a long-running agent
// is known while its `backlog.agent` label is not written yet, or was cleared. Free of herdr and Node.
// mods/backlog-projects holds the original; the Activity pane and the project manager carry a copy.

// The words of a command line, quotes dropped: herdr's tab.new wraps the argv it was given in the
// default shell (`pwsh.exe -NoExit -Command "& 'pwsh' '-File' '…' '--session-id' '<id>' …"`), so an
// argument can arrive inside one quoted -Command string rather than as an element of its own.
export function argvWords(argv) {
  return [argv ?? []].flat().flatMap((a) => String(a).trim().split(/\s+/))
    .map((w) => w.replace(/^['"`]+|['"`]+$/g, "")).filter(Boolean);
}

// Whether the terminal was started on, or runs in its foreground, `/loop [interval] <command>` for
// one of `commands`, each a skill with its slash.
export function loopsOneOf(terminal, commands) {
  return [terminal?.argv, terminal?.foreground?.argv].some((argv) => {
    const words = argvWords(argv);
    return words.some((w, i) => w === "/loop" && commands.includes(words[/^\d+[smhd]$/.test(words[i + 1] ?? "") ? i + 2 : i + 1]));
  });
}
