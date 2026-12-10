export type Source = "local-native" | "local-tsserver" | "global-native";

export type Lookups = {
  localTypescript: (dir: string) => string | null;
  which: (name: string, pathDir?: string) => string | null;
  tscVersion: (bin: string) => string | null;
  parent: (dir: string) => string;
  join: (...parts: string[]) => string;
};

export type Resolution =
  | { command: string; args: string[]; source: Source; warning?: string }
  | { error: string };

const NO_TS7 =
  "tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.";

function major(version: string): number | null {
  const head = version.split(".")[0] ?? "";
  return /^\d+$/.test(head) ? Number(head) : null;
}

function findLocal(
  projectDir: string,
  lookups: Lookups,
): { dir: string; version: string; major: number } | null {
  let dir = projectDir;
  for (;;) {
    const version = lookups.localTypescript(dir);
    if (version !== null) {
      const m = major(version);
      return m === null ? null : { dir, version, major: m };
    }
    const up = lookups.parent(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function globalNative(lookups: Lookups): Resolution {
  const tsc = lookups.which("tsc");
  const version = tsc === null ? null : lookups.tscVersion(tsc);
  const m = version === null ? null : major(version);
  if (tsc !== null && m !== null && m >= 7) {
    return {
      command: tsc,
      args: ["--lsp", "--stdio"],
      source: "global-native",
    };
  }
  return { error: NO_TS7 };
}

export function resolveServer(
  projectDir: string,
  lookups: Lookups,
): Resolution {
  const local = findLocal(projectDir, lookups);
  if (local === null) return globalNative(lookups);
  if (local.major >= 7) {
    const tsc = lookups.which(
      "tsc",
      lookups.join(local.dir, "node_modules", ".bin"),
    );
    if (tsc !== null)
      return {
        command: tsc,
        args: ["--lsp", "--stdio"],
        source: "local-native",
      };
    return globalNative(lookups);
  }
  const tls = lookups.which("typescript-language-server");
  if (tls !== null)
    return { command: tls, args: ["--stdio"], source: "local-tsserver" };
  const fallback = globalNative(lookups);
  if ("error" in fallback) return fallback;
  return {
    ...fallback,
    warning: `tslsp: this project uses TypeScript ${local.version}, which needs typescript-language-server. It is not on PATH, so the TypeScript 7 server is used and its diagnostics can differ. Install it: npm install -g typescript-language-server`,
  };
}
