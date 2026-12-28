// Reports a mod's own bugs to the herdr IDE's error records (scripts/error-record.mjs): what a catch
// block holds that no person, machine or service can cause. Every other mod carries a copy; edit this one.
//
//   const unexpected = unexpectedOf("backlog-queue", { appHome, checking, exec, readTextFile });
//   try { … } catch (e) { unexpected("read queue", e); … }

// Errors of the code itself. An expected failure is a plain Error (a refusal, a program that would not
// start) or a SyntaxError (a half-written JSON file).
const KINDS = ["TypeError", "ReferenceError", "RangeError", "InternalError"];
// herdr refuses a folder or an address a mod was not granted with a TypeError too: a Claude account
// outside the home folder is one, and its readers go on without it.
const REFUSED = /outside every granted|is not granted/;
// report-errors.mjs drafts an error seen twice, ten minutes apart, so a failing tick need not say it each time.
const AGAIN_MS = 5 * 60_000;
// Messages that differ each time are no reason to start a program each time.
const STARTS_MAX = 10;
// A Windows command line holds 32,767 characters, and one character of these takes up to six there.
const MESSAGE_MAX = 1_000;
const STACK_MAX = 4_000;

// Whether this is a bug of the mod: a rejected fetch is a TypeError as well, but passes no line of a mod.
export const isBug = (error) => KINDS.includes(error?.name)
  && !REFUSED.test(String(error.message))
  && /[\\/]mods[\\/]/.test(String(error.stack ?? ""));

// The reporter of one mod: (operation, error) → nothing. It never throws and is never waited for. An
// operation is lower-case words. The recorder checks the person's switch again, and leaves out trials.
export function unexpectedOf(mod, { appHome, checking, exec, readTextFile, now = Date.now }) {
  const said = new Map();
  const recording = (text) => ["dry-run", "auto"].includes(JSON.parse(text ?? "null")?.mode);
  const send = async (entry) => {
    const home = appHome();
    if (!recording(await readTextFile(`${home}/herdr-ide/error-reporting.json`))) return;
    await exec("node", [`${home}/bin/report-errors.mjs`, "--entry", JSON.stringify(entry)], { timeout: 20_000 });
  };
  return (operation, error) => {
    try {
      if (!isBug(error) || checking()) return;
      const entry = {
        component: `mods/${mod}`, operation, kind: error.name,
        message: String(error.message).slice(0, MESSAGE_MAX), stack: String(error.stack).slice(0, STACK_MAX),
      };
      const key = `${operation}\n${entry.kind}\n${entry.message}`;
      const at = now();
      for (const [old, saidAt] of said) if (at - saidAt >= AGAIN_MS) said.delete(old);
      if (said.has(key) || said.size >= STARTS_MAX) return;
      said.set(key, at);
      send(entry).catch(() => {});
    } catch {
      // Reporting an error must not become one.
    }
  };
}
