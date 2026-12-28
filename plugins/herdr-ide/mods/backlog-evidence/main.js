// The Evidence tab of the tool panes (layouts/backlog.json): the files the followed session's runs
// left under its worktree's `.evidence/`, by what they say rather than where they are — a line saying
// how much needs a look, then what failed or is unproven, pictures to judge, runs that failed on
// purpose, what passed, and the rest (./findings.js) — with a preview of the one picked:
// - an image, drawn at the pane's width, from a copy under the app's data/ (GPUI's image() loads
//   from the application's own folder, as backlog-artifacts' stills do);
// - a result's counts and what failed, then its text; a trace's changed rules alone;
// - a publish run's manifest: its branch, commit, time and depth, and each item's claim and outcome;
// - Markdown and text, a large file in part;
// - every file: Open, with the desktop's own opener, and Copy path.
// With no `.evidence/` files it falls back to the session branch's `evidence/<branch-slug>` on
// origin (.agents/skills/publish-evidence.md): the run folder for HEAD's commit, else the newest,
// read with git alone; a branch on origin not fetched yet is fetched only when the person clicks
// Fetch. Never evidence/main, the nightly's.
//
// It follows the session picked in the menu (`backlog.selectedSession`), else the focused tab's
// agent, in the checkout that session works in now, found as backlog-changes finds it. Everything it
// reads in the worktree goes through `exec` — herdr limits fs/promises to its read roots, and a
// worktree is often outside home — and nothing it runs writes the checkout but Fetch. ./evidence.js
// and ./findings.js hold the logic; their .test.mjs files hold that.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { readFile, readdir, exists, mkdir, unlink, rmdir } from "fs/promises";
import os from "os";
import { agents, appHome, checking, exec, focused, home, notify, panes, setShared, settings, shared, terminals, theme, window as app, readTextFile } from "herdr";
import {
  SELECTED, MANAGER_NOTE, NO_SESSION, MANIFEST_CAP, branchSlug, evidenceRunFolder, fetchArgs, followedSession,
  fromHex, hasContent, imageSize, latestCwd, listedName, lsRemoteArgs, lsTreeFiles, manifestView, previewKindOf,
  runFolderOf, sessionCwd, sourceLabel, worktreeOf,
} from "./evidence.js";
import { canOpen, openCommand } from "./open-file.js";
import {
  FACTS_CAP, UNREAD, describe, excerptNote, excerptRange, excerptText, fileFacts, headline, mayHoldResult, ruleWords, sectionsOf, stateOf,
  unnamedNote,
} from "./findings.js";
import { CONTENT, TOOLS_STARTED, currentReports, reported } from "./tool-tabs.js";
import { button as buttonStyle, design, fonts, message, palette } from "./backlog-theme.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-evidence", { appHome, checking, exec, readTextFile });

const CLAUDE = () => `${home()}/.claude`;
// How often the followed session's evidence is looked at; an idle session's every IDLE_MS. The
// folders' signature is taken each look; the files are listed again only when it moved, or every
// RELIST_MS, since a file rewritten in place moves no folder.
const TICK_MS = 2_000;
const IDLE_MS = 15_000;
const RELIST_MS = 30_000;
// The session's checkout is looked for again this often (it moves into a flow's worktree).
const LOCATE_MS = 15_000;
// The evidence branch is looked at again this often; origin asked about it this often.
const BRANCH_MS = 60_000;
const REMOTE_MS = 300_000;
// The listing's bounds: files, folder depth below .evidence/.
const MAX_FILES = 2_000;
const MAX_DEPTH = 6;
// How much of a transcript's end is read for its latest cwd.
const TAIL = 256 * 1024;
// The first bytes of an image read back for its size.
const HEAD_BYTES = 256 * 1024;
const EXEC_MS = 20_000;
const NETWORK_MS = 30_000;
const COPIES = "data/backlog-evidence";
// A manifest's items drawn in its own preview; each file shows its own items beside it.
const MANIFEST_ROWS = 200;
// One read of results takes files up to this many characters of paths, so the helper stays under
// Windows' 32,767-character command line, and up to this many bytes, so it answers in time.
const FACTS_PATHS = 8_000;
const FACTS_BYTES = 64 * 1024 * 1024;
const LONE_FAILURES = 3;
// A read writes nothing under .git (backlog-changes' READ).
const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false"];

