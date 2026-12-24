// node --test plugins/herdr-ide/mods/backlog-chat/markdown.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { closesFence, fenceOpener, hardBreaks, linkCodePaths, linkPullRequests, recommendationRanges } from "./markdown.js";

test("the orchestrator's end-of-tick report keeps a line each", () => {
  const report = [
    "Orchestrator 10:42 — budget 1.2M of 5M; no repository paused",
    "Queue: started 2; held 1 (budget)",
    "Answers: delivered 1, released 0",
    "Fixers: started 1",
    "Accounts: work 2 (least used)",
  ].join("\n");
  assert.equal(hardBreaks(report), [
    "Orchestrator 10:42 — budget 1.2M of 5M; no repository paused\\",
    "Queue: started 2; held 1 (budget)\\",
    "Answers: delivered 1, released 0\\",
    "Fixers: started 1\\",
    "Accounts: work 2 (least used)",
  ].join("\n"));
});

test("a paragraph break stays a paragraph break", () => {
  assert.equal(hardBreaks("one\ntwo\n\nthree\nfour"), "one\\\ntwo\n\nthree\\\nfour");
});

test("a list keeps its items as they are", () => {
  const md = "Done:\n- first\n- second\n1. third\n2) fourth\n  * nested";
  assert.equal(hardBreaks(md), md);
});

test("a table and the line before it are left alone", () => {
  const md = "Results:\n| a | b |\n| --- | --- |\n| 1 | 2 |\nAfter";
  assert.equal(hardBreaks(md), md);
});

test("a fenced block keeps its lines, and the lines around its fences get none", () => {
  const md = "Run:\n```sh\nnpm ci\nnpm test\n```\nthen\nthis\n~~~\na\nb\n~~~";
  assert.equal(hardBreaks(md), "Run:\n```sh\nnpm ci\nnpm test\n```\nthen\\\nthis\n~~~\na\nb\n~~~");
});

test("a fence closes only on the same character and at least its length", () => {
  const md = "````\na\n```\nb\n````\nc\nd";
  assert.equal(hardBreaks(md), "````\na\n```\nb\n````\nc\\\nd");
});

test("a fence closes only on a bare fence line, not one with an info string", () => {
  const md = "```\nouter\n```js\nx\ny\n```";
  assert.equal(hardBreaks(md), md);
  assert.equal(hardBreaks(`${md}\na\nb`), `${md}\na\\\nb`);
});

test("a backtick run with a backtick after it is inline code, not a fence", () => {
  assert.equal(hardBreaks("```foo``` is inline\nline two\nline three"), "```foo``` is inline\\\nline two\\\nline three");
  // A tilde fence's info string may hold a backtick.
  assert.equal(hardBreaks("~~~ a`b\nx\ny\n~~~"), "~~~ a`b\nx\ny\n~~~");
});

test("a table without leading pipes is found by its delimiter row and kept to the blank line", () => {
  const table = "a | b\n:--- | ---:\n1 | 2\n3 | 4";
  assert.equal(hardBreaks(`Results:\n${table}\n\nafter\nend`), `Results:\n${table}\n\nafter\\\nend`);
  assert.equal(hardBreaks("| a | b\n|---|---\n1 | 2"), "| a | b\n|---|---\n1 | 2");
});

test("an indented code block keeps its lines; an indented continuation line does not count", () => {
  const md = "para\n\n    code1\n    code2\n\n\tcode3\nafter\nend";
  assert.equal(hardBreaks(md), "para\n\n    code1\n    code2\n\n\tcode3\nafter\\\nend");
  assert.equal(hardBreaks("    first\n    second"), "    first\n    second");
  assert.equal(hardBreaks("para\n    continued\nmore"), "para\\\n    continued\\\nmore");
});

test("a four-space line inside a list item is the item's paragraph, not indented code", () => {
  assert.equal(hardBreaks("1. First\n\n    line one\n    line two\n2. Next"), "1. First\n\n    line one\\\n    line two\n2. Next");
  // After a fenced block in the item, the item's text goes on.
  assert.equal(hardBreaks("1. Run:\n\n    ```bash\n    cmd\n    ```\n    Then check\n    and go."),
    "1. Run:\n\n    ```bash\n    cmd\n    ```\n    Then check\\\n    and go.");
  // Once a paragraph ends the list, an indented block is code again.
  assert.equal(hardBreaks("- a\n\nPara\n\n    code1\n    code2"), "- a\n\nPara\n\n    code1\n    code2");
});

