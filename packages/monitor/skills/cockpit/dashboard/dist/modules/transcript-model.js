// Raw harness entries in, readable turns out. No DOM, so bun can test it.

const ANSWER_TOOLS = new Set(["AskUserQuestion", "request_user_input"]);

function unescapeXml(value) {
  return String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function readXmlTag(text, tag) {
  const match = String(text).match(
    new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">"),
  );
  return match ? unescapeXml(match[1].trim()) : "";
}

export function plainText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === "string") return part;
        if (part?.type === "image") return "[image]";
        return part?.text ?? part?.content ?? JSON.stringify(part);
      })
      .filter(Boolean)
      .join("\n");
  }
  if (typeof value === "object")
    return value.text ?? value.content ?? JSON.stringify(value, null, 2);
  return String(value);
}

function parseTask(raw) {
  if (raw.startsWith("<task-notification>")) {
    const usage = readXmlTag(raw, "usage");
    return {
      title: readXmlTag(raw, "summary") || "Task completed",
      status: readXmlTag(raw, "status") || "completed",
      body: readXmlTag(raw, "result"),
      tokens: Number(readXmlTag(usage, "total_tokens")) || 0,
      tools: Number(readXmlTag(usage, "tool_uses")) || 0,
      durationMs: Number(readXmlTag(usage, "duration_ms")) || 0,
    };
  }
  if (!raw.startsWith("<subagent_notification>")) return null;
  try {
    const data = JSON.parse(
      raw.replace(/^<subagent_notification>|<\/subagent_notification>$/g, ""),
    );
    const status = data?.status ?? {};
    const path = data?.agent_path ?? Object.keys(status)[0] ?? "";
    const done = status.completed ?? status[path]?.completed;
    return {
      title: "Subagent completed",
      status: "completed",
      body: typeof done === "string" ? done : "",
      tokens: 0,
      tools: 0,
      durationMs: 0,
    };
  } catch {
    return null;
  }
}

const CONTEXT_OPENERS =
  /^(?:<(?:environment_context|user_instructions|permissions instructions|system-reminder|INSTRUCTIONS)|# AGENTS\.md instructions|Caveat: The messages below)/;

function userText(text, entry, at) {
  const raw = String(text).trim();
  if (!raw) return [];
  if (raw.startsWith("<local-command-caveat>")) return [];
  const task = parseTask(raw);
  if (task)
    return [{ kind: "prompt", from: "task", text: task.title, task, at }];
  if (entry.isCompactSummary)
    return [{ kind: "note", title: "Conversation summary", text: raw, at }];
  if (entry.isMeta)
    return [{ kind: "note", title: "Added context", text: raw, at }];
  if (raw.startsWith("[Request interrupted"))
    return [
      { kind: "notice", tone: "quiet", text: "You interrupted the agent", at },
    ];
  const command = readXmlTag(raw, "command-name");
  if (command) {
    const args = readXmlTag(raw, "command-args");
    return [
      {
        kind: "prompt",
        from: "you",
        text: args ? command + " " + args : command,
        at,
      },
    ];
  }
  const shell = readXmlTag(raw, "bash-input");
  if (shell) return [{ kind: "prompt", from: "you", text: "! " + shell, at }];
  if (/^<(?:local-command-stdout|bash-stdout|bash-stderr)/.test(raw)) {
    const out = raw.replace(/<\/?[a-z-]+>/g, "").trim();
    return out && out !== "(no content)"
      ? [{ kind: "note", title: "Command output", text: out, at }]
      : [];
  }
  const said = raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<\/?pasted_content[^>]*>/g, "")
    .replace(/^The \S+ plugin sent a message:\n/, "")
    .trim();
  if (!said || CONTEXT_OPENERS.test(said))
    return [{ kind: "note", title: "Added context", text: raw, at }];
  const origin = entry.origin?.kind;
  if (origin && origin !== "human")
    return [
      { kind: "prompt", from: entry.origin.name || origin, text: said, at },
    ];
  return [{ kind: "prompt", from: "you", text: said, at }];
}