// The helper node runs for every read in the worktree, one operation per call; argv is the op, then
// its arguments. Each answers JSON, `null` when the path cannot be read.
// - list dir max depth: { files: [{ path, size, mtime }], more } relative to dir, by ./evidence.js
//   listedName (its source run here, so the listing and groupsOf keep one rule)
// - sig dir depth: every listed folder's mtime, joined — a file added or removed moves its folder's
// - text file cap: the file as a string, null past cap
// - copy file dest head: copies file to dest, answers the hex of its first `head` bytes
// - blob cwd spec dest head: `git cat-file blob spec` in cwd into dest, the same answer
// - part file start length, partblob cwd spec start length: those bytes of the file as a string
// - facts root path…, factsblob cwd commit path…: each file's result (./findings.js fileFacts, its
//   source run here), in order; `false` for one that could not be read
const HELPER = [
  `const facts=(${fileFacts.toString()});`,
  `const listed=(${listedName.toString()});`,
  "const fs=require('fs'),p=require('path'),cp=require('child_process');const a=process.argv.slice(1);const out=(v)=>process.stdout.write(JSON.stringify(v));",
  "const hex=(f,n)=>{const fd=fs.openSync(f,'r');try{const b=Buffer.alloc(n);return b.subarray(0,fs.readSync(fd,b,0,n,0)).toString('hex')}finally{fs.closeSync(fd)}};",
  "const op=a[0];const run=()=>{try{",
  "if(op==='list'){const root=a[1],max=+a[2],depth=+a[3];if(!fs.existsSync(root)){out(null);return}const files=[];let more=false;",
  "const walk=(d,rel,lvl)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;",
  "if(!listed(r,e.isDirectory()))continue;",
  "if(e.isDirectory()){if(lvl<depth)walk(p.join(d,e.name),r,lvl+1);else more=true}else if(e.isFile()){if(files.length>=max){more=true;return}const s=fs.statSync(p.join(d,e.name));files.push({path:r,size:s.size,mtime:s.mtimeMs})}}};",
  "walk(root,'',0);out({files,more});return}",
  "if(op==='sig'){const root=a[1],depth=+a[2];if(!fs.existsSync(root)){out(null);return}const parts=[];",
  "const walk=(d,rel,lvl)=>{parts.push(fs.statSync(d).mtimeMs);if(lvl>=depth)return;for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory()&&listed(r,true))walk(p.join(d,e.name),r,lvl+1)}};",
  "walk(root,'',0);out(parts.join(','));return}",
  "if(op==='text'){const s=fs.statSync(a[1]);if(s.size>+a[2]){out(null);return}out(fs.readFileSync(a[1],'utf8'));return}",
  "if(op==='copy'){fs.mkdirSync(p.dirname(a[2]),{recursive:true});fs.copyFileSync(a[1],a[2]);out(hex(a[2],+a[3]));return}",
  "if(op==='blob'){const b=cp.execFileSync('git',['--no-optional-locks','cat-file','blob',a[2]],{cwd:a[1],maxBuffer:64*1024*1024});",
  "fs.mkdirSync(p.dirname(a[3]),{recursive:true});fs.writeFileSync(a[3],b);out(hex(a[3],+a[4]));return}",
  "const show=(spec,cwd)=>cp.execFileSync('git',['--no-optional-locks','cat-file','blob',spec],{cwd,maxBuffer:128*1024*1024,stdio:['ignore','pipe','ignore']});",
  // Windows PowerShell writes a redirected log as UTF-16, told by its first two bytes; a part of one
  // starts on an even byte.
  "const wide=(b)=>b[0]===255&&b[1]===254;const dec=(b,w)=>b.toString(w?'utf16le':'utf8').replace(/^\\uFEFF/,'');",
  "if(op==='part'){const fd=fs.openSync(a[1],'r');try{const at=(n,i)=>{const b=Buffer.alloc(n);return b.subarray(0,fs.readSync(fd,b,0,n,i))};const w=wide(at(2,0));out(dec(at(+a[3],w?a[2]&~1:+a[2]),w))}finally{fs.closeSync(fd)}return}",
  "if(op==='partblob'){const b=show(a[2],a[1]),w=wide(b),i=w?a[3]&~1:+a[3];out(dec(b.subarray(i,i+ +a[4]),w));return}",
  "const each=(paths,read)=>out(paths.map((f)=>{try{const b=read(f);return facts(f,dec(b,wide(b)))}catch{return false}}));",
  "if(op==='facts'){each(a.slice(2),(f)=>fs.readFileSync(p.join(a[1],f)));return}",
  "if(op==='factsblob'){each(a.slice(3),(f)=>show(a[2]+':'+f,a[1]));return}",
  "out(null)}catch{out(null)}};run();",
].join("");

const failure = (e) => String(e?.message ?? e);
const slash = (path) => String(path).replace(/\\/g, "/");
const base = (path) => path.slice(path.lastIndexOf("/") + 1);
// A name safe as a file name on every desktop.
const safeName = (name) => String(name).replace(/[^\w.-]+/g, "_").slice(-120) || "file";

// UTF-8 bytes as a string (herdr's Buffer can't decode, and there's no TextDecoder).
function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  try { return decodeURIComponent(escape(bin)); } catch { return ""; }
}

