import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bakeConfig,
  bakedScriptPath,
  bakeOrchestrator,
  readPipedInput,
} from "./bake-orchestrator";

const SCRIPT = join(import.meta.dir, "bake-orchestrator.ts");
const DOC = await readFile(
  join(import.meta.dir, "..", "references", "orchestrator.md"),
  "utf-8",
);

const scouted = (root: string) => ({
  slug: "my-plan",
  repoRoot: root,
  tasksDir: `${root}/docs/my-plan/tasks`,
  planPath: `${root}/docs/my-plan/PLAN.md`,
  logFile: `${root}/docs/my-plan/.flightlog/run.jsonl`,
  planGoal: 'Ship it — costs $5, says "done"',
  scriptsDir: "/abs/flightplan/scripts",
  baseRef: "abc123",
});

describe("bakeOrchestrator", () => {
  test("bakes each value as a literal and keeps the field comment", () => {
    const script = bakeOrchestrator(DOC, {
      ...scouted("/r"),
      devEngine: "codex",
      maxAttempts: 5,
      resumeModelsRaw: null,
    });
    expect(script).toMatch(/^\s*repoRoot:\s*"\/r",\s*\/\/ ABSOLUTE/m);
    expect(script).toMatch(/^\s*devEngine:\s*"codex",/m);
    expect(script).toMatch(/^\s*maxAttempts:\s*5,/m);
    expect(script).toMatch(
      /^\s*planGoal:\s*"Ship it — costs \$5, says \\"done\\"",/m,
    );
    expect(script.startsWith("export const meta")).toBe(true);
  });

  test("produces a script that parses", () => {
    const script = bakeOrchestrator(DOC, scouted("/r")).replace(
      /^export const meta/m,
      "const meta",
    );
    expect(
      () => new Function(`return (async () => { ${script} })`),
    ).not.toThrow();
  });

  test("derives planDir from planPath so a nested plan reaches worktree.ts", () => {
    const script = bakeOrchestrator(DOC, {
      ...scouted("/r"),
      planPath: "/r/docs/site/legs/02-hub/PLAN.md",
    });
    expect(script).toMatch(/^\s*planDir:\s*"\/r\/docs\/site\/legs\/02-hub",/m);
    expect(script).toContain("--plan-dir ${CFG.planDir}");
  });

  test("refuses a missing required field, which would scout its placeholder tree as no work", () => {
    const { baseRef: _, ...values } = scouted("/r");
    expect(() => bakeOrchestrator(DOC, values)).toThrow(
      "missing required CFG fields: baseRef",
    );
  });

  test("refuses a relative path", () => {
    expect(() =>
      bakeOrchestrator(DOC, {
        ...scouted("/r"),
        logFile: "docs/my-plan/.flightlog/run.jsonl",
      }),
    ).toThrow("CFG.logFile must be an absolute path");
  });

  test("bake accepts a reentry object and a deferredScope string", () => {
    const script = bakeOrchestrator(DOC, {
      ...scouted("/r"),
      reentry: { "ui/01": { from: "verify", attempt: 4 } },
      deferredScope: "- [ ] works offline, see leg 3",
    });
    expect(script).toMatch(
      /^\s*reentry:\s*\{"ui\/01":\{"from":"verify","attempt":4\}\},\s*\/\/ /m,
    );
    expect(script).toMatch(
      /^\s*deferredScope:\s*"- \[ \] works offline, see leg 3",\s*\/\/ /m,
    );
    expect(
      () =>
        new Function(
          `return (async () => { ${script.replace(/^export const meta/m, "const meta")} })`,
        ),
    ).not.toThrow();
  });

  test("refuses a field the CFG block does not carry", () => {
    expect(() => bakeOrchestrator(DOC, { ...scouted("/r"), typo: 1 })).toThrow(
      "config field not found in orchestrator script: typo",
    );
  });
});

test("bakeConfig touches only the CFG block", () => {
  const script =
    "const CFG = {\n  dev: 'a', // c\n}\nconst MODEL = {\n  dev: { model: 'opus' },\n}";
  expect(bakeConfig(script, { dev: "'b'" })).toBe(
    "const CFG = {\n  dev: 'b', // c\n}\nconst MODEL = {\n  dev: { model: 'opus' },\n}",
  );
});

test("bakedScriptPath lands in the plan's .flightlog", () => {
  expect(bakedScriptPath("/r/docs/my-plan/PLAN.md")).toBe(
    join("/r/docs/my-plan", ".flightlog", "orchestrator.js"),
  );
});

