import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configPath,
  initConfig,
  loadConfig,
  resolveConfig,
  updateConfig,
} from "./config";

const home = mkdtempSync(join(tmpdir(), "mimir-config-"));
mkdirSync(join(home, "notes"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe("configPath", () => {
  test("lives under the q-lab cc-plugins config root", () => {
    expect(configPath("/u")).toBe(
      join("/u", ".config", "q-lab", "cc-plugins", "mimir", "config.json"),
    );
  });
});

describe("resolveConfig", () => {
  test("expands ~ and fills every default", () => {
    expect(resolveConfig({ home: "~/notes" }, home)).toEqual({
      ok: true,
      config: {
        home: join(home, "notes"),
        wiki: join(home, "notes", "wiki"),
        decisions: "decisions",
        language: "English",
        standards: ".reflection/review-instructions.md",
        backlog: ".reflection/backlog",
        notes: ".reflection/notes",
        globalRules: null,
      },
    });
  });

  test("resolves wiki against home and keeps decisions repo-relative", () => {
    const r = resolveConfig(
      {
        home: join(home, "notes"),
        wiki: "kb/main",
        decisions: "docs/decisions",
        language: "zh-TW",
      },
      home,
    );
    expect(r.ok && r.config.wiki).toBe(join(home, "notes", "kb", "main"));
    expect(r.ok && r.config.decisions).toBe("docs/decisions");
    expect(r.ok && r.config.language).toBe("zh-TW");
  });

  test("defaults the global-rules budget when only dir is set", () => {
    const r = resolveConfig(
      { home: "~/notes", globalRules: { dir: "~/rules" } },
      home,
    );
    expect(r.ok && r.config.globalRules).toEqual({
      dir: join(home, "rules"),
      maxRules: 40,
      maxWords: 700,
    });
  });

  test("reads globalRules: null as switched off", () => {
    const r = resolveConfig({ home: "~/notes", globalRules: null }, home);
    expect(r.ok && r.config.globalRules).toBeNull();
  });

  test("refuses a missing home", () => {
    expect(resolveConfig({}, home)).toMatchObject({ ok: false });
  });

  test("refuses a home that is not a directory", () => {
    const r = resolveConfig({ home: "~/absent" }, home);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain(join(home, "absent"));
  });

  test.each(["notes", "./notes", "~other/notes"])(
    "refuses a home that depends on the cwd: %p",
    (h) => {
      expect(resolveConfig({ home: h }, home)).toMatchObject({ ok: false });
    },
  );

  test.each(["", "..", "../x", "a/../../x", "/tmp/kb", "~/kb", "."])(
    "refuses wiki %p, which is not a subdirectory of home",
    (w) => {
      expect(resolveConfig({ home: "~/notes", wiki: w }, home)).toMatchObject({
        ok: false,
      });
    },
  );

  test.each(["", "../x", "/etc", "~/d"])(
    "refuses decisions %p, which is not inside the repo",
    (d) => {
      expect(
        resolveConfig({ home: "~/notes", decisions: d }, home),
      ).toMatchObject({ ok: false });
    },
  );

  test("refuses a relative globalRules.dir", () => {
    expect(
      resolveConfig({ home: "~/notes", globalRules: { dir: "rules" } }, home),
    ).toMatchObject({ ok: false });
  });

  test("refuses a budget that is not a positive integer", () => {
    for (const g of [{ maxRules: "40" }, { maxRules: -1 }, { maxWords: 0.5 }])
      expect(
        resolveConfig(
          { home: "~/notes", globalRules: { dir: "~/r", ...g } },
          home,
        ),
      ).toMatchObject({ ok: false });
  });

  test("refuses a field of the wrong type", () => {
    expect(resolveConfig({ home: "~/notes", wiki: 3 }, home)).toMatchObject({
      ok: false,
    });
    expect(
      resolveConfig({ home: "~/notes", language: "" }, home),
    ).toMatchObject({ ok: false });
  });
});

describe("standards", () => {
  test("keeps a repo-relative reviewer standards file", () => {
    const r = resolveConfig(
      { home: "~/notes", standards: "docs/CODING_STANDARDS.md" },
      home,
    );
    expect(r.ok && r.config.standards).toBe("docs/CODING_STANDARDS.md");
  });

  test.each(["", "../x.md", "/etc/x.md", "~/x.md"])(
    "refuses standards %p, which is not inside the repo",
    (s) => {
      expect(
        resolveConfig({ home: "~/notes", standards: s }, home),
      ).toMatchObject({ ok: false });
    },
  );
});

describe("backlog", () => {
  test("keeps a repo-relative backlog directory", () => {
    const r = resolveConfig({ home: "~/notes", backlog: "docs/todo" }, home);
    expect(r.ok && r.config.backlog).toBe("docs/todo");
  });

  test.each(["", "../x", "/tmp/b", "~/b"])(
    "refuses backlog %p, which is not inside the repo",
    (b) => {
      expect(
        resolveConfig({ home: "~/notes", backlog: b }, home),
      ).toMatchObject({ ok: false });
    },
  );
});

describe("notes", () => {
  test("keeps a repo-relative notes directory", () => {
    const r = resolveConfig({ home: "~/notes", notes: "docs/agent" }, home);
    expect(r.ok && r.config.notes).toBe("docs/agent");
  });

  test.each(["", "../x", "/tmp/n", "~/n"])(
    "refuses notes %p, which is not inside the repo",
    (n) => {
      expect(resolveConfig({ home: "~/notes", notes: n }, home)).toMatchObject({
        ok: false,
      });
    },
  );
});

describe("loadConfig", () => {
  test("reports a missing file as missing, not invalid", () => {
    const u = mkdtempSync(join(home, "u-"));
    expect(loadConfig(u)).toMatchObject({ ok: false, missing: true });
  });

  test("reports bad JSON as invalid", () => {
    const u = mkdtempSync(join(home, "u-"));
    mkdirSync(join(configPath(u), ".."), { recursive: true });
    writeFileSync(configPath(u), "{");
    expect(loadConfig(u)).toMatchObject({ ok: false, missing: false });
  });
});

describe("initConfig", () => {
  test("writes the config and scaffolds an empty wiki", () => {
    const u = mkdtempSync(join(home, "u-"));
    mkdirSync(join(u, "repo"));
    const r = initConfig({ home: "~/repo", language: "zh-TW" }, u);
    expect(r.ok).toBe(true);
    expect(JSON.parse(readFileSync(configPath(u), "utf8"))).toEqual({
      home: "~/repo",
      language: "zh-TW",
    });
    for (const p of ["index.md", "log.md", "pages", "sources", "raw"])
      expect(existsSync(join(u, "repo", "wiki", p))).toBe(true);
  });

  test("keeps an existing wiki's files", () => {
    const u = mkdtempSync(join(home, "u-"));
    mkdirSync(join(u, "repo", "wiki"), { recursive: true });
    writeFileSync(join(u, "repo", "wiki", "index.md"), "mine");
    initConfig({ home: "~/repo" }, u);
    expect(readFileSync(join(u, "repo", "wiki", "index.md"), "utf8")).toBe(
      "mine",
    );
  });

  test("refuses to overwrite an existing config", () => {
    const u = mkdtempSync(join(home, "u-"));
    mkdirSync(join(u, "repo"));
    initConfig({ home: "~/repo" }, u);
    expect(initConfig({ home: "~/repo" }, u)).toMatchObject({ ok: false });
  });

  test("writes nothing for an invalid config", () => {
    const u = mkdtempSync(join(home, "u-"));
    expect(initConfig({ home: "~/absent" }, u)).toMatchObject({ ok: false });
    expect(existsSync(configPath(u))).toBe(false);
  });
});

describe("updateConfig", () => {
  const setup = () => {
    const u = mkdtempSync(join(home, "u-"));
    mkdirSync(join(u, "repo"));
    mkdirSync(join(u, "other"));
    initConfig({ home: "~/repo", language: "zh-TW" }, u);
    return u;
  };
  const saved = (u: string) => JSON.parse(readFileSync(configPath(u), "utf8"));

  test("merges the change and keeps every other field", () => {
    const u = setup();
    expect(updateConfig({ wiki: "kb" }, u).ok).toBe(true);
    expect(saved(u)).toEqual({ home: "~/repo", language: "zh-TW", wiki: "kb" });
    expect(existsSync(join(u, "repo", "kb", "index.md"))).toBe(true);
  });

  test("scaffolds the wiki in a new home", () => {
    const u = setup();
    updateConfig({ home: "~/other" }, u);
    expect(existsSync(join(u, "other", "wiki", "log.md"))).toBe(true);
  });

  test("removes a field set to null", () => {
    const u = setup();
    updateConfig({ globalRules: { dir: "~/repo" } }, u);
    updateConfig({ globalRules: null }, u);
    expect(saved(u).globalRules).toBeUndefined();
  });

  test("writes nothing for an invalid change", () => {
    const u = setup();
    expect(updateConfig({ wiki: "../x" }, u)).toMatchObject({ ok: false });
    expect(saved(u)).toEqual({ home: "~/repo", language: "zh-TW" });
  });

  test("refuses when there is no config yet", () => {
    const u = mkdtempSync(join(home, "u-"));
    expect(updateConfig({ language: "en" }, u)).toMatchObject({ ok: false });
  });
});
