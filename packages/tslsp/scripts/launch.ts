import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveServer } from "./resolve.ts";

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();

const resolution = resolveServer(projectDir, {
  localTypescript: (dir) => {
    try {
      const pkg = JSON.parse(
        readFileSync(
          join(dir, "node_modules", "typescript", "package.json"),
          "utf8",
        ),
      );
      return typeof pkg?.version === "string" ? pkg.version : null;
    } catch {
      return null;
    }
  },
  which: (name, pathDir) =>
    Bun.which(name, pathDir === undefined ? undefined : { PATH: pathDir }),
  tscVersion: (bin) => {
    try {
      const result = Bun.spawnSync([bin, "--version"], {
        timeout: 5000,
        killSignal: "SIGKILL",
      });
      if (result.exitCode !== 0) return null;
      return /\d+\.\d+\.\d+\S*/.exec(result.stdout.toString())?.[0] ?? null;
    } catch {
      return null;
    }
  },
  parent: dirname,
  join,
});

if ("error" in resolution) {
  process.stderr.write(resolution.error + "\n");
  process.exit(1);
}
if (resolution.warning !== undefined)
  process.stderr.write(resolution.warning + "\n");

const child = Bun.spawn([resolution.command, ...resolution.args], {
  cwd: projectDir,
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
  process.on(signal, () => child.kill(signal));
}
const code = await child.exited;
process.exit(child.signalCode !== null ? 1 : code);
