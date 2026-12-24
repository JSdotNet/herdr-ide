// Opens a backlog:// link in the installed app (local ADR 0098 §10). herdr's cx.open_url takes only
// http and https URLs and drops any other without an error, so the link goes to the platform's own
// opener. The canonical copy lives in backlog-delivery; backlog-devbook holds a byte for byte copy, held by
// tests/shared-copies.test.mjs. Free of herdr: exec is passed in. open-link.test.mjs holds this.

const TIMEOUT_MS = 15_000;

// The program that opens `link`, or null for anything but a plain backlog:// link. On Windows it is
// rundll32, which hands the link over whole: cmd's `start` would read the & between its parameters
// and the % of an escaped one.
export function linkCommand(platform, link) {
  const url = String(link ?? "");
  if (!/^backlog:\/\/[A-Za-z0-9\-._~%!$&'()*+,;=:@/?]+$/.test(url)) return null;
  if (/^win/.test(String(platform))) return { command: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  return { command: platform === "darwin" ? "open" : "xdg-open", args: [url] };
}

// Opens `link`; throws when the system's opener could not be run or reports a refusal. rundll32
// reports none, so on Windows a link no app is registered for opens nothing and says nothing.
export async function openBacklogLink({ exec, platform }, link) {
  const opener = linkCommand(platform, link);
  if (!opener) throw new Error("not a link to the Backlog app");
  const r = await exec(opener.command, opener.args, { timeout: TIMEOUT_MS });
  if (r?.code) throw new Error(String(r.stderr || `exit ${r.code}`).trim().slice(0, 200));
}