test("the fence scanner: an opener, then only a bare run of its character at least as long closes it", () => {
  assert.equal(fenceOpener("```js"), "```");
  assert.equal(fenceOpener("  ~~~~ x`y"), "~~~~");
  assert.equal(fenceOpener("```a``` b"), null);
  assert.equal(fenceOpener("``"), null);
  assert.equal(fenceOpener("  ```", { atStart: true }), null);
  assert.equal(fenceOpener("```", { atStart: true }), "```");
  assert.equal(closesFence("```", "```"), true);
  assert.equal(closesFence("  `````  ", "```"), true);
  assert.equal(closesFence("```js", "```"), false);
  assert.equal(closesFence("``", "```"), false);
  assert.equal(closesFence("~~~", "```"), false);
  assert.equal(closesFence("  ```", "```", { atStart: true }), false);
});

test("an unclosed fence runs to the end", () => {
  const md = "```\na\nb";
  assert.equal(hardBreaks(md), md);
});

test("headings, quotes, setext underlines and thematic breaks are left alone", () => {
  for (const md of ["## Title\ntext", "text\n## Title", "> quoted\n> more", "text\n> quoted", "Title\n===", "Title\n---",
    "text\n***", "* * *\ntext", "text\n___"]) {
    assert.equal(hardBreaks(md), md, md);
  }
});

test("an existing hard break is not doubled", () => {
  assert.equal(hardBreaks("one\\\ntwo"), "one\\\ntwo");
  assert.equal(hardBreaks("one  \ntwo"), "one  \ntwo");
});

test("applying it twice changes nothing more", () => {
  const md = "a\nb\n- c\n\n```\nd\ne\n```\nf\ng";
  assert.equal(hardBreaks(hardBreaks(md)), hardBreaks(md));
});

test("a line with search marks gets its break after the marks, which stay whole", () => {
  // The shape main.js's markMarkdown gives a line with a hit, applied before hardBreaks.
  const marked = 'Queue: <mark style="background-color: #4f8cff55">started</mark> 2\nAnswers: <mark style="background-color: #4f8cff55">started</mark>';
  assert.equal(hardBreaks(marked),
    'Queue: <mark style="background-color: #4f8cff55">started</mark> 2\\\nAnswers: <mark style="background-color: #4f8cff55">started</mark>');
});

test("carriage returns are dropped", () => {
  assert.equal(hardBreaks("one\r\ntwo"), "one\\\ntwo");
});

test("text with no newline is returned as it is", () => {
  assert.equal(hardBreaks("just one line"), "just one line");
  assert.equal(hardBreaks(""), "");
});

test("a list item's text after a shallower continuation line and a blank line is the item's paragraph", () => {
  assert.equal(hardBreaks("1. Step\n   detail one\n   detail two\n\n    para a\n    para b\n2. Next"),
    "1. Step\n   detail one\\\n   detail two\n\n    para a\\\n    para b\n2. Next");
  assert.equal(hardBreaks("- item\n  continued\n\n    more para\n    lines"), "- item\n  continued\n\n    more para\\\n    lines");
});

test("a code block inside a list item keeps its lines: indented four past the item's text, or fenced", () => {
  assert.equal(hardBreaks("- item\n\n      code1\n      code2\n- next"), "- item\n\n      code1\n      code2\n- next");
  assert.equal(hardBreaks("1. Run:\n   ```\n   a\n   b\n   ```\n   done\n   now"), "1. Run:\n   ```\n   a\n   b\n   ```\n   done\\\n   now");
  // Nested: the inner item's text is two columns further in.
  assert.equal(hardBreaks("- outer\n  - inner\n\n        code\n        more"), "- outer\n  - inner\n\n        code\n        more");
});

test("a code span across lines gets no break inside it", () => {
  assert.equal(hardBreaks("Run `npm\ntest` now\nnext"), "Run `npm\ntest` now\\\nnext");
  assert.equal(hardBreaks("a ``x`\ny`` b\nc"), "a ``x`\ny`` b\\\nc");
  // A backtick no run of the same length closes is a backtick: the breaks stay.
  assert.equal(hardBreaks("it`s\nfine\nhere"), "it`s\\\nfine\\\nhere");
  // An escaped backtick opens nothing.
  assert.equal(hardBreaks("a \\`b\nc` d\ne"), "a \\`b\\\nc` d\\\ne");
  assert.equal(hardBreaks(hardBreaks("Run `npm\ntest` now\nnext")), "Run `npm\ntest` now\\\nnext");
});