function parseJson(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function codexItems(payload, at) {
  if (payload?.type === "message") {
    const text = plainText(payload.content);
    if (!text.trim()) return [];
    if (payload.role === "assistant") return [{ kind: "say", text, at }];
    if (payload.role === "user") return userText(text, {}, at);
    return [{ kind: "note", title: "Added context", text, at }];
  }
  if (payload?.type === "function_call" || payload?.type === "custom_tool_call")
    return [
      {
        kind: "step",
        id: payload.call_id,
        tool: payload.name ?? "tool",
        input: parseJson(payload.arguments ?? payload.input ?? ""),
        at,
      },
    ];
  if (payload?.type === "function_call_output")
    return [
      {
        kind: "result",
        id: payload.call_id,
        text: plainText(payload.output),
        at,
      },
    ];
  return [];
}

function systemItems(entry, at) {
  if (entry.subtype === "turn_duration")
    return [{ kind: "duration", ms: entry.durationMs }];
  if (entry.subtype === "compact_boundary")
    return [
      {
        kind: "notice",
        tone: "quiet",
        text: "Conversation compacted here",
        at,
      },
    ];
  if (entry.subtype === "stop_hook_summary") {
    const errors = entry.hookErrors || [];
    return errors.length
      ? [
          {
            kind: "note",
            title: "Stop hook error",
            text: errors.join("\n"),
            at,
          },
        ]
      : [];
  }
  const text = plainText(entry.content)
    .replace(/<\/?(?:local-)?command-[a-z]+>/g, "")
    .trim();
  if (entry.level === "error" || entry.subtype === "api_error")
    return [
      {
        kind: "notice",
        tone: "bad",
        text: text || entry.error?.message || "API error",
        at,
      },
    ];
  return [
    {
      kind: "note",
      title: "System note",
      text: text || JSON.stringify(entry, null, 2),
      at,
    },
  ];
}

export function parseEntry(entry) {
  if (!entry || typeof entry !== "object") return [];
  const at = entry.timestamp;
  if (entry.type === "response_item") return codexItems(entry.payload, at);
  if (entry.type === "system") return systemItems(entry, at);
  if (entry.type === "attachment")
    return parseEntry({
      type: "user",
      timestamp: at,
      origin: entry.attachment.origin,
      message: { content: entry.attachment.prompt },
    }).map((item) =>
      item.kind === "prompt" ? { ...item, midTurn: true } : item,
    );
  const fromUser = entry.type === "user";
  const content = entry.message?.content ?? entry.content ?? entry.text;
  if (typeof content === "string") {
    if (fromUser) return userText(content, entry, at);
    return content.trim() ? [{ kind: "say", text: content, at }] : [];
  }
  if (!Array.isArray(content)) {
    return [
      {
        kind: "note",
        title: "System note",
        text: JSON.stringify(entry, null, 2),
        at,
      },
    ];
  }
  const items = [];
  for (const part of content) {
    if (typeof part === "string" || typeof part?.text === "string") {
      const text = typeof part === "string" ? part : part.text;
      if (fromUser) items.push(...userText(text, entry, at));
      else if (entry.isApiErrorMessage)
        items.push({ kind: "notice", tone: "bad", text, at });
      else if (text.trim()) items.push({ kind: "say", text, at });
    } else if (part?.type === "thinking") {
      if (part.thinking?.trim())
        items.push({ kind: "think", text: part.thinking, at });
    } else if (part?.type === "tool_use") {
      items.push({
        kind: "step",
        id: part.id,
        tool: part.name ?? "tool",
        input: parseJson(part.input ?? {}),
        at,
      });
    } else if (part?.type === "tool_result") {
      items.push({
        kind: "result",
        id: part.tool_use_id,
        text: plainText(part.content),
        error: !!part.is_error,
        meta: entry.toolUseResult,
        path: part.file_path,
        label: part.label,
        at,
      });
    } else if (part?.type === "image") {
      items.push({ kind: "image", at });
    } else if (part) {
      items.push({
        kind: "note",
        title: "Attachment",
        text: JSON.stringify(part, null, 2),
        at,
      });
    }
  }
  return items;
}

// A call made inside a REPL script has an empty result; its output is only in toolUseResult.
export function resultText(result) {
  if (!result || /^\(dispatched #\d+\)/.test(result.text)) return "";
  if (result.text) return result.text;
  const meta = result.meta;
  if (meta == null) return "";
  if (typeof meta === "string") return meta;
  if (typeof meta.stdout === "string")
    return [meta.stdout, meta.stderr].filter(Boolean).join("\n");
  if (typeof meta.file?.content === "string") return meta.file.content;
  if (typeof meta.content === "string") return meta.content;
  return JSON.stringify(meta, null, 2);
}

function answersOf(step) {
  const questions = Array.isArray(step.input?.questions)
    ? step.input.questions
    : [];
  const answers = step.result?.meta?.answers ?? {};
  const text = step.result?.text ?? "";
  return questions.map((q) => {
    let answer = answers[q.question];
    if (answer === undefined) {
      const lead = '"' + q.question + '"="';
      const start = text.indexOf(lead);
      if (start >= 0) answer = text.slice(start + lead.length).split('"')[0];
    }
    return {
      question: q.question,
      options: (q.options || []).map((o) => o.label ?? String(o)),
      answer: Array.isArray(answer) ? answer.join(", ") : (answer ?? ""),
    };
  });
}

export function buildTurns(items) {
  const turns = [];
  const steps = new Map();
  const dispatched = new Map();
  const polls = new Set();
  let turn = null;
  let script = null;
  let seq = 0;

  const openTurn = (prompt) => {
    turn = {
      key: prompt?.key ?? "opening",
      prompt,
      at: prompt?.at,
      blocks: [],
      durationMs: 0,
    };
    script = null;
    turns.push(turn);
  };
  const ensureTurn = () => {
    if (!turn) openTurn(null);
    return turn;
  };
  const pushStep = (step) => {
    const blocks = ensureTurn().blocks;
    let block = blocks.at(-1);
    if (block?.kind !== "work") {
      block = { kind: "work", key: "w" + step.key, steps: [] };
      blocks.push(block);
    }
    block.steps.push(step);
  };

  for (const item of items) {
    const key = item.key ?? "i" + seq++;
    if (item.kind === "prompt") {
      openTurn({ ...item, key, images: 0 });
    } else if (item.kind === "image") {
      if (turn?.prompt && !turn.blocks.length) turn.prompt.images++;
      else
        openTurn({
          kind: "prompt",
          from: "you",
          text: "",
          key,
          images: 1,
          at: item.at,
        });
    } else if (item.kind === "duration") {
      if (turn) turn.durationMs = Number(item.ms) || 0;
    } else if (item.kind === "say" || item.kind === "notice") {
      ensureTurn().blocks.push({ ...item, key, source: item });
    } else if (item.kind === "think" || item.kind === "note") {
      pushStep({
        key,
        tool: item.kind,
        input: {},
        title: item.title,
        text: item.text,
        at: item.at,
        children: [],
      });
    } else if (item.kind === "step") {
      const step = {
        key: item.id || key,
        tool: item.tool,
        input: item.input,
        at: item.at,
        result: null,
        children: [],
      };
      if (item.id) steps.set(item.id, step);
      if (item.tool === "Poll") {
        polls.add(item.id);
      } else if (ANSWER_TOOLS.has(item.tool)) {
        ensureTurn().blocks.push({
          kind: "ask",
          key: step.key,
          step,
          at: item.at,
        });
      } else if (script && String(item.id).startsWith("repl_")) {
        script.children.push(step);
      } else {
        if (item.tool === "REPL") script = step;
        pushStep(step);
      }
    } else if (item.kind === "result") {
      if (
        polls.has(item.id) ||
        /^<system>authentic event nonces/.test(item.text)
      ) {
        for (const event of item.text.split(/(?=<event nonce=)/)) {
          const target = dispatched.get(
            event.match(/^<event [^>]*\beval="(\d+)"/)?.[1],
          );
          if (!target) continue;
          target.output = [target.output, eventBody(event)]
            .filter(Boolean)
            .join("\n");
          target.endedAt = item.at;
          if (/<error>/.test(event)) target.failed = true;
        }
        continue;
      }
      const step = steps.get(item.id);
      if (!step) {
        pushStep({
          key,
          tool: item.path ? "Read" : "result",
          input: item.path ? { file_path: item.path } : {},
          title: item.label,
          at: item.at,
          result: item,
          children: [],
        });
        continue;
      }
      step.result = item;
      step.endedAt = item.at;
      step.failed = item.error;
      const run = item.text.match(/^\(dispatched #(\d+)\)/)?.[1];
      if (run) {
        dispatched.set(run, step);
        step.endedAt = undefined;
      }
    }
  }
  for (const t of turns)
    for (const block of t.blocks)
      if (block.kind === "ask") block.answers = answersOf(block.step);
  return turns;
}

function eventBody(event) {
  return event
    .replace(/^<event [^>]*>\n?/, "")
    .replace(/<\/event>[\s\S]*$/, "")
    .replace(/<\/?(?:result|log|error)>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

const fileName = (path) =>
  String(path || "")
    .split("/")
    .filter(Boolean)
    .pop() || "";

function patchPath(text) {
  return text.match(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/m)?.[1] ?? "";
}

const firstLine = (text) =>
  String(text || "")
    .split("\n")
    .find((line) => line.trim())
    ?.trim() ?? "";

const TOOLS = {
  Read: ["read", "Read"],
  read: ["read", "Read"],
  NotebookRead: ["read", "Read"],
  view_image: ["read", "Viewed"],
  Grep: ["search", "Searched for"],
  Glob: ["search", "Looked for"],
  grep: ["search", "Searched for"],
  glob: ["search", "Looked for"],
  LSP: ["search", "Looked up"],
  searchTools: ["search", "Searched tools for"],
  describeTool: ["search", "Looked up tool"],
  ToolSearch: ["search", "Searched tools for"],
  Edit: ["edit", "Edited"],
  MultiEdit: ["edit", "Edited"],
  NotebookEdit: ["edit", "Edited"],
  apply_patch: ["edit", "Edited"],
  edit: ["edit", "Edited"],
  Write: ["edit", "Wrote"],
  write: ["edit", "Wrote"],
  Bash: ["run", "Ran"],
  bash: ["run", "Ran"],
  shell: ["run", "Ran"],
  exec_command: ["run", "Ran"],
  REPL: ["script", "Ran script"],
  Agent: ["agent", "Delegated"],
  Task: ["agent", "Delegated"],
  task: ["agent", "Delegated"],
  Workflow: ["agent", "Ran workflow"],
  SendMessage: ["agent", "Messaged"],
  WebSearch: ["web", "Searched the web for"],
  WebFetch: ["web", "Fetched"],
  webfetch: ["web", "Fetched"],
  Skill: ["skill", "Loaded skill"],
  TodoWrite: ["plan", "Updated the task list"],
  update_plan: ["plan", "Updated the plan"],
  ExitPlanMode: ["plan", "Proposed a plan"],
  think: ["think", "Thought"],
  note: ["note", ""],
  result: ["note", "Result"],
};

export function changedLines(step) {
  const patch = step.result?.meta?.structuredPatch;
  if (Array.isArray(patch) && patch.length)
    return patch.flatMap((hunk) => [
      "@@ -" +
        hunk.oldStart +
        "," +
        hunk.oldLines +
        " +" +
        hunk.newStart +
        "," +
        hunk.newLines +
        " @@",
      ...hunk.lines,
    ]);
  const input = step.input;
  if (typeof input === "string") return input.split("\n");
  if (typeof input?.input === "string") return input.input.split("\n");
  if (typeof input?.content === "string")
    return input.content.split("\n").map((line) => "+" + line);
  const edits = Array.isArray(input?.edits) ? input.edits : [input ?? {}];
  return edits.flatMap((e, i) => [
    ...(i ? ["@@"] : []),
    ...unifiedLineDiff(
      e.old_string ?? e.oldString,
      e.new_string ?? e.newString,
    ),
  ]);
}

export function unifiedLineDiff(oldText, newText) {
  const a = String(oldText ?? "").split("\n");
  const b = String(newText ?? "").split("\n");
  const shared = Math.min(a.length, b.length);
  let head = 0;
  while (head < shared && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < shared - head && a.at(-1 - tail) === b.at(-1 - tail)) tail++;
  return [
    ...a.slice(0, head).map((line) => " " + line),
    ...a.slice(head, a.length - tail).map((line) => "-" + line),
    ...b.slice(head, b.length - tail).map((line) => "+" + line),
    ...a.slice(a.length - tail).map((line) => " " + line),
  ];
}

export function describeStep(step) {
  const input = step.input ?? {};
  const mcp = step.tool.match(/^mcp__(.+?)__(.+)$/);
  const [group, verb] = mcp
    ? ["tool", "Used"]
    : (TOOLS[step.tool] ?? ["tool", "Used"]);
  const path =
    input.file_path ??
    input.filePath ??
    input.path ??
    input.notebook_path ??
    (group === "edit"
      ? patchPath(typeof input === "string" ? input : String(input.input ?? ""))
      : "");
  const out = {
    group,
    verb,
    target: "",
    detail: "",
    path: "",
    added: 0,
    removed: 0,
  };
  if (group === "read" || group === "edit") {
    out.path = path;
    out.target = fileName(path) || step.title || "a file";
    out.detail = String(path).split("/").slice(0, -1).slice(-3).join("/");
    if (group === "edit") {
      for (const line of changedLines(step)) {
        if (line.startsWith("+") && !line.startsWith("+++")) out.added++;
        else if (line.startsWith("-") && !line.startsWith("---")) out.removed++;
      }
    }
  } else if (group === "run") {
    const command = Array.isArray(input.command)
      ? input.command.join(" ")
      : (input.command ?? input.cmd);
    out.target = input.description || firstLine(command);
    out.detail = input.description ? firstLine(command) : "";
  } else if (group === "script") {
    out.target = input.description || firstLine(input.code);
    if (input.description) out.verb = "";
  } else if (group === "think") {
    out.target = firstLine(step.text);
  } else if (group === "note") {
    out.target = step.title || "Result";
    out.verb = "";
    out.detail = firstLine(step.text ?? step.result?.text);
  } else if (group === "tool") {
    out.target = mcp ? mcp[2] : step.tool;
    out.detail = mcp ? mcp[1] : "";
  } else if (group !== "plan") {
    out.target = String(
      input.description ??
        input.query ??
        input.pattern ??
        input.url ??
        input.skill ??
        input.name ??
        input.to ??
        input.symbol ??
        "",
    );
    out.detail =
      input.path && group === "search"
        ? fileName(input.path)
        : (input.subagent_type ?? "");
  }
  return out;
}

export const flatSteps = (steps) =>
  steps.flatMap((s) => (s.children.length ? s.children : [s]));

const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

export function summarizeSteps(steps) {
  const flat = flatSteps(steps);
  const by = new Map();
  let added = 0;
  let removed = 0;
  for (const step of flat) {
    const d = describeStep(step);
    if (!by.has(d.group)) by.set(d.group, []);
    by.get(d.group).push(d);
    added += d.added;
    removed += d.removed;
  }
  const phrase = {
    edit(list) {
      const names = [...new Set(list.map((d) => d.target))];
      return names.length <= 2
        ? "edited " + names.join(" and ")
        : "edited " + plural(names.length, "file");
    },
    read: (list) =>
      "read " +
      plural(new Set(list.map((d) => d.path || d.target)).size, "file"),
    search: (list) =>
      list.length === 1
        ? "searched once"
        : "searched " + list.length + " times",
    run: (list) => "ran " + plural(list.length, "command"),
    script: (list) => "ran " + plural(list.length, "script"),
    agent: (list) => "delegated " + plural(list.length, "task"),
    web: (list) => "checked " + plural(list.length, "web page"),
    skill: (list) => "loaded " + plural(list.length, "skill"),
    plan: () => "updated the plan",
    tool: (list) => "used " + plural(list.length, "other tool"),
    think: (list) =>
      by.size === 1 ? "thought " + plural(list.length, "time") : "",
    note: (list) => (by.size === 1 ? plural(list.length, "note") : ""),
  };
  const text = Object.keys(phrase)
    .filter((group) => by.has(group))
    .map((group) => phrase[group](by.get(group)))
    .filter(Boolean)
    .join(", ");
  return {
    text: text.charAt(0).toUpperCase() + text.slice(1),
    count: flat.length,
    failed: [...new Set([...steps, ...flat])].filter((s) => s.failed).length,
    added,
    removed,
  };
}

export function currentTurn(tops, line, atEnd) {
  if (atEnd) return tops.length - 1;
  return Math.max(
    0,
    tops.findLastIndex((top) => top <= line),
  );
}
