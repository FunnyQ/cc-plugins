import { expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LAUNCH = join(import.meta.dir, "launch.ts");
const ERROR =
  "tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.";
const WINDOWS = process.platform === "win32";

const scratch = () => mkdtempSync(join(tmpdir(), "tslsp-"));

function fakeProject(version: string, tscScript?: string): string {
  const dir = scratch();
  mkdirSync(join(dir, "node_modules", "typescript"), { recursive: true });
  writeFileSync(
    join(dir, "node_modules", "typescript", "package.json"),
    JSON.stringify({ version }),
  );
  if (tscScript !== undefined) {
    mkdirSync(join(dir, "node_modules", ".bin"), { recursive: true });
    const tsc = join(dir, "node_modules", ".bin", "tsc");
    writeFileSync(tsc, "#!/bin/sh\n" + tscScript + "\n");
    chmodSync(tsc, 0o755);
  }
  return dir;
}

function launch(
  project: string,
  pathValue: string,
  stdin: "ignore" | "pipe" = "ignore",
) {
  return Bun.spawn([process.execPath, LAUNCH], {
    env: { CLAUDE_PROJECT_DIR: project, PATH: pathValue },
    stdin,
    stdout: "pipe",
    stderr: "pipe",
  });
}

async function readUntil(
  stream: ReadableStream<Uint8Array>,
  needle: string,
  ms: number,
): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + ms;
  while (!text.includes(needle) && Date.now() < deadline) {
    const chunk = await Promise.race([
      reader.read(),
      Bun.sleep(deadline - Date.now()).then(() => null),
    ]);
    if (chunk === null || chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
  }
  reader.releaseLock();
  return text;
}

const exitsWithin = (proc: { exited: Promise<number> }, ms: number) =>
  Promise.race([proc.exited.then(() => true), Bun.sleep(ms).then(() => false)]);

test("manifest lspServers keys are all documented and match the contract", () => {
  const manifest = JSON.parse(
    readFileSync(
      join(import.meta.dir, "..", ".claude-plugin", "plugin.json"),
      "utf8",
    ),
  );
  const documented = [
    "command",
    "args",
    "extensionToLanguage",
    "transport",
    "env",
    "initializationOptions",
    "settings",
    "workspaceFolder",
    "startupTimeout",
    "shutdownTimeout",
    "requestTimeout",
    "restartOnCrash",
    "maxRestarts",
    "diagnostics",
  ];
  const entry = manifest.lspServers.tslsp;
  for (const key of Object.keys(entry)) expect(documented).toContain(key);
  expect(entry.command).toBe("bun");
  expect(entry.args).toEqual(["${CLAUDE_PLUGIN_ROOT}/scripts/launch.ts"]);
  expect(Object.keys(entry.extensionToLanguage).sort()).toEqual(
    [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"].sort(),
  );
  expect(manifest).toEqual({
    name: "tslsp",
    version: "0.1.0",
    description:
      "TypeScript LSP for Claude Code that picks the server matching the project: the project's own TypeScript when it has one, the TypeScript 7 native server otherwise. Claude Code only.",
    author: { name: "Q" },
    license: "MIT",
    keywords: ["typescript", "lsp", "language-server", "tsc"],
    lspServers: {
      tslsp: {
        command: "bun",
        args: ["${CLAUDE_PLUGIN_ROOT}/scripts/launch.ts"],
        extensionToLanguage: {
          ".ts": "typescript",
          ".tsx": "typescriptreact",
          ".js": "javascript",
          ".jsx": "javascriptreact",
          ".mts": "typescript",
          ".cts": "typescript",
          ".mjs": "javascript",
          ".cjs": "javascript",
        },
        maxRestarts: 1,
      },
    },
  });
});

test("with no typescript anywhere it writes the error to stderr and exits 1", async () => {
  const project = scratch();
  const emptyPath = scratch();
  try {
    const proc = launch(project, emptyPath);
    const [code, out, err] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    expect(code).toBe(1);
    expect(out.length).toBe(0);
    expect(err).toBe(ERROR + "\n");
  } finally {
    rmSync(project, { recursive: true, force: true });
    rmSync(emptyPath, { recursive: true, force: true });
  }
});

test.skipIf(WINDOWS)(
  "posix only: row 1 runs the local tsc with --lsp --stdio in the project dir",
  async () => {
    const project = fakeProject("7.0.0", 'echo "$@" >&2; pwd >&2; exit 7');
    const emptyPath = scratch();
    try {
      const proc = launch(project, emptyPath + ":/bin:/usr/bin");
      const [code, out, err] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      expect(code).toBe(7);
      expect(out.length).toBe(0);
      expect(err).toContain("--lsp --stdio");
      const cwd = err.trim().split("\n").at(-1) ?? "";
      expect(realpathSync(cwd)).toBe(realpathSync(project));
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(emptyPath, { recursive: true, force: true });
    }
  },
  15000,
);

function realTsc7(): boolean {
  const tsc = Bun.which("tsc");
  if (tsc === null) return false;
  try {
    const r = Bun.spawnSync([tsc, "--version"], {
      timeout: 5000,
      killSignal: "SIGKILL",
    });
    const m = /(\d+)\.\d+\.\d+/.exec(r.stdout.toString());
    return r.exitCode === 0 && m !== null && Number(m[1]) >= 7;
  } catch {
    return false;
  }
}

test.skipIf(!realTsc7())(
  "only with global tsc 7 on PATH: the real server answers initialize and stops on SIGTERM",
  async () => {
    const project = scratch();
    const proc = Bun.spawn([process.execPath, LAUNCH], {
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
    });
    try {
      const body = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { processId: null, rootUri: null, capabilities: {} },
      });
      proc.stdin.write(
        `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
      );
      await proc.stdin.flush();
      expect(await readUntil(proc.stdout, "typescript-go", 10000)).toContain(
        "typescript-go",
      );
      proc.kill("SIGTERM");
      expect(await exitsWithin(proc, 5000)).toBe(true);
    } finally {
      if (proc.exitCode === null && proc.signalCode === null) {
        proc.kill("SIGTERM");
        if (!(await exitsWithin(proc, 3000))) proc.kill("SIGKILL");
        await proc.exited;
      }
      rmSync(project, { recursive: true, force: true });
    }
  },
  30000,
);

test.skipIf(WINDOWS)(
  "posix only: a child ended by a signal makes the launcher exit 1",
  async () => {
    const project = fakeProject("7.0.0", "kill -TERM $$");
    const emptyPath = scratch();
    try {
      const proc = launch(project, emptyPath + ":/bin:/usr/bin");
      expect(await proc.exited).toBe(1);
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(emptyPath, { recursive: true, force: true });
    }
  },
  15000,
);

test.skipIf(WINDOWS)(
  "posix only: SIGTERM to the launcher reaches the child",
  async () => {
    const project = fakeProject(
      "7.0.0",
      "trap 'echo got-term >&2; kill $!; exit 0' TERM; echo ready >&2; sleep 30 & wait",
    );
    const emptyPath = scratch();
    try {
      const proc = launch(project, emptyPath + ":/bin:/usr/bin");
      const reader = proc.stderr.getReader();
      const decoder = new TextDecoder();
      let err = "";
      const drained = (async () => {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) return;
          err += decoder.decode(chunk.value, { stream: true });
        }
      })();
      const deadline = Date.now() + 5000;
      while (!err.includes("ready") && Date.now() < deadline)
        await Bun.sleep(20);
      expect(err).toContain("ready");
      proc.kill("SIGTERM");
      expect(await exitsWithin(proc, 5000)).toBe(true);
      expect(proc.exitCode).toBe(0);
      await Promise.race([drained, Bun.sleep(2000)]);
      expect(err).toContain("got-term");
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(emptyPath, { recursive: true, force: true });
    }
  },
  15000,
);

test.skipIf(WINDOWS)(
  "posix only: the row 3 warning goes to stderr, never stdout",
  async () => {
    const project = fakeProject("5.9.3");
    const binDir = scratch();
    try {
      const tsc = join(binDir, "tsc");
      writeFileSync(
        tsc,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "Version 7.0.0"; fi\nexit 0\n',
      );
      chmodSync(tsc, 0o755);
      const proc = launch(project, binDir + ":/bin:/usr/bin");
      const [code, out, err] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      expect(code).toBe(0);
      expect(out.length).toBe(0);
      expect(err).toBe(
        "tslsp: this project uses TypeScript 5.9.3, which needs typescript-language-server. It is not on PATH, so the TypeScript 7 server is used and its diagnostics can differ. Install it: npm install -g typescript-language-server\n",
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(binDir, { recursive: true, force: true });
    }
  },
  15000,
);