test("an HTML block is left as written to its end", () => {
  const details = "<details>\n<summary>Log</summary>\nline one\nline two\n</details>";
  assert.equal(hardBreaks(`${details}\n\nafter\nend`), `${details}\n\nafter\\\nend`);
  assert.equal(hardBreaks("text\n<div>\na\nb\n</div>"), "text\n<div>\na\nb\n</div>");
  // A comment runs to its "-->", blank lines and all.
  assert.equal(hardBreaks("<!-- note\nhidden\n\nstill\n-->\ntext\nmore"), "<!-- note\nhidden\n\nstill\n-->\ntext\\\nmore");
  // A tag alone on its line after a blank line starts one too; a search mark is no block.
  assert.equal(hardBreaks("<custom-el>\na\nb"), "<custom-el>\na\nb");
  assert.equal(hardBreaks('<mark style="x">hit</mark> one\ntwo'), '<mark style="x">hit</mark> one\\\ntwo');
});

const recommended = (md) => recommendationRanges(md).map(({ start, end }) => md.slice(start, end));

test("each Recommendation in Claude's prose is found at its place in the source", () => {
  const md = "Done.\n\n**Recommendation:** drop it.\n\n- Recommendations below";
  assert.deepEqual(recommendationRanges(md), [{ start: 9, end: 23 }, { start: 39, end: 54 }]);
  assert.deepEqual(recommended("## Recommendation\n\n| Recommendation | Why |\n| --- | --- |"), ["Recommendation", "Recommendation"]);
});

test("the word in lower case or inside another word is no Recommendation", () => {
  assert.deepEqual(recommended("my recommendation, RecommendationCard, PreRecommendation, my_Recommendation_x"), []);
  assert.deepEqual(recommended(""), []);
});

test("a Recommendation in code or in a link's address is left alone", () => {
  assert.deepEqual(recommended("```\nRecommendation\n```\nRecommendation"), ["Recommendation"]);
  assert.deepEqual(recommendationRanges("```\nRecommendation\n```\nRecommendation"), [{ start: 23, end: 37 }]);
  assert.deepEqual(recommended("a `Recommendation` and ``x ` Recommendation``"), []);
  assert.deepEqual(recommended("[Recommendation](docs/Recommendation.md)"), ["Recommendation"]);
  // A backtick nothing closes in its paragraph opens no code span.
  assert.deepEqual(recommended("it`s\n\nRecommendation: `x`"), ["Recommendation"]);
});

test("a backtick that opens no code span hides no Recommendation after it", () => {
  for (const md of ["Use \\` here. Recommendation: run `x`", "- it`s odd\n- Recommendation: use `x`",
    "## a ` b\nRecommendation: use `x`", "| it`s | x |\n| --- | --- |\n| Recommendation | `x` |",
    "it`s | x\n--- | ---\nRecommendation | `x`"]) {
    assert.deepEqual(recommended(md), ["Recommendation"], md);
  }
});

test("a Recommendation in an indented block or a bare URL is left alone", () => {
  assert.deepEqual(recommended("text\n\n    Recommendation"), []);
  assert.deepEqual(recommended("see https://a.example/Recommendation now"), []);
});

test("a Recommendation in emphasis, stars or underscores, is found", () => {
  for (const md of ["**Recommendation:** x", "__Recommendation:__ x", "_Recommendation_ x"]) {
    assert.deepEqual(recommended(md), ["Recommendation"], md);
  }
});

test("a Recommendation in a table's code cell is left alone", () => {
  assert.deepEqual(recommended("a | b\n--- | ---\n`Recommendation` | x"), []);
  // A bracketed label is prose.
  assert.deepEqual(recommended("**[High]: Recommendation** drop it\n\n[High]: Recommendation drop it"), ["Recommendation", "Recommendation"]);
});

