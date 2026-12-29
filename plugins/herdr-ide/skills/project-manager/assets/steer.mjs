#!/usr/bin/env node
// The only way the project manager types into a session: it answers a waiting session's question, or
// nudges a stuck one. Prints JSON:
//
//   node steer.mjs question <owner/name> <address>          the open question, the session's task, and
//                                                           whether it may be answered
//   node steer.mjs answer <owner/name> <address> @<file>    { question, answer, settledBy: { file | task, line } }
//   node steer.mjs nudge <owner/name> <address> @<file>     { text }
//
// It types with `hc send` alone and never with --force, which could answer a box it did not read. It
// writes one file, sentPath (decide.mjs), before it types: a call that ran out of time may have
// arrived, so nothing is sent twice. Exit 0 prints what happened, 1 a refusal, 2 a malformed call.

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { appHomeFrom } from "./agent-settings.mjs";
import { answerText, boxRefusal, holdsLine, mayNudge, nudgeKey, nudgeRefusal, nudgedAt, openQuestion, outcomeOf, questionRefusal, sentPath, taskOf, waitsAtGate } from "./decide.mjs";
import { allRuns, isAnswered } from "./gates.mjs";
import { isRepository } from "./github-accounts.mjs";
import { isInform } from "./held-gates.mjs";
import { Refusal, readJson, readText, writeJson } from "./json-files.mjs";
import { readManagers, settingsOf } from "./manager-settings.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";
import { entriesOf, firstLine, parsed, readSessions, run } from "./sessions.mjs";

// `hc send` waits up to a minute for a person's unfinished draft.
const SEND_MS = 120_000;
const KEPT_MS = 30 * 24 * 60 * 60_000;
const TASK_MAX = 20_000;

class Malformed extends Error {}

const toPerson = (why) => ({ to: "person", why });

async function sessionAt(ctx, address) {
  const problems = [];
  const sessions = await readSessions(ctx.repository, { appHome: ctx.appHome, home: ctx.home, own: ctx.own, now: ctx.now, stuckMs: ctx.settings.stuckMinutes * 60_000, problems });
  const found = sessions?.find((s) => s.terminal.address === address);
  if (!found) throw new Refusal(sessions ? `${address} is no session of ${ctx.repository}.` : problems.map((p) => p.problem).join(" "));
  return found;
}

async function given(argument) {
  if (!argument?.startsWith("@")) throw new Malformed("What to send is a file, named as @<file>.");
  const value = await readJson(argument.slice(1));
  if (!value || typeof value !== "object") throw new Refusal(`${argument.slice(1)} holds no JSON object: nothing is sent.`);
  return value;
}

// Keeps `entry` under `key`, or takes it away again when it is null, and drops what is long past.
async function keep(ctx, kind, key, entry) {
  const file = sentPath(ctx.appHome, ctx.repository);
  const held = await readJson(file);
  const recent = (kept) => Object.fromEntries(Object.entries(kept ?? {}).filter(([, e]) => ctx.now - Date.parse(e?.at) < KEPT_MS));
  const sent = { repository: ctx.repository, nudges: recent(held?.nudges), answers: recent(held?.answers) };
  if (entry) sent[kind][key] = entry;
  else delete sent[kind][key];
  await writeJson(file, sent);
}

// Types `text`: { sent: true }, false for a refusal by hc, or null when it may have arrived.
async function type(address, text, ...options) {
  const r = await run("hc", ["send", "--json", ...options, address, "--", text], { limit: SEND_MS });
  if (r.code === 0) return { sent: true, why: null };
  return { sent: r.code === null ? null : false, why: parsed(r.stderr)?.error?.message ?? (firstLine(r.stderr) || `hc send ended with ${r.code}.`) };
}

// ---------------------------------------------------------------------------
// A question
// ---------------------------------------------------------------------------

// Why the question's box cannot be answered now, or null.
async function boxProblem(address, asked) {
  const screen = await run("hc", ["read", address, "--lines", "0"]);
  return screen.code === 0 ? boxRefusal(screen.stdout, asked) : `Its screen could not be read: ${firstLine(screen.stderr)}`;
}

