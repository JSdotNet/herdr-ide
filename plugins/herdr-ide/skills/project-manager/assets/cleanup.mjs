#!/usr/bin/env node
// Removes what the repository's finished sessions left on this machine, and prints JSON:
//
//   node cleanup.mjs <owner/name>
//
// A session is finished when its agent has ended and its branch's pull request is merged or closed. In
// this order go the Docker resources labelled with its worktree, the worktree, and its tab. Nothing is
// forced, and a step that fails ends that worktree's clean-up: the next round reads again what is left.
// The clone itself, another repository and a branch are never touched. Exit 0 prints what happened,
// 1 a refusal, 2 a malformed call.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { appHomeFrom } from "./agent-settings.mjs";
import { WORKTREE_LABEL, agentEnded, finishedPullRequest, ignoredFolders, isIn, labelsOf, samePlace, startedFrom, worktreesOf } from "./cleanup-rules.mjs";
import { agentSkillsOf, heldSession, inRepository, mayCleanUp, tabOf } from "./decide.mjs";
import { isRepository, runGh } from "./github-accounts.mjs";
import { Refusal, readText } from "./json-files.mjs";
import { readManagers, settingsOf } from "./manager-settings.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";
import { claudeFoldersOf, each, firstLine, folderFacts, git, missing, parsed, run, runningIn } from "./sessions.mjs";
import { skillChoicesFrom, sourcesPath } from "./sources-settings.mjs";

// Together these keep a round within the 10 minutes its caller gives it: no worktree is started on after
// the first, and none is removed after the last, since a removal cut short leaves half a worktree.
const START_MS = 120_000;
const DOCKER_MS = 60_000;
const REMOVE_MS = 270_000;
const LAST_REMOVE_MS = 270_000;

class Malformed extends Error {}
// Why one worktree stays, or stays for now.
class Left extends Error {}
const NO_TIME = "There was no time left in this round.";

const whyOf = (r) => firstLine(r.stderr) || firstLine(r.stdout) || `exit ${r.code}`;
// A file that cannot be read may hold Stop all, so nothing is removed on it.
async function stopAll(appHome) {
  const { quotas, problems } = quotasFrom(await readText(quotasPath(appHome)));
  if (quotas.stopAll) return true;
  if (problems.length) throw new Refusal(`Stop all could not be read, so nothing is removed: ${problems.join(" ")}`);
  return false;
}

// A folder as the file system names it, so that a link or a short name compares equal. One that is gone
// keeps its name.
const real = (folder) => fs.realpath(folder).catch(() => folder);

const runs = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // Anything but "no such process" may still be a Claude at work.
    return e.code !== "ESRCH";
  }
};

// ---------------------------------------------------------------------------
// What is there
// ---------------------------------------------------------------------------

// The worktrees that an ended session of the repository ran in, as [{ folder, place, clone, all, locked,
// sessions }], `place` the folder as the file system names it, with every live terminal of herdr.
async function endedWorktrees(ctx) {
  const ls = await run("hc", ["ls", "--all", "--json"]);
  const listed = ls.code === 0 ? parsed(ls.stdout)?.terminals : null;
  if (!Array.isArray(listed)) throw new Refusal(missing.has("hc") ? "hc is not installed or not on the PATH." : `hc ls failed: ${whyOf(ls)}`);
  // An address with a slash is a terminal on another machine: its folder is not one here, but it may
  // share a tab with a session, or be started by one.
  const isHere = (t) => !String(t.address).includes("/");
  const facts = await each([...new Set(listed.filter(isHere).map((t) => t.cwd).filter(Boolean))], folderFacts);
  // By origin alone: a folder's name is no proof that it is this repository's.
  const ours = new Set(facts.filter((f) => f.origin && inRepository(ctx.repository, f)).map((f) => f.cwd));
  const terminals = (await each(listed.filter((t) => t.state === "live" || (isHere(t) && ours.has(t.cwd))), async (t) => {
    const r = await run("hc", ["get", t.address, "--json"]);
    const terminal = r.code === 0 ? parsed(r.stdout) : null;
    if (!terminal && !`${r.stdout}${r.stderr}`.includes('"not_found"')) throw new Refusal(`hc get ${t.address} failed, so it is not known where every terminal works: ${whyOf(r)}`);
    return terminal && { ...terminal, places: isHere(t) ? await Promise.all([terminal.cwd, terminal.foreground?.cwd].filter(Boolean).map(real)) : [] };
  })).filter(Boolean);
  const claudes = (await runningIn(await claudeFoldersOf(ctx.appHome, ctx.home))).filter((claude) => runs(claude.pid));
  const running = await each(claudes, async (claude) => ({ ...claude, cwd: claude.cwd && await real(claude.cwd) }));
  const skills = agentSkillsOf(skillChoicesFrom(await readText(sourcesPath(ctx.appHome))));

  const found = new Map();
  for (const terminal of terminals) {
    if (!isHere(terminal) || !ours.has(terminal.cwd) || !heldSession(terminal, ctx.own, skills)) continue;
    if (!agentEnded({ ...terminal, cwd: terminal.places[0] }, running, Date.now())) continue;
    const top = await git(terminal.cwd, "rev-parse", "--show-toplevel");
    const list = await run("git", ["-C", terminal.cwd, "worktree", "list", "--porcelain"]);
    if (!top || list.code !== 0) continue;
    const all = await each(worktreesOf(list.stdout), async (w) => ({ ...w, place: await real(w.folder) }));
    const place = await real(top);
    const at = all.findIndex((w) => samePlace(w.place, place));
    // The first is the clone itself.
    if (at < 1) continue;
    const held = found.get(all[at].folder) ?? { ...all[at], clone: all[0].folder, all, sessions: [] };
    held.sessions.push(terminal);
    found.set(held.folder, held);
  }
  return { worktrees: [...found.values()], live: terminals.filter((t) => t.state === "live"), running };
}

