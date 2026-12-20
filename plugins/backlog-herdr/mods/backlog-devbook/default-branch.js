// The devbook of a checkout's remote default branch, read with git alone: the chapters `git ls-tree`
// lists under .devbook/ at origin/HEAD (else origin/main), and each one's text as `git cat-file blob`
// answers it. It is the branch as last fetched here; nothing is fetched. A listing is held per commit
// and a text per blob, so a re-read asks git for the ref alone, and a fetch re-reads only the chapters
// it changed. No herdr import: the caller passes `exec`, so node --test drives it with a fake.

import { defaultRef } from "./c4-source.js";
import { folderOf } from "./devbook-source.js";

const TIMEOUT = 20_000;

// The chapters a `git ls-tree -r` lists: Map path → blob id, in git's order.
export function chapterBlobs(lsTree) {
  const blobs = new Map();
  for (const line of String(lsTree ?? "").split(/\r?\n/)) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (m && folderOf(m[2])) blobs.set(m[2], m[1]);
  }
  return blobs;
}

// The time in a `%gd` reflog selector written with --date=unix (origin/main@{1797790651}), ms; null
// when the ref has no reflog.
export function movedAt(selector) {
  const m = /@\{(\d+)\}\s*$/.exec(String(selector ?? "").trim());
  return m ? Number(m[1]) * 1000 : null;
}

const two = (n) => String(n).padStart(2, "0");

// The footer's words for a listing: the ref, and when a fetch or push last moved it on this PC.
export function defaultLabel(listing) {
  if (!listing) return "Default branch";
  if (!listing.at) return `Default branch · ${listing.ref}`;
  const d = new Date(listing.at);
  return `Default branch · ${listing.ref} as of ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export class DefaultBranch {
  constructor(exec) {
    this.exec = exec;
    this.held = null; // the last listing
    this.texts = new Map(); // blob id → text
  }

  git(root, args) {
    return this.exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: TIMEOUT }).catch(() => null);
  }

  // The default branch's listing: { root, ref, commit, at, blobs }; null when the checkout has no
  // remote default branch. Throws when git cannot list one it has.
  async list(root) {
    const ref = await defaultRef(root, this.exec);
    if (!ref) return null;
    const head = await this.git(root, ["rev-parse", `${ref}^{commit}`]);
    const commit = head?.code === 0 ? head.stdout.trim() : "";
    if (commit && this.held?.root === root && this.held.ref === ref && this.held.commit === commit) return this.held;
    const [tree, log] = await Promise.all([
      commit ? this.git(root, ["ls-tree", "-r", "--full-tree", commit, "--", ".devbook"]) : null,
      this.git(root, ["log", "-g", "-1", "--format=%gd", "--date=unix", `refs/remotes/${ref}`]),
    ]);
    if (tree?.code !== 0) throw new Error(`git could not list the devbook of ${ref}.`);
    const listing = { root, ref, commit, at: log?.code === 0 ? movedAt(log.stdout) : null, blobs: chapterBlobs(tree.stdout) };
    const live = new Set(listing.blobs.values());
    for (const id of this.texts.keys()) if (!live.has(id)) this.texts.delete(id);
    this.held = listing;
    return listing;
  }

  // A chapter's text in a listing; null when the listing lacks it or git cannot read it.
  async read(listing, path) {
    const id = listing?.blobs.get(path);
    if (!id) return null;
    if (this.texts.has(id)) return this.texts.get(id);
    const out = await this.git(listing.root, ["cat-file", "blob", id]);
    if (out?.code !== 0) return null;
    this.texts.set(id, out.stdout);
    return out.stdout;
  }
}
