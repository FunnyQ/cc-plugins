import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

export const BODY_LIMIT = 4_000;

export type Step = {
  id: string;
  tool: string;
  title: string;
  at: string | null;
  status: "running" | "ok" | "error";
  input: string;
  result: string;
  cut: boolean;
};

export type Chapter = {
  id: string;
  kind: "thought" | "said" | "silent";
  lead: string;
  at: string | null;
  steps: Step[];
};

export type Transcript = {
  brief: string;
  chapters: Chapter[];
  report: Record<string, unknown> | null;
};

type Block = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flatten(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(isRecord)
    .map((block) =>
      typeof block.text === "string" ? block.text : `[${block.type}]`,
    )
    .join("\n");
}

const BODY_KEYS = ["command", "code", "content"];

function inputText(input: Block): string {
  if (typeof input.old_string === "string") {
    const mark = (sign: string, text: unknown) =>
      String(text ?? "").replace(/^/gm, `${sign} `);
    return `${input.file_path}\n${mark("-", input.old_string)}\n${mark("+", input.new_string)}`;
  }
  const key = BODY_KEYS.find((name) => typeof input[name] === "string");
  if (key === undefined) return JSON.stringify(input, null, 2);
  const body = input[key] as string;
  return typeof input.file_path === "string"
    ? `${input.file_path}\n${body}`
    : body;
}

function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .find((line) => line.trim())
      ?.trim() ?? ""
  );
}

const LEADING_CD = /^cd\s+(?:'[^']*'|"[^"]*"|[^\s;&]+)\s*(?:&&|;)\s*/;
const DEEP_PATH = /(?:\/[\w.@+-]+){3,}/g;

function commandTitle(text: string): string {
  return firstLine(text.trim().replace(LEADING_CD, ""))
    .replace(DEEP_PATH, (path) => `…/${basename(path)}`)
    .slice(0, 200);
}

function titleOf(input: Block): string {
  if (typeof input.description === "string" && input.description.trim())
    return firstLine(input.description);
  if (typeof input.file_path === "string") return basename(input.file_path);
  const text = Object.values(input).find((value) => typeof value === "string");
  return commandTitle((text as string | undefined) ?? "");
}

export function parseTranscript(
  text: string,
  limit: number = BODY_LIMIT,
): Transcript {
  let brief = "";
  let report: Record<string, unknown> | null = null;
  const chapters: Chapter[] = [];
  const open = new Map<string, Step>();

  const chapter = (
    kind: Chapter["kind"],
    lead: string,
    at: string | null,
  ): Chapter => {
    const next = { id: `c${chapters.length}`, kind, lead, at, steps: [] };
    chapters.push(next);
    return next;
  };

  const readBlock = (block: Block, at: string | null) => {
    const prose = block.type === "thinking" ? block.thinking : block.text;
    if (block.type === "thinking" || block.type === "text") {
      if (typeof prose === "string" && prose.trim())
        chapter(block.type === "text" ? "said" : "thought", prose.trim(), at);
      return;
    }
    if (block.type !== "tool_use") return;

    const input = isRecord(block.input) ? block.input : {};
    if (block.name === "StructuredOutput") {
      report = input;
      return;
    }
    const body = inputText(input);
    const step: Step = {
      id: String(block.id),
      tool: String(block.name),
      title: titleOf(input),
      at,
      status: "running",
      input: body.slice(0, limit),
      result: "",
      cut: body.length > limit,
    };
    open.set(step.id, step);
    (chapters.at(-1) ?? chapter("silent", "", at)).steps.push(step);
  };

  for (const line of text.split("\n")) {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      continue; // A running agent's last line can be half-written.
    }
    if (!isRecord(record) || !isRecord(record.message)) continue;
    const at = typeof record.timestamp === "string" ? record.timestamp : null;
    const { content } = record.message;

    if (record.type === "assistant" && Array.isArray(content)) {
      for (const block of content.filter(isRecord)) readBlock(block, at);
      continue;
    }
    if (record.type !== "user") continue;

    const results = Array.isArray(content)
      ? content.filter(isRecord).filter((block) => block.type === "tool_result")
      : [];
    if (!results.length && !brief && !chapters.length) brief = flatten(content);
    for (const block of results) {
      const step = open.get(String(block.tool_use_id));
      if (!step) continue;
      const body = flatten(block.content);
      step.status = block.is_error === true ? "error" : "ok";
      step.result = body.slice(0, limit);
      step.cut ||= body.length > limit;
    }
  }

  return { brief, chapters, report };
}

export function stepBody(
  text: string,
  id: string,
): { input: string; result: string } | null {
  for (const { steps } of parseTranscript(text, Infinity).chapters) {
    const step = steps.find((candidate) => candidate.id === id);
    if (step) return { input: step.input, result: step.result };
  }
  return null;
}

/** Transcripts can quote secrets, so a page on another origin that rebinds its DNS to loopback must not read them. */
export function isLocalHost(host: string | null): boolean {
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host ?? "");
}

export function createTranscriptReader(
  filesByRow: () => Promise<Map<string, string>>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const { searchParams } = new URL(request.url);
    const file = (await filesByRow()).get(searchParams.get("key") ?? "");
    if (file === undefined)
      return Response.json({ error: "no transcript" }, { status: 404 });

    try {
      const step = searchParams.get("step");
      if (step !== null) {
        const body = stepBody(readFileSync(file, "utf8"), step);
        return body
          ? Response.json(body)
          : Response.json({ error: "no such step" }, { status: 404 });
      }

      const { size, mtimeMs } = statSync(file);
      const headers = {
        ETag: `"${size}-${mtimeMs}"`,
        "Cache-Control": "no-cache",
      };
      if (request.headers.get("If-None-Match") === headers.ETag)
        return new Response(null, { status: 304, headers });
      return Response.json(parseTranscript(readFileSync(file, "utf8")), {
        headers,
      });
    } catch {
      return Response.json({ error: "transcript unreadable" }, { status: 404 });
    }
  };
}