// The worktree's finished pull request with its branch, or null while the work goes on.
async function finishedWork(ctx, { folder }) {
  const branch = await git(folder, "branch", "--show-current");
  if (!branch) return null;
  const r = await runGh(ctx.repository, ["pr", "list", "--repo", ctx.repository, "--head", branch, "--state", "all", "--limit", "100", "--json", "number,state,headRefOid,isCrossRepository"], { appHome: ctx.appHome, run });
  const listed = r.ok ? parsed(r.stdout) : null;
  if (!Array.isArray(listed)) throw new Left(`Its pull request could not be read: ${r.error ?? "gh pr list answered no JSON"}`);
  const pr = finishedPullRequest(listed);
  return pr && { branch, pr };
}

// Whether every commit of the worktree is on GitHub: in its pull request, or on a branch of origin.
async function isPushed(folder, pr) {
  const head = await git(folder, "rev-parse", "HEAD");
  if (!head) return false;
  if (head === pr.headRefOid) return true;
  if ((await run("git", ["-C", folder, "merge-base", "--is-ancestor", head, pr.headRefOid])).code === 0) return true;
  return Boolean(await git(folder, "for-each-ref", "--count=1", "--contains", head, "--format=%(refname)", "refs/remotes/origin"));
}

// Whether a repository of its own lies in one of the folders git ignores. `git worktree remove` would
// take it along unseen. Only the upper levels are looked at, where a person or a tool clones one.
async function holdsRepository(folder, depth = 3) {
  // A folder that cannot be listed holds none that is known.
  const entries = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
  if (entries.some((e) => e.name === ".git")) return true;
  if (depth === 0) return false;
  for (const e of entries) if (e.isDirectory() && e.name !== "node_modules" && await holdsRepository(path.join(folder, e.name), depth - 1)) return true;
  return false;
}

