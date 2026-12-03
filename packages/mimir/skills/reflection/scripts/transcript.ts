#!/usr/bin/env bun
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
const toolUses = new Map<string, { name: string; input: unknown }>();
let last = "";
let printed = 0;

for (const line of (await Bun.file(path).text()).split("\n")) {
  if (!line) continue;
  const entry = JSON.parse(line);
  if (entry.isMeta || entry.isSidechain) continue;
  const { role, content } = entry.message ?? {};
  if (role !== "user" && role !== "assistant") continue;
  const blocks =
    typeof content === "string"
      ? [{ type: "text", text: content }]
      : (content ?? []);
  for (const b of blocks) {
    let out = "";
    if (b.type === "tool_use")
      toolUses.set(b.id, { name: b.name, input: b.input });
    else if (b.type === "text" && !noise.test(b.text))
      out = `[${role === "user" ? "human" : "agent"}] ${b.text}`;
    else if (b.type === "tool_result" && b.is_error) {
      const use = toolUses.get(b.tool_use_id);
      out = `[error ${use?.name ?? "unknown tool"}] ${String(JSON.stringify(use?.input)).slice(0, 200)} -> ${String(JSON.stringify(b.content)).slice(0, 300)}`;
    }
    if (out && out !== last) {
      console.log(out + "\n");
      printed++;
    }
    if (out) last = out;
  }
}

if (!printed) {
  console.error(
    `no Claude Code messages in ${path}; only Claude Code transcripts are supported`,
  );
  process.exit(1);
}
