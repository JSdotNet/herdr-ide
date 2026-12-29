// Whether the herdr-ide installed in a Claude folder holds a session the launcher marks, read from its
// plugins/installed_plugins.json: a review session (./review-session.mjs), and a scout in
// backlog-projects, which carries a copy. Free of herdr and Node.

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

// The id the plugin counts under in an account's installed_plugins.json: the one the launcher's
// --settings overlay enables for every herdr start (scripts/start-claude.ps1 $hostPlugins). An
// install under any other marketplace's id is not what a session loads.
export const PLUGIN_ID = "herdr-ide@jsdotnet-herdr";

// The install folders an installed_plugins.json lists under PLUGIN_ID, "" for an entry naming none.
export function installRoots(installedText) {
  let doc = null;
  try { doc = JSON.parse(installedText ?? ""); } catch { return []; }
  const installs = doc?.plugins?.[PLUGIN_ID];
  return (Array.isArray(installs) ? installs : []).map((i) => slashed(i?.installPath));
}

// Whether a plugin's hooks/hooks.json (`hooksText`) has the review hook hold when it fails: it
// registers review-policy.mjs before a tool, and every handler that does carries "onFailure":
// "block", so a hook that cannot start or runs past its timeout blocks the call. False for a text
// that cannot be read as that. An async handler never blocks, whatever the field says.
export function blocksOnFailure(hooksText) {
  let doc = null;
  try { doc = JSON.parse(String(hooksText ?? "").replace(/^\uFEFF/, "")); } catch { return false; }
  const entries = Array.isArray(doc?.hooks?.PreToolUse) ? doc.hooks.PreToolUse : [];
  const handlers = entries.flatMap((e) => (Array.isArray(e?.hooks) ? e.hooks : [])).filter((h) => String(h?.command ?? "").includes("review-policy.mjs"));
  return handlers.length > 0 && handlers.every((h) => h.onFailure === "block" && !h.async && !h.asyncRewake);
}

// Whether every herdr-ide installed under PLUGIN_ID holds a marked session: it carries the
// review hook (hooks/review-policy.mjs) and registers it to block a call it fails on
// (blocksOnFailure). With `marker`, the hook must also read that environment variable, which an older
// one ignores. False with none installed under that id, and with any such install that does
// not, since which one Claude loads is not known. An install under another id says nothing.
// `read(file)` answers a file's text, null when it cannot be read.
export async function installedPolicy(installedText, { exists, read, marker = null }) {
  const roots = installRoots(installedText);
  if (roots.length === 0 || typeof read !== "function") return false;
  for (const root of roots) {
    if (!root || !(await exists(`${root}/hooks/review-policy.mjs`))) return false;
    if (!blocksOnFailure(await read(`${root}/hooks/hooks.json`))) return false;
    if (marker && !String((await read(`${root}/hooks/review-policy.mjs`)) ?? "").includes(`"${marker}"`)) return false;
  }
  return true;
}