// How the closed box ended (outcomeOf), waited for: Claude writes it to the transcript a moment later.
async function closedAs(file, id) {
  for (let left = 10; ; left--) {
    const outcome = outcomeOf(await entriesOf(file), id);
    if (outcome || left === 0) return outcome;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

// The session's open question as { asked, task, file }, or { why } it goes to the person.
async function readQuestion(ctx, session) {
  if (ctx.settings.questions === "off") return { why: ["Answering questions is off.", ...ctx.settings.problems].join(" ") };
  const { terminal, transcripts } = session;
  if (terminal.status?.state !== "blocked" || terminal.status.kind !== "question") return { why: "It waits on something other than a question." };
  const found = [];
  for (const file of transcripts) {
    const entries = await entriesOf(file);
    const asked = openQuestion(entries);
    if (asked) found.push({ asked, task: taskOf(entries), file });
  }
  if (found.length !== 1) return { why: "Its transcript holds no open question that can be told from another's." };
  const [{ asked, task, file }] = found;
  const why = questionRefusal(asked);
  if (why) return { asked, task, why };
  const sent = (await readJson(sentPath(ctx.appHome, ctx.repository)))?.answers?.[asked.id];
  if (sent) return { asked, task, why: `It was answered at ${sent.at}, and still waits.` };
  return { asked, task, file, why: await boxProblem(terminal.address, asked) };
}

async function question(ctx, address) {
  const session = await sessionAt(ctx, address);
  const { asked = null, task = null, why } = await readQuestion(ctx, session);
  const shown = { address, tab: session.row.tab, question: asked?.id ?? null, questions: asked?.questions ?? [] };
  return why ? { ...shown, ...toPerson(why) } : { ...shown, to: "manager", why: null, folder: session.terminal.cwd, task: task?.slice(0, TASK_MAX) ?? null };
}

// Where the settling line stands, as { from, line }. Only a file committed in the session's worktree
// counts: one nobody committed may be the session's own words, or a secret.
async function settledBy(session, task, settled) {
  const line = settled?.line;
  if (settled?.task === true) {
    if (!holdsLine(task, line)) throw new Refusal("The session's task holds no such line: nothing is sent.");
    return { from: "your task", line };
  }
  const file = String(settled?.file ?? "").replace(/\\/g, "/");
  if (!file) throw new Refusal("The answer names no file or task that settles it: nothing is sent.");
  const blob = await run("git", ["-C", session.terminal.cwd, "cat-file", "blob", `HEAD:${file}`]);
  if (blob.code !== 0) throw new Refusal(`${file} is no file committed in ${session.terminal.cwd}: nothing is sent.`);
  if (!holdsLine(blob.stdout, line)) throw new Refusal(`${file} holds no such line: nothing is sent.`);
  return { from: file, line };
}

// Closes the box with Esc, as declined, and types the answer as the next message: hc refuses to type
// into an open box. Between the two the question is gone, so a failure there is told apart.
async function answerQuestion(ctx, address, argument) {
  const spec = await given(argument);
  const session = await sessionAt(ctx, address);
  const { asked, task, file, why } = await readQuestion(ctx, session);
  if (why) return { address, answered: false, ...toPerson(why) };
  if (spec.question !== asked.id) throw new Refusal("The session asks another question by now: nothing is sent.");
  const settled = await settledBy(session, task, spec.settledBy);
  const { text, why: refused } = answerText(asked, spec.answer, settled);
  if (refused) return { address, answered: false, ...toPerson(refused) };
  const entry = { address, tab: session.row.tab, text, settledBy: settled, at: ctx.time() };
  await keep(ctx, "answers", asked.id, entry);
  // Read again right before Esc: the person may have started to answer meanwhile.
  const touched = await boxProblem(address, asked);
  if (touched) {
    await keep(ctx, "answers", asked.id, null);
    return { address, answered: false, ...toPerson(touched) };
  }
  const closed = await run("hc", ["interrupt", address, "--json"]);
  if (closed.code !== 0 || parsed(closed.stdout)?.outcome !== "stopped") {
    // Nothing was typed. A next round tries again only while the same box stands untouched.
    await keep(ctx, "answers", asked.id, null);
    return { address, answered: false, ...toPerson(`Its box did not close: ${firstLine(closed.stderr) || firstLine(closed.stdout)}`) };
  }
  const outcome = await closedAs(file, asked.id);
  if (outcome !== "declined") {
    return { address, answered: false, boxClosed: true, text, ...toPerson(outcome ? "Someone answered it at the same moment." : "Its transcript does not say how the box closed, so nothing was typed.") };
  }
  const { sent, why: failed } = await type(address, text);
  if (sent) return { address, answered: true, text, settledBy: settled };
  return { address, answered: sent, boxClosed: true, text, ...toPerson(`Its box is closed, and the answer ${sent === null ? "may not have arrived" : "was not typed"}: ${failed}`) };
}

// ---------------------------------------------------------------------------
// A nudge
// ---------------------------------------------------------------------------

const folderKey = (folder) => path.resolve(String(folder)).replace(/\\/g, "/").toLowerCase();

async function isAtGate(ctx, { terminal, transcripts }) {
  for (const file of transcripts) if (waitsAtGate(await entriesOf(file))) return true;
  const { runs } = await allRuns(ctx);
  for (const held of runs) {
    if (held.gate && !isInform(held.gate) && folderKey(held.worktree) === folderKey(terminal.cwd) && !(await isAnswered(ctx, held))) return true;
  }
  return false;
}

async function nudge(ctx, address, argument) {
  const { text } = await given(argument);
  const left = (why) => ({ address, nudged: false, why });
  if (!mayNudge(ctx.settings)) return left(["Nudging is off.", ...ctx.settings.problems].join(" "));
  const refused = nudgeRefusal(text);
  if (refused) throw new Refusal(`${refused} Nothing is sent.`);
  const session = await sessionAt(ctx, address);
  if (session.row.state !== "stuck") return left("It is not stuck.");
  const before = nudgedAt(await readJson(sentPath(ctx.appHome, ctx.repository)), session);
  if (before) return left(`It was nudged at ${before}, and did nothing since.`);
  if (await isAtGate(ctx, session)) return left("Its run waits at a gate.");
  const key = nudgeKey(session.terminal);
  const words = text.trim();
  await keep(ctx, "nudges", key, { address, tab: session.row.tab, text: words, at: ctx.time() });
  const { sent, why } = await type(address, words, "--if", "working");
  // Refused, so nothing was typed: the next round may try again.
  if (sent === false) await keep(ctx, "nudges", key, null);
  // hc may have waited for a person's draft: the spell counts from when the words arrived.
  else await keep(ctx, "nudges", key, { address, tab: session.row.tab, text: words, at: ctx.time() });
  return sent ? { address, nudged: true, text: words } : { address, nudged: sent, why };
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

const COMMANDS = { question: [question, 2], answer: [answerQuestion, 3], nudge: [nudge, 3] };

async function steer([command, repository, address, ...rest]) {
  const [work, count] = Object.hasOwn(COMMANDS, command ?? "") ? COMMANDS[command] : [];
  if (!work || rest.length !== count - 2) throw new Malformed("usage: steer.mjs question <owner/name> <address> | answer <owner/name> <address> @<file> | nudge <owner/name> <address> @<file>");
  if (!isRepository(repository)) throw new Malformed(`"${repository}" is no owner/name repository.`);
  if (!/^\w[\w./-]*$/.test(address ?? "")) throw new Malformed(`"${address ?? ""}" is no terminal's address.`);
  const home = os.homedir();
  const appHome = appHomeFrom(process.env, home);
  if (quotasFrom(await readText(quotasPath(appHome))).quotas.stopAll) return { stopAll: true };
  const settings = settingsOf(await readManagers({ read: readText, appHome }), repository);
  return work({ appHome, home, repository, settings, own: process.env.HC_TERMINAL_ID ?? null, now: Date.now(), time: () => new Date().toISOString() }, address, ...rest);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(`${JSON.stringify(await steer(process.argv.slice(2)), null, 2)}\n`);
  } catch (e) {
    const expected = e instanceof Refusal || e instanceof Malformed;
    process.stderr.write(`${expected ? e.message : e.stack}\n`);
    process.exitCode = e instanceof Malformed ? 2 : 1;
  }
}
