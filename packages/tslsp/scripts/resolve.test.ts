import { describe, expect, test } from "bun:test";
import path from "node:path";
import { resolveServer, type Lookups } from "./resolve.ts";

const ERROR =
  "tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.";
const warning = (version: string) =>
  `tslsp: this project uses TypeScript ${version}, which needs typescript-language-server. It is not on PATH, so the TypeScript 7 server is used and its diagnostics can differ. Install it: npm install -g typescript-language-server`;

type Fake = {
  local?: Record<string, string>;
  dirBins?: Record<string, Record<string, string>>;
  path?: Record<string, string>;
  versions?: Record<string, string>;
  platform?: typeof path.posix;
};

function lookups(f: Fake): Lookups {
  const p = f.platform ?? path.posix;
  return {
    localTypescript: (dir) => f.local?.[dir] ?? null,
    which: (name, pathDir) =>
      pathDir === undefined
        ? (f.path?.[name] ?? null)
        : (f.dirBins?.[pathDir]?.[name] ?? null),
    tscVersion: (bin) => f.versions?.[bin] ?? null,
    parent: p.dirname,
    join: p.join,
  };
}

describe("resolveServer", () => {
  test("row 1: local 7 with tsc in .bin is local-native", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        local: { "/repo": "7.0.2" },
        dirBins: {
          "/repo/node_modules/.bin": { tsc: "/repo/node_modules/.bin/tsc" },
        },
      }),
    );
    expect(r).toEqual({
      command: "/repo/node_modules/.bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "local-native",
    });
  });

  test("row 2: local 5 with typescript-language-server on PATH is local-tsserver", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        local: { "/repo": "5.9.3" },
        path: {
          "typescript-language-server": "/usr/bin/typescript-language-server",
        },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/typescript-language-server",
      args: ["--stdio"],
      source: "local-tsserver",
    });
  });

  test("row 3 to row 4: local 5, no tsserver, global tsc 7 warns", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        local: { "/repo": "5.9.3" },
        path: { tsc: "/usr/bin/tsc" },
        versions: { "/usr/bin/tsc": "7.0.2" },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "global-native",
      warning: warning("5.9.3"),
    });
    expect((r as { warning: string }).warning).toBe(
      "tslsp: this project uses TypeScript 5.9.3, which needs typescript-language-server. It is not on PATH, so the TypeScript 7 server is used and its diagnostics can differ. Install it: npm install -g typescript-language-server",
    );
  });

  test("row 3 to row 5: local 5, no tsserver, no global tsc errors without warning", () => {
    const r = resolveServer("/repo", lookups({ local: { "/repo": "5.9.3" } }));
    expect(r).toEqual({ error: ERROR });
    expect("warning" in r).toBe(false);
  });

  test("row 4: no local, global tsc 7 is global-native without warning", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        path: { tsc: "/usr/bin/tsc" },
        versions: { "/usr/bin/tsc": "7.0.2" },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "global-native",
    });
    expect("warning" in r).toBe(false);
  });

  test("row 5: no local with global tsc 5, and no local with no tsc, both error", () => {
    expect(
      resolveServer(
        "/repo",
        lookups({
          path: { tsc: "/usr/bin/tsc" },
          versions: { "/usr/bin/tsc": "5.9.3" },
        }),
      ),
    ).toEqual({ error: ERROR });
    expect(resolveServer("/repo", lookups({}))).toEqual({ error: ERROR });
    expect(ERROR).toBe(
      "tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.",
    );
  });

  test("local 7 without tsc in .bin falls through to row 4 without warning", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        local: { "/repo": "7.0.2" },
        path: { tsc: "/usr/bin/tsc" },
        versions: { "/usr/bin/tsc": "7.0.2" },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "global-native",
    });
  });

  test("walks up to the first directory holding typescript", () => {
    const r = resolveServer(
      "/repo/packages/app",
      lookups({
        local: { "/repo": "7.0.2" },
        dirBins: {
          "/repo/node_modules/.bin": { tsc: "/repo/node_modules/.bin/tsc" },
        },
      }),
    );
    expect(r).toEqual({
      command: "/repo/node_modules/.bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "local-native",
    });
  });

  test("the first hit wins over a shallower copy", () => {
    const r = resolveServer(
      "/repo/packages/app",
      lookups({
        local: { "/repo/packages/app": "5.9.3", "/repo": "7.0.2" },
        dirBins: {
          "/repo/node_modules/.bin": { tsc: "/repo/node_modules/.bin/tsc" },
        },
        path: {
          "typescript-language-server": "/usr/bin/typescript-language-server",
        },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/typescript-language-server",
      args: ["--stdio"],
      source: "local-tsserver",
    });
  });

  test("a malformed local version counts as no local typescript", () => {
    const r = resolveServer(
      "/repo",
      lookups({
        local: { "/repo": "next" },
        path: {
          tsc: "/usr/bin/tsc",
          "typescript-language-server": "/usr/bin/typescript-language-server",
        },
        versions: { "/usr/bin/tsc": "7.0.2" },
      }),
    );
    expect(r).toEqual({
      command: "/usr/bin/tsc",
      args: ["--lsp", "--stdio"],
      source: "global-native",
    });
  });

  test("windows paths (injected path.win32 lookups, not a Windows run)", () => {
    const r = resolveServer(
      "C:\\repo\\app",
      lookups({
        platform: path.win32,
        local: { "C:\\repo": "7.0.2" },
        dirBins: {
          "C:\\repo\\node_modules\\.bin": {
            tsc: "C:\\repo\\node_modules\\.bin\\tsc.cmd",
          },
        },
      }),
    );
    expect(r).toEqual({
      command: "C:\\repo\\node_modules\\.bin\\tsc.cmd",
      args: ["--lsp", "--stdio"],
      source: "local-native",
    });

    const probed: string[] = [];
    const base = lookups({ platform: path.win32 });
    const none = resolveServer("C:\\repo\\app", {
      ...base,
      localTypescript: (dir) => (probed.push(dir), null),
    });
    expect(none).toEqual({ error: ERROR });
    expect(probed).toEqual(["C:\\repo\\app", "C:\\repo", "C:\\"]);
  });
});
