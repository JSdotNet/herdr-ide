// What the Evidence tab says about a run's files, without herdr: the result each file holds, whether
// it needs a look, and the sections and words the tab lists them by. main.js reads and draws;
// findings.test.mjs holds this.

import { groupsOf, runFolderOf, slashed } from "./evidence.js";

// The largest file read for its result or its preview; a larger result file reads as unread.
export const FACTS_CAP = 64 * 1024 * 1024;
// A text file is shown whole up to WHOLE_CAP bytes, else only EXCERPT_CAP bytes of it.
export const WHOLE_CAP = 256 * 1024;
export const EXCERPT_CAP = 64 * 1024;
// A section with more rows than this starts folded; the first never does.
export const FOLD_OVER = 6;

// The result a file holds, from its name and text, or null when it holds none this tab knows:
// { type, ok, … }, `ok` true for passed, false for failed, null for neither. Types: tests, build,
// exit, trace, checks, manifest, and unread for a kind that always holds a result but shows none, as
// a file cut off mid-write does. A log's runs and builds are added up, so one failure in it counts. Lists are cut to what the tab draws, `more` counting the rest.
// Self-contained: the mod's node helper runs its source beside the files, so a large file never
// crosses exec's output whole. Its source travels on that helper's command line: keep it short.
export function fileFacts(name, raw) {
  const LIST = 10;
  const unread = { type: "unread", ok: null };
  const clip = (s) => String(s).slice(0, 300);
  const cut = (all) => { const own = [...new Set(all)]; return { names: own.slice(0, LIST).map(clip), more: Math.max(0, own.length - LIST) }; };
  const text = String(raw ?? "").replace(/\r\n/g, "\n").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
  const tests = (total, passed, failed, skipped, names, ok) => ({ type: "tests", ok: ok ?? (failed > 0 ? false : total > 0 ? true : null), total, passed, failed, skipped, ...cut(names) });
  if (/\.trx$/i.test(name)) {
    const summary = /<ResultSummary\b[^>]*>/.exec(text)?.[0];
    const counters = /<Counters\b[^>]*>/.exec(text)?.[0];
    if (!/<TestRun[\s>]/.test(text) || !summary || !counters) return unread;
    const attr = (tag, key) => new RegExp("\\s" + key + "=\"([^\"]*)\"").exec(tag ?? "")?.[1] ?? null;
    const plain = (s) => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    const names = [];
    for (const [tag] of text.matchAll(/<UnitTestResult\b[^>]*>/g)) {
      const outcome = attr(tag, "outcome");
      if (!/^(Failed|Error|Timeout|Aborted)$/.test(outcome)) continue;
      names.push(plain(attr(tag, "testName") ?? "?") + (outcome === "Failed" ? "" : ` (${outcome})`));
    }
    const count = (key) => Number(attr(counters, key)) || 0;
    const total = count("total"), passed = count("passed");
    const failed = Math.max(count("failed") + count("error") + count("timeout") + count("aborted"), new Set(names).size);
    const bad = failed > 0 || /^(Failed|Error|Timeout|Aborted)$/.test(attr(summary, "outcome"));
    return tests(total, passed, failed, Math.max(0, total - passed - failed), names, bad ? false : undefined);
  }
  if (/\.tap$/i.test(name)) {
    const all = [...text.matchAll(/^(not )?ok\b(.*)$/gm)];
    const plan = /^1\.\.(\d+)/m.exec(text);
    if (!all.length && plan?.[1] !== "0") return unread;
    const skipped = all.filter((m) => /# (SKIP|TODO)\b/i.test(m[2])).length;
    const bad = all.filter((m) => m[1] && !/# (SKIP|TODO)\b/i.test(m[2]));
    const foot = (key) => { const m = new RegExp("^# " + key + " (\\d+)$", "m").exec(text); return m ? Number(m[1]) : null; };
    const failed = Math.max(foot("fail") ?? 0, foot("fail") === null ? bad.length : 0) + (foot("cancelled") ?? 0);
    return tests(foot("tests") ?? all.length, foot("pass") ?? all.length - bad.length - skipped, failed,
      (foot("skipped") ?? skipped) + (foot("todo") ?? 0), bad.map((m) => m[2].replace(/^\s*\d*\s*-?\s*/, "")), /^Bail out!/m.test(text) || (foot("tests") === null && Number(plan?.[1] ?? -1) !== all.length) ? false : undefined);
  }
  if (/\.(txt|log)$/i.test(name)) {
    const exit = [...text.matchAll(/^[ \t]*EXIT[ \t]*[=:][ \t]*(-?\d+)[ \t]*$/gim)].pop();
    const code = exit ? Number(exit[1]) : null;
    const add = (rows) => rows.reduce((sum, r) => sum.map((n, i) => n + Number(r[i + 1])), [0, 0, 0, 0]);
    const builds = [...text.matchAll(/^[ \t]*(\d+) Error\(s\)/gm)];
    const lines = [...text.matchAll(/^.*\berror [A-Z]+\d+: .*$/gm)].map((m) => m[0].trim());
    const errored = Math.max(builds.reduce((n, m) => n + Number(m[1]), 0), new Set(lines).size);
    const runs = [...text.matchAll(/^[ \t]*total: (\d+)\n[ \t]*failed: (\d+)\n[ \t]*succeeded: (\d+)\n[ \t]*skipped: (\d+)/gm)];
    // VSTest's one line per assembly.
    const lined = [...text.matchAll(/^[ \t]*(?:Passed|Failed)![ \t]+- Failed:[ \t]*(\d+), Passed:[ \t]*(\d+), Skipped:[ \t]*(\d+), Total:[ \t]*(\d+)/gm)].map((m) => [0, m[4], m[1], m[2], m[3]]);
    const unclean = /^Test run summary: (?!Passed!)/m.test(text);
    if (runs.length || lined.length || unclean) {
      const [total, failed, passed, skipped] = add([...runs, ...lined]);
      const names = failed > 0 ? [...text.matchAll(/^[ \t]*failed (?:\(canceled\) )?(\S.*?)(?: \([\d.]+m?s[^)]*\)| \(\d+[hm] [^)]*\))?$/gm)].map((m) => m[1]) : [];
      return tests(total, passed, failed, skipped, [...names, ...lines], code || unclean || errored ? false : undefined);
    }
    if (builds.length || errored) return { type: "build", ok: errored === 0 && !code, errors: errored, ...cut(lines) };
    return code === null ? null : { type: "exit", ok: code === 0, code };
  }
  if (!/\.json$/i.test(name)) return null;
  let json;
  try { json = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return /(^|\/)(trace|manifest)\.json$/i.test(name) ? unread : null; }
  if (!json || typeof json !== "object") return null;
  if (Array.isArray(json.rows) && json.rows.some((r) => typeof r?.chapter === "string")) {
    const changed = json.rows.filter((r) => r?.change);
    const why = (r) => {
      const flag = (r.flags ?? []).find((f) => f?.severity === "error");
      if (r.result === "failed") return "its test failed";
      if (flag) return String(flag.flag);
      if (r.proof && r.proof !== "PROVEN") return `proof ${String(r.proof).toLowerCase()}`;
      if (r.result === "passed") return null;
      return r.result === "skipped" ? "its test was skipped" : (r.linked ?? []).length ? "its test was not run" : "no test linked";
    };
    const rows = changed.map((r) => ({ chapter: clip(r.chapter), why: why(r) })).sort((a, b) => (a.why ? 0 : 1) - (b.why ? 0 : 1));
    const open = rows.filter((r) => r.why).length;
    return { type: "trace", ok: !json.base ? null : open ? false : rows.length ? true : null, based: Boolean(json.base), depth: json.depth ?? null, changed: rows.length, open, rows: rows.slice(0, 50) };
  }
  if (Array.isArray(json.items) && (json.commit || json.branch)) {
    const bad = json.items.filter((i) => i && i.kind !== "red-run" && (i.outcome === "failed" || (i.verdict && i.verdict !== "PROVEN")));
    const done = json.items.some((i) => i?.kind !== "red-run" && i?.outcome === "passed");
    return { type: "manifest", ok: bad.length ? false : done ? true : null, items: json.items.length, failed: bad.length, skipped: json.items.filter((i) => i?.outcome === "skipped").length, depth: json.depth ?? null, ...cut(bad.map((i) => String(i.claim ?? i.path))) };
  }
  if (Array.isArray(json.failures)) {
    const words = (f) => (typeof f === "string" ? f : String(f?.message ?? f?.name ?? JSON.stringify(f)));
    return { type: "checks", ok: json.failures.length === 0, failed: json.failures.length, ...cut(json.failures.map(words)) };
  }
  return null;
}

