// The person's agent settings on disk, through herdr's file access (./agent-settings.js holds their form).

import { mkdir } from "fs/promises";
import { appHome, home, readTextFile, writeTextFile } from "herdr";
import { ensurePluginCacheFile, settingsFrom, settingsPath, settingsText } from "./agent-settings.js";

// herdr's file access, as ./agent-settings.js takes it.
const files = {
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
};

// The settings as stored (`text`, the snapshot a write must still match) and read.
export async function loadSettings() {
  const text = await readTextFile(settingsPath(appHome())).catch(() => null);
  return { text, settings: settingsFrom(text, { home: home() }) };
}

// Keeps the settings, unless the file changed since `text` was read (rejects then).
export async function saveSettings(text, settings) {
  const next = settingsText(settings);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(settingsPath(appHome()), next, text);
  return next;
}

// The settings file `--settings` names when a profile's plugin-cache switch is on, the account's own,
// written when missing or changed. Its path, or null when it could not be written (Claude would not start).
export const pluginCacheFile = (account) => ensurePluginCacheFile({ appHome: appHome(), ...files, account, home: home() }).catch(() => null);
