// A code comment's devbook link — a path with its anchor, or a decision record by
// number, after "See" — resolves or fails the check. Only comments are read, a bare
// path mention is data, and the ADR number is checked only where .devbook/architecture/adr/
// exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkCodeLinks, commentLinks, extractComments, syntaxFor } from "./code-links.mjs";

const CHAPTER = "# Work\n\n## Human Turn\n\nText.\n\n## Payload\n\n## Payload\n";

async function repoWith(files, { adr = true } = {}) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-code-links-"));
    await mkdir(path.join(root, ".devbook/domain/work"), { recursive: true });
    await writeFile(path.join(root, ".devbook/domain/work/domain.md"), CHAPTER, "utf8");
    if (adr) {
        await mkdir(path.join(root, ".devbook/architecture/adr"), { recursive: true });
        await writeFile(path.join(root, ".devbook/architecture/adr/0012-use-postgres.md"), "# Use Postgres\n", "utf8");
    }
    for (const [rel, text] of Object.entries(files)) {
        await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
        await writeFile(path.join(root, rel), text, "utf8");
    }
    return root;
}

async function problemsOf(files, options) {
    const root = await repoWith(files, options);
    try {
        return await checkCodeLinks(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

test("a resolving path, anchor, and ADR pass", async () => {
    const { links, problems } = await problemsOf({
        "src/Order.cs":
            "/// <summary>The turn.</summary>\n/// See .devbook/domain/work/domain.md#human-turn.\n" +
            "/// See ADR 0012, Consequences.\npublic int Turn;\n",
        "src/order.ts": "/** @see .devbook/domain/work/domain.md#payload-1 */\nexport const x = 1;\n",
    });
    assert.equal(links, 3);
    assert.deepEqual(problems, []);
});

test("a missing file, a missing anchor, and a missing ADR fail at their line", async () => {
    const { problems } = await problemsOf({
        "src/a.ts": "const a = 1;\n// See .devbook/domain/work/gone.md#human-turn\n",
        "src/b.py": "x = 1\n\n# See .devbook/domain/work/domain.md#no-such-heading\n",
        "src/c.go": "// See ADR 0099.\n",
    });
    assert.deepEqual(
        problems.map((p) => [p.severity, p.message.split(" ")[0]]),
        [
            ["error", "src/a.ts:2"],
            ["error", "src/b.py:3"],
            ["error", "src/c.go:1"],
        ]
    );
    assert.match(problems[0].message, /gone\.md does not exist/);
    assert.match(problems[1].message, /anchor "#no-such-heading"/);
    assert.match(problems[2].message, /numbered 99/);
});

test("a See wrapped onto the next line comment still reaches its link", async () => {
    const { problems } = await problemsOf({ "src/a.ts": "// The turn. See\n// .devbook/domain/work/gone.md.\nlet x;\n" });
    assert.equal(problems.length, 1);
    assert.match(problems[0].message, /^src\/a\.ts:2 /);
});

test("strings, bare mentions, Markdown, and .devbook/ itself are not read", async () => {
    const { links, problems } = await problemsOf({
        "src/a.ts": 'const p = "// See .devbook/domain/work/gone.md";\n// moves .devbook/domain/work/gone.md to its new place\n',
        "docs/notes.md": "See .devbook/domain/work/gone.md\n",
        ".devbook/_tools/x.mjs": "// See .devbook/domain/work/gone.md\n",
    });
    assert.equal(links, 0);
    assert.deepEqual(problems, []);
});

test("an ADR number is not checked where the repository keeps no decision records", async () => {
    const { problems } = await problemsOf({ "src/a.ts": "// See ADR 0099.\n" }, { adr: false });
    assert.deepEqual(problems, []);
});

test("the scanner knows each family's comment syntax", () => {
    assert.equal(syntaxFor("src/app.json"), null);
    assert.equal(syntaxFor("Dockerfile"), syntaxFor("x.sh"));
    const texts = (rel, src) => extractComments(src, syntaxFor(rel)).map((c) => c.text.trim());
    assert.deepEqual(texts("a.py", 'def f():\n    """See ADR 1."""\n    s = "#x"  # tail\n'), ["See ADR 1.", "tail"]);
    assert.deepEqual(texts("a.sql", "select '--x' -- note\n/* block */\n"), ["note", "block"]);
    assert.deepEqual(texts("a.html", "<p>//no</p><!-- yes -->\n"), ["yes"]);
    assert.deepEqual(texts("a.ps1", "<# help #>\n$u = 'a#b'\n"), ["help"]);
});

test("a See clause ends at its sentence", () => {
    const links = commentLinks("See ADR 3 and .devbook/a/b.md#c. Later ADR 4 is a mention.");
    assert.deepEqual(
        links.map((l) => l.target),
        ["ADR 3", ".devbook/a/b.md#c"]
    );
});