// Throws Left when something in the worktree would be lost or disturbed.
async function mustBeFree({ folder, place, all, locked, sessions }, { live, running }, pr) {
  const own = sessions.map((s) => s.address);
  const other = live.find((t) => !own.includes(t.address) && t.places.some((p) => isIn(place, p)));
  if (other) throw new Left(`Another terminal works in it: ${tabOf(other)} (${other.address}).`);
  // Windows lets nobody delete a folder a shell stands in, and git would stop halfway.
  if (process.platform === "win32" && sessions.some((s) => s.state === "live" && s.places.some((p) => isIn(place, p) && !samePlace(place, p)))) {
    throw new Left("Its terminal stands in a folder below the worktree's own.");
  }
  const child = startedFrom(own, live)[0];
  if (child) throw new Left(`A terminal it started still runs: ${tabOf(child)} (${child.address}).`);
  if (running.some((claude) => isIn(place, claude.cwd))) throw new Left("A Claude still runs in it.");
  if (locked) throw new Left("Its worktree is locked.");
  // One that git ignores would go with this one, whatever it holds.
  const inner = all.find((w) => !samePlace(w.place, place) && isIn(place, w.place));
  if (inner) throw new Left(`Another worktree lies in it: ${inner.folder}.`);
  const status = await run("git", ["--no-optional-locks", "-C", folder, "status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none"]);
  if (status.code !== 0) throw new Left(`Its changes could not be read: ${whyOf(status)}`);
  if (status.stdout.trim()) throw new Left("It holds uncommitted work.");
  const ignored = await run("git", ["--no-optional-locks", "-C", folder, "status", "--porcelain", "--ignored", "-z"]);
  if (ignored.code !== 0) throw new Left(`Its ignored folders could not be read: ${whyOf(ignored)}`);
  for (const name of ignoredFolders(ignored.stdout)) {
    if (await holdsRepository(path.join(folder, name))) throw new Left(`An ignored folder holds a repository of its own: ${name}.`);
  }
  if (!await isPushed(folder, pr)) throw new Left("It holds unpushed commits.");
}

// ---------------------------------------------------------------------------
// What goes
// ---------------------------------------------------------------------------

const LISTS = {
  containers: ["ps", "-a", "--no-trunc", "{{.ID}}"],
  volumes: ["volume", "ls", "{{.Name}}"],
  networks: ["network", "ls", "--no-trunc", "{{.ID}}"],
};

async function labelled(kind, { folder, place }) {
  const [id, ...command] = [LISTS[kind].at(-1), ...LISTS[kind].slice(0, -1)];
  const r = await run("docker", [...command, "--filter", `label=${WORKTREE_LABEL}`, "--format", `${id}\t{{.Label "${WORKTREE_LABEL}"}}`]);
  if (missing.has("docker")) return [];
  if (r.code !== 0) throw new Left(`Its Docker resources could not be read: ${whyOf(r)}`);
  // Compared here and not by Docker: a tool may have written the folder with either slash, or by a link.
  const all = await each(labelsOf(r.stdout), async ({ id, label }) => ({ id, label, real: await real(label) }));
  return all.filter((one) => samePlace(one.label, folder) || samePlace(one.real, place)).map((one) => one.id);
}

// Removes the worktree's Docker resources; answers how many of each went.
async function removeDocker(worktree) {
  const [containers, volumes, networks] = await Promise.all(Object.keys(LISTS).map((kind) => labelled(kind, worktree)));
  const docker = async (...args) => {
    const r = await run("docker", args, { limit: DOCKER_MS });
    if (r.code !== 0) throw new Left(`docker ${args.slice(0, 2).join(" ")} failed: ${whyOf(r)}`);
  };
  if (containers.length) {
    await docker("stop", ...containers);
    // One started with --rm is gone once it stops.
    const stopped = await labelled("containers", worktree);
    // -v takes the volumes without a name, which no other container can use.
    if (stopped.length) await docker("rm", "-v", ...stopped);
  }
  if (volumes.length) await docker("volume", "rm", ...volumes);
  if (networks.length) await docker("network", "rm", ...networks);
  return { containers: containers.length, volumes: volumes.length, networks: networks.length };
}

async function removeWorktree({ folder, clone }) {
  const r = await run("git", ["-C", clone, "worktree", "remove", folder], { limit: REMOVE_MS });
  if (r.code === 0) return;
  // On Windows the tab's own shell holds the folder: git then removes all that is in it, and fails.
  const list = await run("git", ["-C", clone, "worktree", "list", "--porcelain"]);
  if (list.code !== 0 || worktreesOf(list.stdout).some((w) => samePlace(w.folder, folder))) throw new Left(`git worktree remove failed: ${whyOf(r)}`);
}

// The herdr-app command that closes each session's tab, or its terminal alone when others share the tab.
function closings(sessions, live) {
  const own = sessions.map((s) => s.address);
  const out = new Map();
  for (const { address, state, labels } of sessions) {
    const tab = labels?.["herdr.tab"];
    const shared = !tab || live.some((t) => t.labels?.["herdr.tab"] === tab && !own.includes(t.address));
    if (!shared) out.set(tab, { command: "tab.close", args: { id: tab, confirmed: true }, live: state === "live" || Boolean(out.get(tab)?.live) });
    else if (state === "live") out.set(address, { command: "terminal.kill", args: { terminal: address }, live: true });
  }
  return [...out.values()];
}

