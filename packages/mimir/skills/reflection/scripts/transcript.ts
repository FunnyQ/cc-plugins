#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const arg = Bun.argv[2];
if (!arg) {
  console.error("usage: transcript.ts <session-id|path>");
  process.exit(1);
}

const projects = join(homedir(), ".claude/projects");
const path = arg.endsWith(".jsonl")
  ? arg.replace(/^~/, homedir())
  : await findSession(arg);

async function findSession(id: string): Promise<string> {
  for await (const p of new Bun.Glob(`*/${id}.jsonl`).scan(projects))
    return join(projects, p);
  console.error(`no session ${id} under ${projects}`);
  process.exit(1);
}

const noise =
  /^\s*(<system-reminder>|<command-|<local-command-|Base directory for this skill|# Environment)/;

type Parsed = { lines: string[]; errors: string[]; report: string };

function parse(text: string, subagent: boolean): Parsed {
  const toolUses = new Map<string, { name: string; input: unknown }>();
  const lines: string[] = [];
  const errors: string[] = [];
  let report = "";
  for (const line of text.split("\n")) {
    if (!line) continue;
    const entry = JSON.parse(line);
    if (entry.isMeta || (!subagent && entry.isSidechain)) continue;
    const { role, content } = entry.message ?? {};
    if (role !== "user" && role !== "assistant") continue;
    const blocks =
      typeof content === "string"
        ? [{ type: "text", text: content }]
        : (content ?? []);
    for (const b of blocks) {
      if (b.type === "tool_use") {
        toolUses.set(b.id, { name: b.name, input: b.input });
        if (
          b.name === "SubagentHandback" &&
          typeof b.input?.message === "string"
        )
          report = b.input.message;
      } else if (b.type === "text" && !noise.test(b.text)) {
        if (role === "assistant") report = b.text;
        lines.push(`[${role === "user" ? "human" : "agent"}] ${b.text}`);
      } else if (b.type === "tool_result" && b.is_error) {
        const use = toolUses.get(b.tool_use_id);
        const err = `[error ${use?.name ?? "unknown tool"}] ${String(JSON.stringify(use?.input)).slice(0, 200)} -> ${String(JSON.stringify(b.content)).slice(0, 300)}`;
        lines.push(err);
        errors.push(err);
      }
    }
  }
  return { lines, errors, report };
}

const out: string[] = [];
const emit = (s: string) => {
  if (s !== out.at(-1)) out.push(s);
};

for (const l of parse(readFileSync(path, "utf8"), false).lines) emit(l);

const subDir = join(path.replace(/\.jsonl$/, ""), "subagents");
if (existsSync(subDir)) {
  for await (const rel of new Bun.Glob("**/agent-*.jsonl").scan(subDir)) {
    const file = join(subDir, rel);
    const metaPath = file.replace(/\.jsonl$/, ".meta.json");
    const meta = existsSync(metaPath)
      ? JSON.parse(readFileSync(metaPath, "utf8"))
      : {};
    const sub = parse(readFileSync(file, "utf8"), true);
    if (!sub.errors.length && !sub.report) continue;
    emit(
      `[subagent ${meta.agentType ?? "unknown"}: ${meta.description ?? rel}]`,
    );
    for (const e of sub.errors) emit(e);
    if (sub.report) emit(`[subagent report] ${sub.report.slice(0, 1500)}`);
  }
}

if (!out.length) {
  console.error(
    `no Claude Code messages in ${path}; only Claude Code transcripts are supported`,
  );
  process.exit(1);
}
console.log(out.join("\n\n"));
