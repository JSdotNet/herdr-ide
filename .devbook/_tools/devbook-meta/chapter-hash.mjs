// chapter-hash.mjs — print the content fingerprint of one addressed chapter,
// per `devbook.chapter.fingerprint@1`.
//
// Dependency-free ESM against node built-ins, like everything else here.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { chapterFingerprint, parseDocument, slugify } from "./metadata.mjs";
import { demoReader } from "./demo.mjs";

const USAGE = `chapter-hash.mjs — the content fingerprint of an addressed chapter

  node chapter-hash.mjs <path>          the file block: the whole file
  node chapter-hash.mjs <path>#<slug>   one chapter: its heading and everything
                                        under it, to the next heading at the
                                        same or a higher level

Prints \`sha256:\` followed by eight lowercase hex characters. The \`meta\`
blocks and \`annotation\` fences are excluded and whitespace is normalised, so
a note or a reflowed paragraph does not change the value. Every demo the block
belongs to is folded in: the file block of <page>.md takes <page>.demo.html, of
context.md the context's demo.html, and any block the demos its \`demo\` field
names — so editing a demo changes the value. A demo's managed region is left
out, so a template refresh does not. Run it from the repository root.`;

export async function main(argv) {
    const address = argv[0];
    if (!address || address === "--help" || address === "-h") {
        console.log(USAGE);
        return address ? 0 : 1;
    }

    const hashIndex = address.lastIndexOf("#");
    const filePath = hashIndex === -1 ? address : address.slice(0, hashIndex);
    const slug = hashIndex === -1 ? null : address.slice(hashIndex + 1);

    let markdown;
    try {
        markdown = await readFile(filePath, "utf8");
    } catch (error) {
        console.error(`Cannot read ${filePath}: ${error.message}`);
        return 1;
    }

    // Demo paths are repository-relative, so the address is read from the
    // working directory, which is the repository root.
    const relPath = path.relative(process.cwd(), path.resolve(filePath)).split(path.sep).join("/");
    const demoText = demoReader(process.cwd());
    const { chapters } = parseDocument(markdown);
    if (slug === null) {
        const file = chapters.find((entry) => entry.level === 1);
        console.log(chapterFingerprint(relPath, markdown, file ? file.line : 1, demoText));
        return 0;
    }

    const wanted = slugify(slug);
    const chapter = chapters.find((entry) => entry.slug === wanted);
    if (!chapter) {
        console.error(`No chapter "${slug}" in ${filePath}. Headings there: ${chapters.map((e) => e.slug).join(", ") || "(none)"}`);
        return 1;
    }

    console.log(chapterFingerprint(relPath, markdown, chapter.line, demoText));
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exit(await main(process.argv.slice(2)));
}
