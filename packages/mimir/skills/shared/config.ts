#!/usr/bin/env bun
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export type MimirConfig = {
  home: string;
  wiki: string;
  decisions: string;
  language: string;
  standards: string;
  backlog: string;
  notes: string;
  globalRules: { dir: string; maxRules: number; maxWords: number } | null;
};

export type Resolved =
  { ok: true; config: MimirConfig } | { ok: false; error: string };
export type Loaded = Resolved | { ok: false; error: string; missing: boolean };

export const configPath = (userHome: string) =>
  join(userHome, ".config", "q-lab", "cc-plugins", "mimir", "config.json");

const anchored = (p: string, userHome: string): string | null =>
  p === "~" || p.startsWith("~/")
    ? resolve(userHome + p.slice(1))
    : isAbsolute(p)
      ? resolve(p)
      : null;

const isSubpath = (p: string) => {
  if (!p || p.startsWith("~") || isAbsolute(p)) return false;
  const rel = relative("/r", join("/r", p));
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith("../") &&
    !rel.startsWith("..\\")
  );
};

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const isCount = (n: unknown) =>
  typeof n === "number" && Number.isInteger(n) && n > 0;

export function resolveConfig(raw: unknown, userHome: string): Resolved {
  const fail = (error: string): Resolved => ({ ok: false, error });
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return fail("config is not a JSON object");
  const r = raw as Record<string, unknown>;

  if (typeof r.home !== "string" || !r.home)
    return fail('"home" must be the path of your home repo');
  const home = anchored(r.home, userHome);
  if (!home) return fail(`"home" must be absolute or start with ~/: ${r.home}`);
  if (!isDir(home)) return fail(`"home" is not a directory: ${home}`);

  const wiki = r.wiki ?? "wiki";
  if (typeof wiki !== "string" || !isSubpath(wiki))
    return fail(
      '"wiki" must be a subdirectory of "home", written relative to it',
    );
  const decisions = r.decisions ?? "decisions";
  if (typeof decisions !== "string" || !isSubpath(decisions))
    return fail(
      '"decisions" must be a subdirectory written relative to each repo',
    );
  const language = r.language ?? "English";
  if (typeof language !== "string" || !language.trim())
    return fail('"language" must be a language name or tag, such as "zh-TW"');
  const standards = r.standards ?? ".reflection/review-instructions.md";
  if (typeof standards !== "string" || !isSubpath(standards))
    return fail('"standards" must be a file written relative to each repo');
  const backlog = r.backlog ?? ".reflection/backlog";
  if (typeof backlog !== "string" || !isSubpath(backlog))
    return fail('"backlog" must be a directory written relative to each repo');
  const notes = r.notes ?? ".reflection/notes";
  if (typeof notes !== "string" || !isSubpath(notes))
    return fail('"notes" must be a directory written relative to each repo');

  let globalRules: MimirConfig["globalRules"] = null;
  if (r.globalRules != null) {
    const g = r.globalRules as Record<string, unknown>;
    if (typeof g !== "object" || typeof g.dir !== "string")
      return fail('"globalRules.dir" must be a path');
    const dir = anchored(g.dir, userHome);
    if (!dir)
      return fail(
        `"globalRules.dir" must be absolute or start with ~/: ${g.dir}`,
      );
    const maxRules = g.maxRules ?? 40;
    const maxWords = g.maxWords ?? 700;
    if (!isCount(maxRules) || !isCount(maxWords))
      return fail(
        '"globalRules.maxRules" and "globalRules.maxWords" must be positive integers',
      );
    globalRules = {
      dir,
      maxRules: maxRules as number,
      maxWords: maxWords as number,
    };
  }

  return {
    ok: true,
    config: {
      home,
      wiki: join(home, wiki),
      decisions,
      language,
      standards,
      backlog,
      notes,
      globalRules,
    },
  };
}

export function loadConfig(userHome: string): Loaded {
  const path = configPath(userHome);
  if (!existsSync(path))
    return { ok: false, missing: true, error: `no config at ${path}` };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return {
      ok: false,
      missing: false,
      error: `${path} is not valid JSON: ${(e as Error).message}`,
    };
  }
  const r = resolveConfig(raw, userHome);
  return r.ok ? r : { ...r, missing: false, error: `${path}: ${r.error}` };
}

function writeConfig(raw: Record<string, unknown>, userHome: string): Resolved {
  const r = resolveConfig(raw, userHome);
  if (!r.ok) return r;
  const path = configPath(userHome);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(raw, null, 2) + "\n");
  for (const d of ["pages", "sources", "raw"])
    mkdirSync(join(r.config.wiki, d), { recursive: true });
  const seed = (name: string, text: string) => {
    const p = join(r.config.wiki, name);
    if (!existsSync(p)) writeFileSync(p, text);
  };
  seed("index.md", "# Wiki index\n\n## Sources\n\n## Pages\n");
  seed("log.md", "# Wiki log\n");
  return r;
}

export function initConfig(
  raw: Record<string, unknown>,
  userHome: string,
): Resolved {
  const path = configPath(userHome);
  if (existsSync(path))
    return { ok: false, error: `${path} already exists; use set to change it` };
  return writeConfig(raw, userHome);
}

export function updateConfig(
  changes: Record<string, unknown>,
  userHome: string,
): Resolved {
  const path = configPath(userHome);
  if (!existsSync(path))
    return { ok: false, error: `no config at ${path}; use init first` };
  let current: Record<string, unknown>;
  try {
    current = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return {
      ok: false,
      error: `${path} is not valid JSON: ${(e as Error).message}; fix or delete it by hand`,
    };
  }
  const next = { ...current };
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) delete next[k];
    else next[k] = v;
  }
  return writeConfig(next, userHome);
}

const FLAGS: Record<string, string> = {
  "--home": "home",
  "--wiki": "wiki",
  "--decisions": "decisions",
  "--language": "language",
  "--standards": "standards",
  "--backlog": "backlog",
  "--notes": "notes",
  "--global-rules": "globalRules",
};

function parseFlags(args: string[]): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = FLAGS[args[i]];
    const value = args[i + 1];
    if (!key || value === undefined) {
      console.error(
        `mimir: unknown or empty flag ${args[i]}; use ${Object.keys(FLAGS).join(", ")}`,
      );
      process.exit(1);
    }
    raw[key] =
      value === "default"
        ? null
        : key === "globalRules"
          ? { dir: value }
          : value;
  }
  return raw;
}

if (import.meta.main) {
  const [cmd, ...rest] = Bun.argv.slice(2);
  if (cmd === "init" || cmd === "set") {
    const flags = parseFlags(rest);
    const r =
      cmd === "init"
        ? initConfig(
            Object.fromEntries(
              Object.entries(flags).filter(([, v]) => v !== null),
            ),
            homedir(),
          )
        : updateConfig(flags, homedir());
    if (!r.ok) {
      console.error(`mimir: ${r.error}`);
      process.exit(1);
    }
    console.log(JSON.stringify(r.config, null, 2));
  } else {
    const r = loadConfig(homedir());
    if (r.ok) console.log(JSON.stringify(r.config, null, 2));
    else if ("missing" in r && r.missing) {
      console.error(`mimir: not set up yet (${r.error}). Run /mimir:setup.`);
      process.exit(3);
    } else {
      console.error(`mimir: ${r.error}`);
      process.exit(1);
    }
  }
}
