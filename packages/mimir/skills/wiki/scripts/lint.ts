#!/usr/bin/env bun
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";

export type LintReport = {
  broken: { file: string; slug: string }[];
  orphans: string[];
  unindexed: string[];
  indexMissing: string[];
  contradictions: string[];
};

const LINK = /\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g;

function markdownFiles(dir: string, skip: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return p === skip ? [] : markdownFiles(p, skip);
    return e.name.endsWith(".md") ? [p] : [];
  });
}

export function lintWiki(wiki: string): LintReport {
  const pages = ["pages", "sources"].flatMap((d) =>
    markdownFiles(join(wiki, d), ""),
  );
  const slugs = new Set(pages.map((p) => basename(p, ".md")));
  const index = join(wiki, "index.md");
  const inbound = new Map<string, Set<string>>();
  const indexed = new Set<string>();
  const report: LintReport = {
    broken: [],
    orphans: [],
    unindexed: [],
    indexMissing: [],
    contradictions: [],
  };

  for (const file of markdownFiles(wiki, join(wiki, "raw"))) {
    const text = readFileSync(file, "utf8")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`\n]*`/g, "");
    const rel = relative(wiki, file).split(sep).join("/");
    if (/^>\s*\[!contradiction\]/im.test(text)) report.contradictions.push(rel);
    for (const [, raw] of text.matchAll(LINK)) {
      const slug = raw.trim();
      if (file === index) indexed.add(slug);
      else if (!slugs.has(slug)) report.broken.push({ file: rel, slug });
      if (basename(file, ".md") !== slug)
        (inbound.get(slug) ?? inbound.set(slug, new Set()).get(slug)!).add(rel);
    }
  }

  const sorted = [...slugs].sort();
  report.unindexed = sorted.filter((s) => !indexed.has(s));
  report.orphans = sorted.filter((s) => !inbound.has(s));
  report.indexMissing = [...indexed].filter((s) => !slugs.has(s)).sort();
  report.contradictions.sort();
  report.broken.sort(
    (a, b) => a.file.localeCompare(b.file) || a.slug.localeCompare(b.slug),
  );
  return report;
}

if (import.meta.main) {
  const wiki = Bun.argv[2];
  if (!wiki || !existsSync(wiki)) {
    console.error("usage: lint.ts <wiki dir>");
    process.exit(2);
  }
  const r = lintWiki(wiki);
  const sections: [string, string[]][] = [
    ["Broken links", r.broken.map((b) => `${b.file}: [[${b.slug}]]`)],
    ["Orphan pages (no inbound link)", r.orphans],
    ["Pages missing from index.md", r.unindexed],
    ["Index entries with no page", r.indexMissing],
    ["Open contradictions", r.contradictions],
  ];
  let count = 0;
  for (const [title, items] of sections) {
    if (!items.length) continue;
    count += items.length;
    console.log(`## ${title}\n${items.map((i) => `- ${i}`).join("\n")}\n`);
  }
  if (count) process.exit(1);
  console.log("clean");
}