test("CLI writes the script beside a self-ignore, so no inter-wave commit sweeps it in, and prints its path", async () => {
  const root = await mkdtemp(join(tmpdir(), "bake-orchestrator-"));
  try {
    const proc = Bun.spawn(["bun", SCRIPT], {
      stdin: new Blob([JSON.stringify(scouted(root))]),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, code] = await Promise.all([
      new Response(proc.stdout).text(),
      proc.exited,
    ]);
    const out = join(root, "docs", "my-plan", ".flightlog", "orchestrator.js");
    expect(code).toBe(0);
    expect(stdout.trim()).toBe(out);
    expect(await readFile(out, "utf-8")).toMatch(
      new RegExp(
        `^\\s*repoRoot:\\s*${RegExp.escape(JSON.stringify(root))},`,
        "m",
      ),
    );
    expect(
      await readFile(
        join(root, "docs", "my-plan", ".flightlog", ".gitignore"),
        "utf-8",
      ),
    ).toBe("*\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("CLI exits 1 with the reason on bad input", async () => {
  const proc = Bun.spawn(["bun", SCRIPT], {
    stdin: new Blob(["{}"]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stderr, code] = await Promise.all([
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  expect(code).toBe(1);
  expect(stderr).toContain("missing required CFG fields");
});

const silent = () => new ReadableStream<Uint8Array>({ start() {} });
const closed = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      if (text) controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });

describe("readPipedInput", () => {
  test("returns piped text", async () => {
    expect(await readPipedInput(closed('{"a":1}'), false, 50)).toBe('{"a":1}');
  });

  test("refuses a terminal, which would wait for typing forever", async () => {
    await expect(readPipedInput(closed("{}"), true, 50)).rejects.toThrow(
      "stdin is a terminal",
    );
  });

  test("refuses an open pipe that stays silent", async () => {
    await expect(readPipedInput(silent(), false, 50)).rejects.toThrow(
      "no CFG JSON on stdin",
    );
  });

  test("refuses a closed, empty stdin", async () => {
    await expect(readPipedInput(closed("  \n"), false, 50)).rejects.toThrow(
      "stdin is empty",
    );
  });
});

async function runCli(args: string[], stdin: "pipe" | Blob) {
  const proc = Bun.spawn(["bun", SCRIPT, ...args], {
    stdin,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, code };
}

test("CLI exits 1 with the usage when stdin is an open pipe that never writes", async () => {
  const { stderr, code } = await runCli([], "pipe");
  expect(code).toBe(1);
  expect(stderr).toContain("no CFG JSON on stdin");
  expect(stderr).toContain("--cfg <file>");
}, 15_000);

test("CLI exits 1 with the usage on an empty stdin", async () => {
  const { stderr, code } = await runCli([], new Blob([""]));
  expect(code).toBe(1);
  expect(stderr).toContain("stdin is empty");
  expect(stderr).toContain("--cfg <file>");
});

describe("CLI --cfg", () => {
  test("reads the CFG from the file and ignores a silent stdin", async () => {
    const root = await mkdtemp(join(tmpdir(), "bake-orchestrator-"));
    try {
      const cfg = join(root, "cfg.json");
      await writeFile(cfg, JSON.stringify(scouted(root)));
      const { stdout, code } = await runCli(["--cfg", cfg], "pipe");
      expect(code).toBe(0);
      expect(stdout.trim()).toBe(
        join(root, "docs", "my-plan", ".flightlog", "orchestrator.js"),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("exits 1 when the flag has no value", async () => {
    const { stderr, code } = await runCli(["--cfg"], "pipe");
    expect(code).toBe(1);
    expect(stderr).toContain("--cfg <file>");
  });

  test("exits 1 when the file is missing", async () => {
    const { stderr, code } = await runCli(
      ["--cfg", "/nonexistent/q-lab/cfg.json"],
      "pipe",
    );
    expect(code).toBe(1);
    expect(stderr).toContain("/nonexistent/q-lab/cfg.json");
  });

  test("exits 1 when the file is not JSON", async () => {
    const root = await mkdtemp(join(tmpdir(), "bake-orchestrator-"));
    try {
      const cfg = join(root, "cfg.json");
      await writeFile(cfg, "{ slug: ");
      const { stderr, code } = await runCli(["--cfg", cfg], "pipe");
      expect(code).toBe(1);
      expect(stderr).toContain("CFG is not JSON");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