// Which part of a file of `size` bytes its preview reads: { start, length, shown }, `shown` "all",
// "start", or "end" for a log, whose result is at its end.
export function excerptRange(path, size) {
  if (size <= WHOLE_CAP) return { start: 0, length: size, shown: "all" };
  return /\.(txt|log|tap)$/i.test(path)
    ? { start: size - EXCERPT_CAP, length: EXCERPT_CAP, shown: "end" }
    : { start: 0, length: EXCERPT_CAP, shown: "start" };
}

// A part's text without the line the cut went through, and without terminal colour and link codes.
export function excerptText(raw, shown) {
  let text = String(raw ?? "");
  if (shown === "end") text = text.slice(text.indexOf("\n") + 1);
  if (shown === "start" && text.includes("\n")) text = text.slice(0, text.lastIndexOf("\n"));
  return text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}

const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// The line over a preview that shows only a part; null when it shows the whole file.
export function excerptNote(path, size) {
  const { shown, length } = excerptRange(path, size);
  if (shown === "all") return null;
  return `Showing the ${shown === "end" ? "last" : "first"} ${sizeText(length)} of ${sizeText(size)}. Open shows all of it.`;
}

// Whether a file may hold a result, so it is read for one.
export const mayHoldResult = (path) => /\.(trx|tap|txt|log|json)$/i.test(slashed(path));