async function helper(...args) {
  let r;
  try { r = await exec("node", ["-e", HELPER, ...args.map(String)], { timeout: EXEC_MS }); } catch { return null; }
  if (!r || r.code !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

const git = (root, args, timeout = EXEC_MS) => exec("git", [...READ, ...args], { cwd: root, timeout }).catch(() => ({ code: -1, stdout: "", stderr: "" }));

// Copies an earlier run left behind — herdr quit, crashed or reloaded the mod — on the first start,
// none being shown yet; as backlog-artifacts' sweepStills.
let copies = 0;
const copiesRoot = () => `${slash(appHome())}/${COPIES}`;
async function sweepCopies() {
  const root = copiesRoot();
  for (const name of await readdir(root).catch(() => [])) await dropCopy({ dir: `${root}/${name}` });
}
// A copy's folder holds its one file; herdr's fs/promises has no recursive rm.
async function dropCopy(copy) {
  if (!copy?.dir) return;
  for (const name of await readdir(copy.dir).catch(() => [])) await unlink(`${copy.dir}/${name}`).catch(() => {});
  await rmdir(copy.dir).catch(() => {});
}
// A new folder of its own per copy, so GPUI never shows an earlier texture from the same path.
async function newCopyFolder(kind) {
  const dir = `${copiesRoot()}/${kind}-${Date.now().toString(36)}-${++copies}`;
  await mkdir(dir, { recursive: true });
  return dir;
}

export default class Evidence extends View {
  init(_props, cx) {
    // The session followed and what is known of it — see follow().
    this.shown = null;
    this.picked = null; // the path of the file shown
    // path → { key, busy, error, image?: { dir, asset, width, height }, text?, manifest? }
    this.previews = new Map();
    // path → { key, facts }: the result each file holds (./findings.js fileFacts), kept while a
    // rewritten file is read anew.
    this.facts = new Map();
    this.reading = false; // one read of results at a time
    this.auto = null; // the path shown while none is picked
    this.folds = new Map(); // section → whether the person folded it
    // run folder → manifestView, for the claims shown against each file; read once per listing.
    this.manifests = new Map();
    this.manifestsRead = false;
    // commit:path → the copy Open wrote of an evidence branch's file, dropped with the previews.
    this.opened = new Map();
    this.problem = null;
    this.busy = false;
    this.loading = false; // one preview read or copy at a time
    this.fetching = false;
    this.width = 400;
    if (checking()) return;
    sweepCopies();
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  tick(cx) {
    if (this.busy || app()?.visible === false) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
      } catch (e) {
        unexpected("refresh", e);
        this.problem = failure(e);
        cx.notify();
      } finally {
        this.busy = false;
      }
      this.report();
      this.ensureFacts(cx);
      this.ensurePreview(cx);
    });
  }

  // Answers whether anything shown changed.
  async refresh() {
    const rows = terminals();
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    // With nothing picked and no agent focused — this pane has the focus — the session shown stays.
    const kept = this.shown?.address && rows.some((t) => t.address === this.shown.address) ? this.shown.address : null;
    const session = followedSession(shared(SELECTED), agent ?? kept, panes(), rows);
    if (!session) {
      const had = this.shown !== null;
      this.forget();
      return had;
    }
    let changed = false;
    if (this.shown?.address !== session.terminal) {
      this.forget();
      this.shown = {
        address: session.terminal, manager: session.manager, root: null, checkout: null, locatedAt: 0, read: false,
        files: [], more: false, source: null, sig: null, listedAt: 0, lookedAt: 0, stamp: null,
        branch: null, branchAt: 0, remote: null, remoteAt: 0,
      };
      changed = true;
    }
    const s = this.shown;
    s.manager = session.manager;
    if (s.manager) { s.read = true; return changed; }
    if (!s.root || Date.now() - s.locatedAt > LOCATE_MS) changed = (await this.locate(s, session)) || changed;
    // No checkout to read: the tab has nothing, and says why (locate()'s problem).
    if (!s.root) { s.read = true; return changed; }
    // An idle session whose herdr state has not changed is looked at only every IDLE_MS.
    const status = agents().find((a) => a.address === s.address);
    const stamp = `${status?.status ?? "?"}:${status?.since ?? ""}`;
    const now = Date.now();
    if (s.read && status?.status !== "working" && stamp === s.stamp && now - s.lookedAt < IDLE_MS) return changed;
    s.stamp = stamp;
    s.lookedAt = now;
    changed = (await this.readLocal(s, now)) || changed;
    if (!s.files.length || s.source?.kind === "branch") changed = (await this.readBranch(s, now)) || changed;
    s.read = true;
    return changed;
  }

  // The session's checkout now: the git top level of its current folder. Answers whether it moved.
  async locate(s, session) {
    s.locatedAt = Date.now();
    const id = session.claudeSession;
    const folder = worktreeOf({ transcriptCwd: await this.transcriptCwd(id), sessionCwd: await this.sessionFileCwd(id), paneCwd: session.cwd });
    const top = folder ? await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, timeout: EXEC_MS }).catch(() => null) : null;
    const root = top?.code === 0 ? slash(top.stdout.trim()) : null;
    const checkout = folder ? root !== null : null;
    if (root === s.root && checkout === s.checkout) return false;
    // Another checkout: what was listed for the last one goes.
    this.dropPreviews();
    Object.assign(s, { root, checkout, files: [], source: null, sig: null, listedAt: 0, branch: null, branchAt: 0, remote: null, remoteAt: 0 });
    this.problem = folder ? (root ? null : "This session's folder is not a git checkout.") : "This session's folder is not known yet.";
    return true;
  }

  // Lists the worktree's .evidence/ when its folders' signature moved, or every RELIST_MS.
  async readLocal(s, now) {
    const dir = `${s.root}/.evidence`;
    const sig = await helper("sig", dir, MAX_DEPTH);
    if (sig === s.sig && now - s.listedAt < RELIST_MS) return false;
    s.sig = sig;
    s.listedAt = now;
    const listed = sig === null ? null : await helper("list", dir, MAX_FILES, MAX_DEPTH);
    const files = listed?.files ?? [];
    if (!files.length) {
      if (s.source?.kind !== "local") return false;
      s.source = null;
      s.files = [];
      this.dropPreviews();
      return true;
    }
    const before = s.source?.kind === "local" ? JSON.stringify(s.files) : null;
    // The worktree's own files win over the evidence branch's the moment it has some.
    if (s.source?.kind === "branch") this.dropPreviews();
    s.source = { kind: "local", root: s.root };
    s.files = files;
    s.more = Boolean(listed.more);
    if (before === JSON.stringify(files)) return false;
    // A file whose size or time moved is previewed anew; the manifests are read again.
    this.clearManifests();
    return true;
  }

  // The evidence branch, when the worktree lists nothing: evidence/<slug> of the checked-out branch,
  // read from origin's tracking ref when it is here, else only asked about on origin. Every
  // BRANCH_MS; origin every REMOTE_MS.
  async readBranch(s, now) {
    if (now - s.branchAt < BRANCH_MS) return false;
    s.branchAt = now;
    const root = s.root;
    const [head, short] = await Promise.all([git(root, ["symbolic-ref", "-q", "--short", "HEAD"]), git(root, ["rev-parse", "--short", "HEAD"])]);
    const slug = head.code === 0 ? branchSlug(head.stdout.trim()) : null;
    // A branch's evidence, never the default branch's nightly run.
    const branch = slug && slug !== "main" && slug !== "master" ? slug : null;
    if (branch !== s.branch) Object.assign(s, { branch, remote: null, remoteAt: 0 });
    if (!branch) return this.clearBranch(s);
    const ref = `refs/remotes/origin/evidence/${branch}`;
    const tip = await git(root, ["rev-parse", "-q", "--verify", "--end-of-options", `${ref}^{commit}`]);
    if (tip.code !== 0) {
      if (now - s.remoteAt > REMOTE_MS) {
        s.remoteAt = now;
        // Never prompts (./evidence.js lsRemoteArgs); an origin that wants a credential is read as none.
        const remote = await git(root, lsRemoteArgs(branch), NETWORK_MS);
        s.remote = remote.code === 0 && remote.stdout.trim().length > 0;
      }
      return this.clearBranch(s) || true;
    }
    s.remote = false;
    const commit = tip.stdout.trim();
    if (s.source?.kind === "branch" && s.source.commit === commit && s.source.head === short.stdout.trim()) return false;
    const [log, time] = await Promise.all([
      git(root, ["log", "-z", "--format=", "--name-only", "-n", "100", commit]),
      git(root, ["log", "-1", "--format=%ct", commit]),
    ]);
    const folder = evidenceRunFolder(log.stdout.split(/[\0\n]/).map((l) => l.trim()).filter(Boolean), short.code === 0 ? short.stdout.trim() : null);
    if (!folder) return this.clearBranch(s);
    const tree = await git(root, ["ls-tree", "-r", "-l", "-z", commit, "--", `${folder}/`]);
    const all = lsTreeFiles(tree.stdout, (Number(time.stdout.trim()) || 0) * 1000);
    const files = all.slice(0, MAX_FILES);
    this.dropPreviews();
    this.clearManifests();
    s.source = { kind: "branch", slug: branch, ref, commit, folder, head: short.stdout.trim() };
    s.files = files;
    s.more = all.length > files.length;
    return true;
  }

  clearBranch(s) {
    if (s.source?.kind !== "branch") return false;
    s.source = null;
    s.files = [];
    this.dropPreviews();
    return true;
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js), by ./evidence.js hasContent; unknown until first read.
  report() {
    const s = this.shown;
    if (!s) return;
    const has = s.read || s.manager || s.checkout === false
      ? hasContent({ files: s.files, manager: s.manager, checkout: s.checkout, remote: s.remote === true })
      : null;
    const next = reported(currentReports(shared(CONTENT), shared(TOOLS_STARTED)), "evidence", s.address, has);
    if (next) setShared(CONTENT, next);
  }

  // Leaves the session shown: its copies are deleted.
  forget() {
    this.dropPreviews();
    this.clearManifests();
    this.folds.clear();
    this.shown = null;
    this.problem = null;
  }

  dropPreviews() {
    for (const p of this.previews.values()) dropCopy(p.image);
    this.previews.clear();
    // A copy the desktop's app still holds open stays, until the next start's sweep.
    for (const pending of this.opened.values()) pending.then(dropCopy, () => {});
    this.opened.clear();
    this.picked = null;
    this.auto = null;
    this.facts.clear();
  }

  clearManifests() {
    this.manifests.clear();
    this.manifestsRead = false;
  }

  // ---- reading one file

  // A file's key for its preview: its source, path, size and time, so a rewritten file is read anew.
  keyOf(f) {
    const src = this.shown?.source;
    return `${src?.kind === "branch" ? src.commit : "local"}:${f.path}:${f.size}:${f.mtime}`;
  }

  absolute(f) {
    return `${this.shown.source.root}/.evidence/${f.path}`;
  }

  // ---- the results the files hold

  factsOf(f) {
    return this.facts.get(f.path)?.facts ?? null;
  }

  // The files whose result is not read yet, or was read for an older version of them.
  unreadFiles() {
    return (this.shown?.files ?? []).filter((f) => mayHoldResult(f.path) && this.facts.get(f.path)?.key !== this.keyOf(f));
  }

  // Reads them beside the files, a batch at a time, the tab drawn again after each.
  ensureFacts(cx) {
    if (this.reading || !this.unreadFiles().length) return;
    this.reading = true;
    // Files of a batch that failed as a whole, read again one by one; after LONE_FAILURES in a row
    // the rest of them are unread too, so a helper that hangs does not hold the tab for long.
    const alone = new Set();
    let failures = 0;
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          const source = this.shown?.source;
          const batch = [];
          let chars = 0, bytes = 0;
          for (const f of this.unreadFiles()) {
            if (f.size > FACTS_CAP || (alone.has(f.path) && failures >= LONE_FAILURES)) { this.facts.set(f.path, { key: this.keyOf(f), facts: UNREAD }); continue; }
            if (batch.length && (alone.has(batch[0].path) || alone.has(f.path) || chars + f.path.length > FACTS_PATHS || bytes + f.size > FACTS_BYTES)) break;
            batch.push({ path: f.path, key: this.keyOf(f) });
            chars += f.path.length + 3;
            bytes += f.size;
          }
          if (!source || !batch.length) break;
          const paths = batch.map((f) => f.path);
          const read = source.kind === "local"
            ? await helper("facts", `${source.root}/.evidence`, ...paths)
            : await helper("factsblob", this.shown.root, source.commit, ...paths);
          // The tab moved on to another source while it was read: those results are not its files'.
          const now = this.shown?.source;
          if (now?.kind !== source.kind || now.root !== source.root || now.commit !== source.commit) continue;
          if (!read && batch.length > 1) { for (const path of paths) alone.add(path); continue; }
          failures = read ? 0 : failures + 1;
          batch.forEach(({ path, key }, i) => this.facts.set(path, { key, facts: !read || read[i] === false ? UNREAD : read[i] }));
          cx.notify();
        }
      } finally {
        this.reading = false;
        this.ensurePreview(cx);
        cx.notify();
      }
    });
  }

  // A file's text: from the worktree through the helper, from the branch through git; null past `cap`.
  async readText(f, cap) {
    const src = this.shown.source;
    if (src.kind === "local") return helper("text", this.absolute(f), cap);
    if (f.size > cap) return null;
    const r = await git(this.shown.root, ["cat-file", "blob", `${src.commit}:${f.path}`]);
    return r.code === 0 ? r.stdout : null;
  }

  // A file's copy under the app's data/: { dir, path, hex } — for image() to load and for Open on
  // an evidence branch's file, which has no path of its own on disk.
  async copyOf(f, kind) {
    const src = this.shown.source;
    const dir = await newCopyFolder(kind);
    const dest = `${dir}/${safeName(base(f.path))}`;
    const hex = src.kind === "local"
      ? await helper("copy", this.absolute(f), dest, HEAD_BYTES)
      : await helper("blob", this.shown.root, `${src.commit}:${f.path}`, dest, HEAD_BYTES);
    if (hex === null) { await dropCopy({ dir }); throw new Error("The file could not be read."); }
    return { dir, path: dest, hex };
  }

  // The run folders' manifests, read once per listing, for the claims each file is shown with.
  async ensureManifests() {
    const s = this.shown;
    if (!s?.source || this.manifestsRead) return;
    const source = s.source;
    for (const f of s.files) {
      if (previewKindOf(f.path, f.size) !== "manifest") continue;
      const run = runFolderOf(f.path);
      if (!run || this.manifests.has(run.folder)) continue;
      this.manifests.set(run.folder, manifestView(await this.readText(f, MANIFEST_CAP).catch(() => null)));
    }
    // Read for this listing only: another one since cleared the map and started over.
    if (this.shown === s && s.source === source) this.manifestsRead = true;
  }

  // The manifest items that name a file: its run folder's manifest's items for its path inside it.
  claimsOf(f) {
    const run = runFolderOf(f.path);
    return run ? this.manifests.get(run.folder)?.byPath?.[run.rest] ?? [] : [];
  }

  // The part of a text file its preview shows (./findings.js excerptRange).
  async readPart(f) {
    const src = this.shown.source;
    const { start, length, shown } = excerptRange(f.path, f.size);
    const raw = src.kind === "local"
      ? await helper("part", this.absolute(f), start, length)
      : await helper("partblob", this.shown.root, `${src.commit}:${f.path}`, start, length);
    return raw === null ? null : excerptText(raw, shown);
  }

  // Reads the preview of the file shown when it is missing or for an older version of the file.
  ensurePreview(cx) {
    const f = this.current();
    if (!f || this.loading) return;
    const key = this.keyOf(f);
    const had = this.previews.get(f.path);
    const manifestsDue = !this.manifestsRead && this.shown?.files.some((x) => previewKindOf(x.path, x.size) === "manifest");
    if (had?.key === key && !manifestsDue) return;
    this.loading = true;
    const entry = had?.key === key ? had : { key, busy: true, error: null };
    if (entry !== had) {
      dropCopy(had?.image);
      this.previews.set(f.path, entry);
      cx.notify();
    }
    const kind = previewKindOf(f.path, f.size);
    cx.spawn(async (cx) => {
      try {
        await this.ensureManifests();
        if (entry.busy) {
          if (kind === "image") {
            const copy = await this.copyOf(f, "img");
            const size = imageSize(fromHex(copy.hex));
            if (!size) { await dropCopy(copy); throw new Error("Not an image this tab can size."); }
            if (this.previews.get(f.path) !== entry) { await dropCopy(copy); return; }
            entry.image = { dir: copy.dir, asset: `${COPIES}/${copy.dir.slice(copiesRoot().length + 1)}/${base(copy.path)}`, ...size };
          } else if (kind === "manifest") {
            // Its run's manifest, read and parsed once by ensureManifests.
            entry.manifest = this.manifests.get(runFolderOf(f.path)?.folder) ?? manifestView(await this.readText(f, MANIFEST_CAP));
          } else if (kind === "markdown" || kind === "text") {
            const text = await this.readPart(f);
            if (text === null) throw new Error("The file could not be read.");
            entry.text = text;
          }
        }
      } catch (e) {
        unexpected("read file", e);
        entry.error = failure(e);
      } finally {
        entry.busy = false;
        this.loading = false;
        cx.notify();
      }
    });
  }

  // ---- actions

  // Opens the file with the desktop's default app. herdr's open_url takes only web links, so the
  // platform's opener runs (./open-file.js openCommand); a file on the evidence branch is written to a
  // copy first, one per commit and path. A kind the desktop would run rather than show (canOpen) is
  // never handed to it. Where it is refused, Copy path is offered.
  open(f, cx) {
    const s = this.shown;
    if (!canOpen(f.path)) {
      notify({ title: "Not opened", body: `${base(f.path)} is not a kind of evidence this tab opens, as it could run. Use Copy path instead.`, level: "warning" });
      return;
    }
    cx.spawn(async () => {
      try {
        const path = s.source.kind === "local" ? this.absolute(f) : await this.openCopy(s, f);
        const opener = openCommand(os.platform(), path);
        if (!opener) throw new Error("Not a kind of evidence this tab opens.");
        const { command, args } = opener;
        const r = await exec(command, args, { timeout: EXEC_MS });
        // Explorer answers 1 whether or not it opened the file: only cmd and the others are believed.
        if (r.code !== 0 && command !== "explorer.exe") throw new Error(String(r.stderr || `exit ${r.code}`).trim().slice(0, 200));
      } catch (e) {
        unexpected("open file", e);
        notify({ title: "The file could not be opened", body: `${failure(e)} · Use Copy path instead.`, level: "warning" });
      }
    });
  }

  // The copy Open hands the desktop for an evidence branch's file, written once per commit and path
  // while the tab shows that source; dropPreviews drops them. The pending copy is kept, so a second
  // click while it is written waits for the same one.
  async openCopy(s, f) {
    const key = `${s.source.commit}:${f.path}`;
    const had = this.opened.get(key);
    if (had) return (await had).path;
    const source = s.source;
    const pending = this.copyOf(f, "open").then(async (copy) => {
      // The tab moved on while it was written: it is not kept.
      if (this.shown !== s || s.source !== source) { await dropCopy(copy); throw new Error("The tab moved on to another source."); }
      return copy;
    });
    this.opened.set(key, pending);
    pending.catch(() => { if (this.opened.get(key) === pending) this.opened.delete(key); });
    return (await pending).path;
  }

  // The file's path: on disk for the worktree's; `<commit>:<path>` for the evidence branch's, which
  // `git show` reads.
  copyPath(f, cx) {
    const s = this.shown;
    const text = s.source.kind === "local" ? this.absolute(f) : `${s.source.commit.slice(0, 9)}:${f.path}`;
    cx.write_to_clipboard(text);
    notify({ title: "Path copied", body: text, level: "info" });
  }

  // Fetches the evidence branch from origin, on the person's click alone: the only write this tab
  // makes, to the remote-tracking ref.
  fetch(cx) {
    const s = this.shown;
    if (!s?.root || !s.branch || this.fetching) return;
    this.fetching = true;
    cx.spawn(async (cx) => {
      const r = await exec("git", fetchArgs(s.branch), { cwd: s.root, timeout: NETWORK_MS }).catch((e) => ({ code: -1, stderr: failure(e) }));
      this.fetching = false;
      if (r.code !== 0) this.problem = `Fetch failed: ${String(r.stderr ?? "").trim().split("\n")[0]}`;
      else { this.problem = null; s.branchAt = 0; s.lookedAt = 0; }
      cx.notify();
      this.tick(cx);
    });
  }

  // ---- drawing

  sections() {
    return sectionsOf(this.shown?.files ?? [], (f) => this.factsOf(f));
  }

  // The file shown: the one picked, else the first of the first section. That one is chosen once the
  // results are read and then stays, so a result that lands later never takes the preview away.
  current() {
    const files = this.shown?.files ?? [];
    const kept = files.find((f) => f.path === this.picked) ?? files.find((f) => f.path === this.auto);
    if (kept || !files.length || this.unreadFiles().length) return kept ?? null;
    const first = this.sections()[0]?.files[0] ?? null;
    this.auto = first?.path ?? null;
    return first;
  }

  button(t, id, label, hint, action, primary = false) {
    return buttonStyle(div().id(id), { primary }).px(10).cursor_pointer()
      .when(primary, (el) => el.font_semibold())
      .when(!primary, (el) => el.border_color(t.strong))
      .tooltip(hint)
      .on_click((_e, cx) => { action(cx); cx.notify(); })
      .child(label);
  }

  note(t, text) {
    return div().p(12).text_size(12).line_height(1.5).text_color(t.muted).child(text);
  }

  // The colour of an outcome: passed green, failed red, the rest muted.
  tone(t, outcome) {
    return /^(passed|proven|completed)$/i.test(String(outcome)) ? t.successText : /^(failed|error|timeout|miswired|vacuous)$/i.test(String(outcome)) ? t.errorText : t.muted;
  }

  row(t, f, on, index) {
    const facts = this.factsOf(f);
    const state = stateOf(f.path, facts);
    const ink = state === "check" ? t.errorText : state === "passed" ? t.successText : t.muted;
    return h_flex().id(`evidence-${index}`).h(42).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .when(on, (el) => el.bg(t.hover))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(f.path)
      .on_click((_e, cx) => { this.picked = f.path; this.ensurePreview(cx); cx.notify(); })
      .child(div().flex_none().w(12).text_size(12).text_color(ink).child(state === "check" ? "✕" : state === "passed" ? "✓" : "·"))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).child(describe(f.path, facts)))
        .child(div().truncate().font_family(fonts.mono).text_size(11).text_color(t.muted).child(f.path)));
  }

  // A section's heading, which folds and unfolds it, over its rows.
  section(t, s, f, from) {
    const folded = this.folds.get(s.key) ?? s.folded;
    return [
      h_flex().id(`evidence-section-${s.key}`).flex_none().px(8).pt(6).pb(2).gap(6).items_center().cursor_pointer()
        .text_size(11).font_semibold().text_color(t.muted)
        .tooltip(folded ? "Show these files" : "Hide these files")
        .on_click((_e, cx) => { this.folds.set(s.key, !folded); cx.notify(); })
        .child(div().flex_none().w(12).child(folded ? "▸" : "▾"))
        .child(div().flex_1().min_w(0).truncate().child(`${s.title} (${s.files.length})`)),
      ...(folded ? [] : s.files.map((file, i) => this.row(t, file, file.path === f?.path, from + i))),
    ];
  }

  // What a file's result says needs a look: the failed tests, errors, checks or claims by name, or a
  // trace's changed rules, each with what is missing. Null when it names nothing.
  detail(t, facts) {
    if (facts?.type === "trace") {
      if (!facts.rows.length || !facts.based) return null;
      return v_flex().gap(6)
        .children(facts.rows.map((r, i) => v_flex().id(`rule-${i}`).gap(1).tooltip(r.chapter)
          .child(div().text_size(12).child(ruleWords(r.chapter)))
          .child(div().text_size(11).text_color(r.why ? t.errorText : t.successText).child(r.why ?? "its test passed"))
          .child(div().truncate().font_family(fonts.mono).text_size(11).text_color(t.muted).child(r.chapter))))
        .when(facts.changed > facts.rows.length, (el) => el.child(div().text_size(11).text_color(t.muted).child(`and ${facts.changed - facts.rows.length} more`)))
        .when(facts.open > 0 && facts.depth === "skipped", (el) => el.child(div().text_size(12).text_color(t.muted).child("This run was published with its verification skipped.")));
    }
    if (!facts?.names?.length) return null;
    return v_flex().gap(4)
      .children(facts.names.map((name, i) => div().id(`failed-${i}`).font_family(fonts.mono).text_size(11).text_color(t.errorText).child(name)))
      .when(facts.more > 0, (el) => el.child(div().text_size(11).text_color(t.muted).child(`and ${facts.more} more`)));
  }

  preview(t, f) {
    const kind = previewKindOf(f.path, f.size);
    const p = this.previews.get(f.path);
    const frame = v_flex().id("evidence-preview").flex_1().min_h(0).rounded(8).border(1).border_color(t.border).bg(t.chrome).overflow_y_scrollbar().p(10).gap(8);
    const claims = this.claimsOf(f);
    const withClaims = (el) => (claims.length ? el.child(v_flex().gap(2).children(claims.map((c, i) => h_flex().id(`claim-${i}`).gap(8).text_size(12)
      .child(div().flex_none().text_color(this.tone(t, c.verdict ?? c.outcome)).child(c.verdict ?? c.outcome ?? "?"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${c.claim ?? "(no claim)"}${c.role ? ` · ${c.role}` : ""}`))))) : el);
    const facts = this.factsOf(f);
    const detail = this.detail(t, facts);
    if (kind === "trx") {
      if (!facts) return withClaims(frame.child(this.note(t, this.unreadFiles().includes(f) ? "Reading…" : "No test results in this file.")));
      return withClaims(detail ? frame.child(detail) : frame.child(this.note(t, unnamedNote(facts))));
    }
    if (kind === "open-only") {
      // A kind that previews when small is open-only past its cap.
      const big = previewKindOf(f.path, 0) !== "open-only";
      return withClaims(frame.child(this.note(t, big ? "Too large to preview here: open it." : "No preview for this kind of file: open it.")));
    }
    if (facts?.type === "trace" && detail) return withClaims(frame.child(detail));
    if (!p || p.busy) return withClaims(frame.child(this.note(t, "Reading…")));
    if (p.error) return withClaims(frame.child(this.note(t, p.error).text_color(t.errorText)));
    if (kind === "image" && p.image) {
      // The pane's size comes in window pixels; lengths are laid out at herdr's zoom.
      const width = Math.max(20, Math.min(p.image.width, this.width / (Number(settings()?.zoom) || 1) - 42));
      return withClaims(frame).child(image(p.image.asset).w(width).h(width * p.image.height / p.image.width));
    }
    if (kind === "manifest" && p.manifest) {
      const { header, items } = p.manifest;
      return frame
        .child(div().text_size(12).text_color(t.muted)
          .child(`${header.branch ?? "?"} @ ${header.commit ?? "?"} · ${header.ranAt ?? "?"} · depth ${header.depth ?? "?"}`))
        .child(v_flex().gap(4).children(items.slice(0, MANIFEST_ROWS).map((item, i) => v_flex().id(`item-${i}`).gap(1)
          .child(h_flex().gap(8).text_size(12)
            .child(div().flex_none().text_color(this.tone(t, item.verdict ?? item.outcome)).child(item.verdict ?? item.outcome ?? "?"))
            .child(div().flex_1().min_w(0).truncate().font_family(fonts.mono).child(item.path)))
          .child(div().pl(12).truncate().text_size(11).text_color(t.muted).child(`${item.kind ?? ""}${item.role ? ` · ${item.role}` : ""} · ${item.claim ?? "(no claim)"}`)))))
        .when(items.length > MANIFEST_ROWS, (el) => el.child(div().text_size(11).text_color(t.muted)
          .child(`and ${items.length - MANIFEST_ROWS} more items: pick a file to see its own`)));
    }
    if (p.text !== undefined) {
      const part = excerptNote(f.path, f.size);
      const source = kind === "markdown" ? p.text : `\`\`\`\n${p.text.replace(/```/g, "ˋˋˋ")}\n\`\`\``;
      return withClaims(frame)
        .when(Boolean(detail), (el) => el.child(detail))
        .when(Boolean(part), (el) => el.child(div().text_size(12).text_color(t.muted).child(part)))
        .child(TextView.markdown(`evidence-${kind}-${p.key}`, source).raw_html(false).selectable(true));
    }
    return frame.child(this.note(t, "Reading…"));
  }

  // What the tab says with no file to list.
  emptyText(s) {
    if (this.problem) return this.problem;
    if (!s.read) return "Looking for evidence…";
    if (s.remote === true) return `This worktree has no .evidence/ files. evidence/${s.branch} is on origin: fetch it to see its runs.`;
    if (s.branch) return `This worktree has no .evidence/ files, and origin has no evidence/${s.branch}. A repository that keeps feature-branch evidence local publishes none (policy evidence.featureBranch).`;
    return "This worktree has no .evidence/ files yet.";
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-evidence").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } });
    const s = this.shown;
    const footer = (text) => div().px(14).py(10).border_t(1).border_color(t.border).text_size(12).text_color(t.muted).truncate().child(text);
    if (!s) return root.child(v_flex().flex_1().child(this.note(t, NO_SESSION))).child(footer("Read-only · the session's .evidence/ or evidence branch"));
    if (s.manager) return root.child(v_flex().flex_1().child(this.note(t, MANAGER_NOTE))).child(footer("Read-only"));
    if (!s.files.length) {
      return root.child(v_flex().flex_1()
        .child(this.note(t, this.emptyText(s)).when(Boolean(this.problem), (el) => el.text_color(t.errorText)))
        .when(s.remote === true, (el) => el.child(h_flex().px(12).child(this.button(t, "evidence-fetch", this.fetching ? "Fetching…" : "Fetch",
          `git ${fetchArgs(s.branch).join(" ")}`, (cx) => this.fetch(cx), true)))))
        .child(footer(s.root ? `${s.root}` : "Read-only"));
    }
    const sections = this.sections();
    const f = this.current();
    const head = headline(sections, this.unreadFiles().length > 0, s.more);
    let from = 0;
    return root
      .child(h_flex().px(14).pt(10).pb(4).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(design.titleSize).font_semibold()
          .text_color(head.tone === "check" ? t.errorText : head.tone === "passed" ? t.successText : t.foreground).child(head.text))
        .when(s.more, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("not all files listed")))
        .child(div().flex_none().text_size(11).text_color(t.muted).child(sourceLabel(s.source))))
      .child(v_flex().id("evidence-list").flex_none().max_h(280).px(8).pb(6).overflow_y_scrollbar()
        .children(sections.flatMap((section) => {
          const rows = this.section(t, section, f, from);
          from += section.files.length;
          return rows;
        })))
      .when(Boolean(f), (el) => el.child(v_flex().flex_1().min_h(0).mx(8).gap(8)
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(fonts.heading).font_semibold().text_size(design.titleSize).tooltip(f.path).child(describe(f.path, this.factsOf(f))))
          .child(this.button(t, "evidence-copy", "Copy path", "Copy where this file is", (cx) => this.copyPath(f, cx)))
          .child(this.button(t, "evidence-open", "Open", "Open with the desktop's default app", (cx) => this.open(f, cx), true)))
        .child(this.preview(t, f))))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex().mx(14).mt(6), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))))
      .child(footer(s.source?.kind === "local" ? `${s.root}/.evidence` : `${s.source?.ref ?? ""} · ${s.source?.folder ?? ""}`).mt(8));
  }

  // ---- the session's folder, as backlog-changes reads it

  // The latest main-thread cwd of the session's transcript under ~/.claude/projects.
  async transcriptCwd(id) {
    if (!id) return null;
    if (!this.transcripts) this.transcripts = new Map();
    let file = this.transcripts.get(id);
    if (!file) {
      for (const dir of await readdir(`${CLAUDE()}/projects`).catch(() => [])) {
        const guess = `${CLAUDE()}/projects/${dir}/${id}.jsonl`;
        if (await exists(guess)) { file = guess; break; }
      }
      if (!file) return null;
      this.transcripts.set(id, file);
    }
    const bytes = await readFile(file).catch(() => null);
    if (!bytes) return null;
    const from = Math.max(0, bytes.length - TAIL);
    // Whole lines only: from the first line that starts inside the tail.
    const start = from === 0 ? 0 : bytes.indexOf(10, from) + 1;
    return start > 0 || from === 0 ? latestCwd(utf8(bytes.subarray(start))) : null;
  }

  // The cwd Claude Code records for the session in ~/.claude/sessions/<pid>.json; null without one.
  async sessionFileCwd(id) {
    if (!id) return null;
    const folder = `${CLAUDE()}/sessions`;
    const names = (await readdir(folder).catch(() => [])).filter((f) => f.endsWith(".json"));
    const files = await Promise.all(names.map(async (name) => {
      try { return JSON.parse(await readFile(`${folder}/${name}`, "utf8")); } catch { return null; }
    }));
    return sessionCwd(files, id);
  }
}
