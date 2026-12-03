import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintWiki } from "./lint";

const root = mkdtempSync(join(tmpdir(), "mimir-lint-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const wiki = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(root, "w-"));
  for (const d of ["pages", "sources", "raw"]) mkdirSync(join(dir, d));
  for (const [p, text] of Object.entries(files))
    writeFileSync(join(dir, p), text);
  return dir;
};

test("a consistent wiki has no findings", () => {
  const dir = wiki({
    "index.md": "- [[a]] — A\n- [[s]] — S\n",
    "pages/a.md": "see [[s]]\n",
    "sources/s.md": "about [[a|the A page]]\n",
  });
  expect(lintWiki(dir)).toEqual({
    broken: [],
    orphans: [],
    unindexed: [],
    indexMissing: [],
    contradictions: [],
  });
});

test("reports a link to no page, with the file that holds it", () => {
  const dir = wiki({
    "index.md": "- [[a]]\n",
    "pages/a.md": "[[ghost#part]]\n",
  });
  expect(lintWiki(dir).broken).toEqual([{ file: "pages/a.md", slug: "ghost" }]);
});

test("an index entry with no page is index drift, not a broken link", () => {
  const dir = wiki({ "index.md": "- [[gone]]\n" });
  const r = lintWiki(dir);
  expect(r.indexMissing).toEqual(["gone"]);
  expect(r.broken).toEqual([]);
});

test("reports orphans and pages missing from the index", () => {
  const dir = wiki({
    "index.md": "- [[a]]\n",
    "pages/a.md": "[[b]]\n",
    "pages/b.md": "x\n",
    "pages/c.md": "[[c]]\n",
  });
  const r = lintWiki(dir);
  expect(r.unindexed).toEqual(["b", "c"]);
  expect(r.orphans).toEqual(["c"]);
});

test("ignores links inside raw sources", () => {
  const dir = wiki({ "index.md": "", "raw/2026-01-01-x.md": "[[nowhere]]\n" });
  expect(lintWiki(dir).broken).toEqual([]);
});

test("ignores links inside inline code and code fences", () => {
  const dir = wiki({
    "index.md": "Format: `- [[slug]] — summary`\n\n```\n[[fenced]]\n```\n",
  });
  const r = lintWiki(dir);
  expect(r.indexMissing).toEqual([]);
  expect(r.broken).toEqual([]);
});

test("lists open contradiction callouts", () => {
  const dir = wiki({
    "index.md": "- [[a]]\n",
    "pages/a.md": "> [!contradiction]\n> x\n",
  });
  expect(lintWiki(dir).contradictions).toEqual(["pages/a.md"]);
});

test("the CLI exits 1 on findings and 0 when clean", () => {
  const run = (dir: string) =>
    Bun.spawnSync(["bun", join(import.meta.dir, "lint.ts"), dir]);
  expect(run(wiki({ "index.md": "- [[gone]]\n" })).exitCode).toBe(1);
  expect(run(wiki({ "index.md": "" })).exitCode).toBe(0);
});