// Whether a file is a failing run made on purpose, before the code that makes it pass: in a red/
// folder, or named red, red-run… or …-red.
export function isRedRun(path) {
  const parts = slashed(path).toLowerCase().split("/");
  return parts.slice(0, -1).includes("red") || /^red\.|^red[-_]run[-_.]|[-_.]red\.[^.]+$/.test(parts[parts.length - 1]);
}

const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const baseOf = (path) => slashed(path).split("/").pop();
const MEDIA = /\.(png|jpe?g|gif|webp|webm|mp4)$/i;

// What an unread result file's facts are: one past FACTS_CAP, or one the helper could not read.
export const UNREAD = Object.freeze({ type: "unread", ok: null });

// Where a file belongs: "check" needs a look, "look" is a picture only a person can judge,
// "expected" failed on purpose, "passed", or "other" with no result of its own.
export function stateOf(path, facts) {
  if (MEDIA.test(path)) return "look";
  if (facts?.type === "unread") return "check";
  if (facts?.ok === false) return isRedRun(path) ? "expected" : "check";
  return facts?.ok === true ? "passed" : "other";
}

// A file in plain words: what it is and the result it holds.
export function describe(path, facts) {
  const name = baseOf(path);
  const lower = name.toLowerCase();
  if (facts?.type === "unread") return "Result could not be read";
  if (facts?.type === "tests") {
    const what = /^merged-.*\.trx$/.test(lower) ? "All tests together" : lower.endsWith(".trx") ? name.replace(/(_net[\d.]+(_\w+)?)?\.trx$/i, "") : isRedRun(path) ? "Red test run" : "Test run";
    const skipped = facts.skipped ? `, ${number(facts.skipped)} skipped` : "";
    if (facts.failed > 0) return `${what}: ${number(facts.failed)} of ${number(facts.total)} failed${skipped}`;
    if (facts.ok === false) return `${what}: did not finish cleanly, ${number(facts.passed)} passed${skipped}`;
    return facts.total ? `${what}: ${number(facts.passed)} passed${skipped}` : `${what}: no tests ran`;
  }
  if (facts?.type === "build") return facts.errors ? `Build: ${plural(facts.errors, "error")}` : facts.ok ? "Build: no errors" : "Build: failed";
  if (facts?.type === "exit") return facts.ok ? "Command: succeeded" : `Command: failed with exit code ${facts.code}`;
  if (facts?.type === "checks") return facts.failed ? `Checks: ${number(facts.failed)} not met` : "Checks: all met";
  if (facts?.type === "trace") {
    if (!facts.based) return "Rules and their tests";
    if (!facts.changed) return "Changed rules: none in this change";
    return facts.open ? `Changed rules: ${number(facts.open)} of ${number(facts.changed)} not shown to work` : `Changed rules: all ${number(facts.changed)} shown to work`;
  }
  if (facts?.type === "manifest") {
    if (facts.failed) return `Published run: ${plural(facts.failed, "claim")} failed`;
    return facts.items ? `Published run: ${plural(facts.items, "claim")}${facts.skipped ? `, ${number(facts.skipped)} skipped` : ""}` : "Published run: no claims recorded";
  }
  if (/\.(trx|tap)$/.test(lower)) return "Test results";
  if (/\.(png|jpe?g|gif|webp)$/.test(lower)) return "Screenshot";
  if (/\.(webm|mp4)$/.test(lower)) return "Recording";
  if (lower === "trace.md") return "Rules and their tests, as a table";
  if (/\.(patch|diff)$/.test(lower)) return "Code changes";
  if (/review.*\.md$/.test(lower)) return "Review notes";
  if (lower.endsWith(".md")) return "Notes";
  if (/\.(txt|log)$/.test(lower)) return "Log";
  return /\.(json|xml)$/.test(lower) ? "Data" : "File";
}

