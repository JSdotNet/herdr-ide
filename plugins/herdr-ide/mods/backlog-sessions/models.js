// The names of Claude's models, by the alias `--model` and settings.json's "model" take. The chat's
// file, copied byte for byte into backlog-sessions (tests/shared-copies.test.mjs holds the copy).

// Shared: Claude's real list, as the chat last read it off a /model picker,
// { "<container id | local>": { main, more, at } }.
export const MODEL_LIST = "chat.models";

// What Claude Code's aliases ran on 2026-12-24. The version numbers go stale: Claude's own list, once
// read, may name a newer one, or lag behind (it said Fable 5.1 on 2.1.322, which ran 5.2).
export const MODELS = [["opus", "Opus 5.6"], ["fable", "Fable 5.2"], ["sonnet", "Sonnet 5.6"], ["haiku", "Haiku 5.5"]];

const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

// An alias's model with its version, "opus" → "Opus 5.6": the newest of its family in `names` (rows of
// Claude's list) and MODELS, as the list also names older ones. An alias MODELS lacks stays as it is.
export function modelName(alias, names) {
  const known = MODELS.find(([a]) => a === alias)?.[1];
  if (!known) return String(alias);
  let [family, version] = known.split(" ");
  for (const name of Array.isArray(names) ? names : []) {
    const [, f, v] = /^(\S+) (\d+(?:\.\d+)*)(?!\S)/.exec(String(name)) ?? [];
    if (f === family && newer(v, version)) version = v;
  }
  return `${family} ${version}`;
}