test("a file's path in inline code becomes a link, still drawn as code", () => {
  assert.equal(linkCodePaths("See `D:\\.herdr\\shared\\settings.json`."), "See [`D:\\.herdr\\shared\\settings.json`](file:///D:/.herdr/shared/settings.json).");
  assert.equal(linkCodePaths("`src/main.js:42` and `~/notes.md`"), "[`src/main.js:42`](src/main.js:42) and [`~/notes.md`](~/notes.md)");
  assert.equal(linkCodePaths("- `/home/me/a b.md`"), "- [`/home/me/a b.md`](file:///home/me/a%20b.md)");
  assert.equal(linkCodePaths("`D:/a (1)/100%.md:3`"), "[`D:/a (1)/100%.md:3`](file:///D:/a%20%281%29/100%25.md:3)");
  assert.equal(linkCodePaths("`src/a.ts#L4`, `app/(group)/page.tsx`"), "[`src/a.ts#L4`](src/a.ts#L4), [`app/(group)/page.tsx`](app/%28group%29/page.tsx)");
  assert.equal(linkCodePaths("`~\\.claude\\settings.json`, `repo\\.github\\ci.yml`"), "[`~\\.claude\\settings.json`](~/.claude/settings.json), [`repo\\.github\\ci.yml`](repo/.github/ci.yml)");
  assert.equal(linkCodePaths("| `src/.gitignore` | x |\n| --- | --- |"), "| [`src/.gitignore`](src/.gitignore) | x |\n| --- | --- |");
});

test("inline code that names no file stays as it is", () => {
  for (const code of ["application/json", "/permissions", "main.js", "origin/main", "v1.2/3.4", "src/**/*.ts", "https://example.com/a.html", "//server/share/a.png",
    "\\\\server\\share\\a.png", "D:\\folder", "npm run a/b.js", "C:\\x\\y.exe --flag a.txt", "src/<name>/a.ts", "${dir}/a.ts", "a/b.method()", "foo\\.bar"]) {
    assert.equal(linkCodePaths(`Use \`${code}\` here`), `Use \`${code}\` here`, code);
  }
});

test("a path in a code block or already in a link is left alone", () => {
  for (const md of ["```\n`src/a.js`\n```", "    `src/a.js`", "[`src/a.js`](https://example.com)", "[see `src/a.js` here](src/a.js)", "[`src/a.js`][ref]\n\n[ref]: src/a.js", "[a [b] `x[` `src/a.js`](y)", "Wow!`src/a.png`"]) {
    assert.equal(linkCodePaths(md), md);
  }
});

test("a long message full of open brackets is read in one pass", () => {
  const md = `${"[\\`".repeat(20_000)} \`src/a.js\``;
  const start = performance.now();
  linkCodePaths(md);
  assert.ok(performance.now() - start < 500);
});

test("a pull request named by number becomes a link to it", () => {
  const link = (n, repository = "o/r") => `(https://github.com/${repository}/pull/${n})`;
  assert.equal(linkPullRequests("| 6, 7 | Done: #2773, #2779 |\n| --- | --- |\n| 9 | Landed: #2898 |", "o/r"),
    `| 6, 7 | Done: [#2773]${link(2773)}, [#2779]${link(2779)} |\n| --- | --- |\n| 9 | Landed: [#2898]${link(2898)} |`);
  assert.equal(linkPullRequests("**#12** (#13). `x` #14", "o/r"), `**[#12]${link(12)}** ([#13]${link(13)}). \`x\` [#14]${link(14)}`);
  assert.equal(linkPullRequests("#12 and a/b.c#13", "o/r"), `[#12]${link(12)} and [a/b.c#13]${link(13, "a/b.c")}`);
  assert.equal(linkPullRequests("_#12_ #13/#14", "o/r"), `_[#12]${link(12)}_ [#13]${link(13)}/[#14]${link(14)}`);
  assert.equal(linkPullRequests("#12 and a/b#13", null), `#12 and [a/b#13]${link(13, "a/b")}`);
});

test("a number that names no pull request, or is code or a link already, is left alone", () => {
  for (const md of ["# 12", "#0", "C#12", "#12ab", "&#39;", "\\#12", "Wow!#12", "`#12`", "```\n#12\n```", "    #12", "[#12](https://example.com)", "[see #12 here][ref]",
    "https://example.com/a#12", "[a](b.md#12)", "[a](b_(c)#12)", "[#12]\n\n[#12]: https://example.com", "[a]\n\n[a]: https://example.com \"t #12\"",
    "docs/plan.md#3", "#123456", "<b title='a #12'>x</b>", "a <!-- #12 --> b"]) {
    assert.equal(linkPullRequests(md, "o/r"), md);
  }
});