// What a TRX file's preview says when it names no failed test.
export function unnamedNote(facts) {
  if (facts?.type === "unread") return "No complete result could be read from this file: open it.";
  if (facts?.ok === false) return "The run failed without naming a test: open it for the reason.";
  return facts?.total ? "Nothing in this file failed." : "No tests ran.";
}

// A rule's address as words: its heading's slug, without the kind it opens with.
export function ruleWords(chapter) {
  const slug = String(chapter ?? "").split("#")[1] ?? baseOf(chapter);
  const words = slug.replace(/^(requirement|invariant)-/, "").replace(/-/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : String(chapter ?? "");
}

const TITLES = {
  check: "Check these", look: "Screenshots and recordings", expected: "Failed on purpose, before the fix",
  passed: "Passed", other: "Other files", archive: "Earlier runs and published copies",
};
const KIND_RANK = ["tests", "build", "exit", "checks", "trace", "manifest", "unread"];

// The listing as sections `{ key, title, files, folded }`, what needs a look first and empty ones
// left out; `factsOf(file)` is a file's facts. An earlier publish run, and a published copy of a file
// listed itself (same name and size), are in the archive whatever they hold.
export function sectionsOf(files, factsOf) {
  const groups = groupsOf(files);
  const latest = groups.find((g) => runFolderOf(`${g.key}/x`))?.key ?? null;
  const own = new Set(groups.filter((g) => !runFolderOf(`${g.key}/x`)).flatMap((g) => g.files.map((f) => `${baseOf(f.path)}:${f.size}`)));
  const lists = Object.fromEntries(Object.keys(TITLES).map((key) => [key, []]));
  for (const group of groups) {
    const run = Boolean(runFolderOf(`${group.key}/x`));
    for (const f of group.files) {
      const archived = run && (group.key !== latest || own.has(`${baseOf(f.path)}:${f.size}`));
      lists[archived ? "archive" : stateOf(f.path, factsOf(f))].push(f);
    }
  }
  const rank = (f) => KIND_RANK.indexOf(factsOf(f)?.type);
  lists.check.sort((a, b) => rank(a) - rank(b));
  return Object.keys(TITLES).filter((key) => lists[key].length).map((key, i) => ({
    key, title: TITLES[key], files: lists[key], folded: key === "archive" || (i > 0 && lists[key].length > FOLD_OVER),
  }));
}

// The one line the tab opens with, and its tone: "check", "passed" or "none". `pending`: results are
// still being read; `more`: the listing left files out, so it never says that nothing failed.
export function headline(sections, pending, more = false) {
  const count = (key) => sections.find((s) => s.key === key)?.files.length ?? 0;
  if (count("check")) return { tone: "check", text: `${plural(count("check"), "thing")} to check${pending ? ", still reading" : ""}` };
  if (pending) return { tone: "none", text: "Reading the results…" };
  const look = count("look") ? ` ${plural(count("look"), "picture")} to look at.` : "";
  if (more) return { tone: "none", text: `${count("passed") ? "Nothing failed" : "No results"} in the files listed, but not all are.${look}` };
  if (count("passed")) return { tone: "passed", text: `Nothing failed.${look}` };
  return { tone: "none", text: look ? look.trim() : "No results to check, only files to read." };
}