// Closes the tabs; answers what did not close.
async function closeTabs(steps) {
  const failed = [];
  for (const { command, args, live } of steps) {
    const r = await run("herdr-app", ["do", command, JSON.stringify(args)]);
    // The tab of a terminal that had already finished may be closed long ago.
    if (r.code !== 0 && live) failed.push(`Its tab did not close: ${whyOf(r)}`);
  }
  return failed;
}

// Removes the empty folder git could not, now that no shell holds it; answers why it stays, or null.
async function removeEmpty(folder) {
  for (let left = 15; ; left--) {
    try {
      await fs.rmdir(folder);
      return null;
    } catch (e) {
      if (e.code === "ENOENT") return null;
      if (left === 0 || ["ENOTEMPTY", "EEXIST"].includes(e.code)) return `Its folder is no worktree any more, but could not be removed: ${e.code}.`;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

// The worktree and every live terminal, read afresh, once nothing in it would be lost or disturbed;
// null when its session works again.
async function freeWorktree(ctx, folder, pr) {
  const there = await endedWorktrees(ctx);
  const worktree = there.worktrees.find((w) => samePlace(w.folder, folder));
  if (!worktree) return null;
  await mustBeFree(worktree, there, pr);
  return { worktree, live: there.live };
}

async function cleanUp(ctx, { folder }) {
  const work = await finishedWork(ctx, { folder });
  if (!work) return null;
  const found = await freeWorktree(ctx, folder, work.pr);
  if (!found) return null;
  if (closings(found.worktree.sessions, found.live).some((s) => s.live)) {
    // Once the worktree is gone, nothing leads a later round to its tab.
    const window = await run("herdr-app", ["ls"]);
    if (window.code !== 0) throw new Left(`Its tab cannot be closed now: ${whyOf(window)}`);
  }
  const docker = await removeDocker(found.worktree);
  // Read again: Docker takes its time, and the person may have resumed the session meanwhile.
  const free = await freeWorktree(ctx, folder, work.pr);
  if (!free) throw new Left("Its session works again.");
  if (await stopAll(ctx.appHome)) throw new Left("Stop all came on.");
  if (Date.now() - ctx.started > LAST_REMOVE_MS) throw new Left(NO_TIME);
  await removeWorktree(free.worktree);
  const failed = await closeTabs(closings(free.worktree.sessions, free.live));
  const stays = await removeEmpty(folder);
  return { branch: work.branch, pullRequest: work.pr.number, state: work.pr.state.toLowerCase(), ...docker, left: [...failed, stays].filter(Boolean) };
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

async function cleanup([repository, ...rest]) {
  if (rest.length || !isRepository(repository)) throw new Malformed("usage: cleanup.mjs <owner/name>");
  const home = os.homedir();
  const appHome = appHomeFrom(process.env, home);
  if (await stopAll(appHome)) return { stopAll: true };
  const settings = settingsOf(await readManagers({ read: readText, appHome }), repository);
  const out = { repository, cleanup: mayCleanUp(settings) ? "on" : "off", removed: [], skipped: [], problems: settings.problems };
  if (out.cleanup === "off") return out;
  const ctx = { repository, appHome, home, own: process.env.HC_TERMINAL_ID ?? null, started: Date.now() };
  for (const worktree of (await endedWorktrees(ctx)).worktrees) {
    const named = { worktree: worktree.folder, tab: tabOf(worktree.sessions[0]) };
    if (await stopAll(appHome)) return { ...out, stopAll: true };
    try {
      if (Date.now() - ctx.started > START_MS) throw new Left(NO_TIME);
      const removed = await cleanUp(ctx, worktree);
      if (removed) out.removed.push({ ...named, ...removed });
    } catch (e) {
      // A refusal here must not hide what this round already removed.
      if (!(e instanceof Left) && !(e instanceof Refusal)) throw e;
      out.skipped.push({ ...named, why: e.message });
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(`${JSON.stringify(await cleanup(process.argv.slice(2)), null, 2)}\n`);
  } catch (e) {
    const expected = e instanceof Refusal || e instanceof Malformed;
    process.stderr.write(`${expected ? e.message : e.stack}\n`);
    process.exitCode = e instanceof Malformed ? 2 : 1;
  }
}
