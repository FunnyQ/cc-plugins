/**
 * Bake the canonical orchestrator into a runnable Workflow script on disk.
 *
 * The fenced block in `references/orchestrator.md` is ~1,500 lines, too large to
 * transcribe reliably into `Workflow({ script })`. This extracts it, replaces
 * each `CFG` field with the scouted value, and writes it under the plan's
 * self-ignored `.flightlog/`, for `Workflow({ scriptPath })`. The file must sit
 * inside the working directory: scriptPath rejects a `/tmp` path.
 *
 *   bun bake-orchestrator.ts --cfg /abs/repo/docs/my-plan/.flightlog/cfg.json
 *   bun bake-orchestrator.ts <<'EOF'
 *   { "slug": "my-plan", "repoRoot": "/abs/repo", ... }
 *   EOF
 *
 * Without `--cfg`, a terminal or a stdin silent for 3s exits 1 with the usage,
 * because a stdin nobody writes to and nobody closes otherwise blocks forever.
 *
 * Prints the absolute path of the baked script.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { isatty } from "node:tty";
import { parseArgs } from "node:util";
import { FLIGHTLOG_DIRNAME } from "../../flightplan/scripts/lib/flightlog";

const ORCHESTRATOR = join(
  import.meta.dir,
  "..",
  "references",
  "orchestrator.md",
);

const REQUIRED = [
  "slug",
  "repoRoot",
  "tasksDir",
  "planPath",
  "logFile",
  "planGoal",
  "scriptsDir",
  "baseRef",
];
const PATHS = [
  "repoRoot",
  "tasksDir",
  "planPath",
  "planDir",
  "logFile",
  "scriptsDir",
  "relayPath",
  "resumeTaskPath",
  "attestationFile",
];

const STDIN_WAIT_MS = 3000;

const USAGE = `usage: bun bake-orchestrator.ts --cfg <file>
       bun bake-orchestrator.ts <<'EOF'
       { "slug": ..., "repoRoot": ..., ... }
       EOF`;

export async function readPipedInput(
  stream: ReadableStream<Uint8Array>,
  isTTY: boolean,
  waitMs = STDIN_WAIT_MS,
): Promise<string> {
  if (isTTY)
    throw new Error(`stdin is a terminal; pass the CFG JSON\n${USAGE}`);
  const reader = stream.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([
    reader.read(),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs);
    }),
  ]);
  clearTimeout(timer);
  if (first === null) {
    await reader.cancel();
    throw new Error(`no CFG JSON on stdin after ${waitMs / 1000}s\n${USAGE}`);
  }
  const chunks: Uint8Array[] = [];
  for (let chunk = first; !chunk.done; chunk = await reader.read()) {
    chunks.push(chunk.value);
  }
  const text = Buffer.concat(chunks).toString("utf-8");
  if (text.trim() === "") throw new Error(`stdin is empty\n${USAGE}`);
  return text;
}

export function extractScript(doc: string): string {
  const start = doc.indexOf("```javascript");
  if (start === -1)
    throw new Error("no ```javascript block in orchestrator.md");
  const bodyStart = doc.indexOf("\n", start) + 1;
  const end = doc.indexOf("\n```", bodyStart);
  if (end === -1) throw new Error("unterminated ```javascript block");
  return doc.slice(bodyStart, end);
}

export function bakeConfig(
  script: string,
  literals: Record<string, string>,
): string {
  const cfgStart = script.indexOf("const CFG = {");
  if (cfgStart === -1)
    throw new Error("no `const CFG = {` block in orchestrator script");
  const cfgEnd = script.indexOf("\n}", cfgStart);
  let cfg = script.slice(cfgStart, cfgEnd);
  for (const [field, literal] of Object.entries(literals)) {
    const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^(\\s*${escaped}:\\s*)[^,\\n]+(,.*)$`, "m");
    if (!pattern.test(cfg)) {
      throw new Error(
        `config field not found in orchestrator script: ${field}`,
      );
    }
    // A function replacement, so a `$` inside the value is never read as a group reference.
    cfg = cfg.replace(
      pattern,
      (_, head: string, tail: string) => `${head}${literal}${tail}`,
    );
  }
  return script.slice(0, cfgStart) + cfg + script.slice(cfgEnd);
}

export function bakeOrchestrator(
  doc: string,
  values: Record<string, unknown>,
): string {
  const missing = REQUIRED.filter(
    (field) => values[field] === undefined || values[field] === "",
  );
  if (missing.length > 0)
    throw new Error(`missing required CFG fields: ${missing.join(", ")}`);
  for (const field of PATHS) {
    const value = values[field];
    if (typeof value === "string" && value !== "" && !isAbsolute(value)) {
      throw new Error(`CFG.${field} must be an absolute path: ${value}`);
    }
  }
  values = { planDir: dirname(values.planPath as string), ...values };
  const literals = Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      JSON.stringify(value),
    ]),
  );
  return bakeConfig(extractScript(doc), literals);
}

export function bakedScriptPath(planPath: string): string {
  return join(dirname(planPath), FLIGHTLOG_DIRNAME, "orchestrator.js");
}

if (import.meta.main) {
  try {
    let cfgPath: string | undefined;
    try {
      cfgPath = parseArgs({ options: { cfg: { type: "string" } } }).values.cfg;
    } catch (error) {
      throw new Error(`${(error as Error).message}\n${USAGE}`);
    }
    const raw =
      cfgPath === undefined
        ? await readPipedInput(Bun.stdin.stream(), isatty(0))
        : await readFile(cfgPath, "utf-8");
    let values: Record<string, unknown>;
    try {
      values = JSON.parse(raw);
    } catch (error) {
      throw new Error(`CFG is not JSON: ${(error as Error).message}`);
    }
    const script = bakeOrchestrator(
      await readFile(ORCHESTRATOR, "utf-8"),
      values,
    );
    const out = bakedScriptPath(values.planPath as string);
    await mkdir(dirname(out), { recursive: true });
    const gitignore = join(dirname(out), ".gitignore");
    if (!existsSync(gitignore)) await writeFile(gitignore, "*\n");
    await writeFile(out, script);
    console.log(out);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
