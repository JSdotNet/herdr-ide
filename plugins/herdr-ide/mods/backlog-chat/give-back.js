// A message on its way to Claude, and the way back for one that did not get there: into the box,
// under what it holds. The box is one for every session, so text of a session no longer shown is
// kept under its address until that session is shown again. Without `herdr`, so the tests load it
// (`node --test give-back.test.mjs`).
import { withAttachments } from "./attachments.js";

export const MENU_OPEN = "Claude's terminal has a box open that Esc didn't close: answer it there first.";

// Text put under what a box already holds.
export const under = (had, text) => (had.trim() ? `${had.replace(/\s+$/, "")}\n\n${text}` : text);

// What hc said went wrong: the message of its JSON error, else its words.
function reasonOf(r) {
  const said = String(r?.stderr || r?.stdout || "").trim();
  try { return String(JSON.parse(said).error.message); } catch { return said.slice(0, 200) || `hc exit ${r?.code}`; }
}

// Sends `text` to the terminal; null once hc took it, else why not in a sentence. The `--` keeps a
// text that starts with a dash (a list) from being read as an option. Without an answer from hc the
// text may have arrived, so it is never sent again from here.
export async function sendTo(hc, address, text, { force = false } = {}) {
  const r = await hc(["send", ...(force ? ["--force"] : []), address, "--", text]).catch((e) => ({ code: null, stderr: String(e?.message ?? e) }));
  if (r?.code === 0) return null;
  if (!(r?.code > 0)) return `hc gave no answer (${reasonOf(r)}): look in Claude's terminal before you send it again.`;
  return `Not sent: ${reasonOf(r).replace(/\.$/, "")}.`;
}

// Gives `text` of the session at `address` back to the person. Answers where it is, to follow
// "it is" or "they are".
export function giveBack(view, address, text) {
  if (view.address !== address) {
    view.givenBack ??= new Map();
    view.givenBack.set(address, under(view.givenBack.get(address) ?? "", text));
    return "kept for that session's box";
  }
  view.box.set_value(under(view.box.value(), text));
  view.typed = view.box.value();
  return "in the box";
}

// The shown session's kept text, into the box.
export function showGivenBack(view) {
  const text = view.givenBack?.get(view.address);
  if (!text) return;
  view.givenBack.delete(view.address);
  giveBack(view, view.address, text);
}

// Undoes a send Claude did not get: its row in the queue goes, its attachments go back in front of
// any added meanwhile, each path once, and its words into the box. Answers the note to show.
export function unsent(view, address, { text, files = [], images = 0, queued = null }, why, windows) {
  if (queued) view.queues.set(address, view.queueFor(address).filter((q) => q !== queued));
  if (files.length) view.attached.set(address, withAttachments(files, view.attachedTo(address), { windows }));
  if (images) view.images = (view.images ?? 0) + images;
  return text ? `${why} The message is ${giveBack(view, address, text)}.` : why;
}
