import { esc } from "./html.js";
import { diffHtml, highlight, langForPath, markdown } from "./rich-text.js";
import { changedLines, describeStep, resultText } from "./transcript-model.js";

const MAX_LINES = 3000;

function clip(lines, limit) {
  if (lines.length <= limit) return { lines, rest: 0 };
  return { lines: lines.slice(0, limit), rest: lines.length - limit };
}

const restNote = (rest, where) =>
  rest
    ? '<p class="detail__rest">' +
      rest.toLocaleString() +
      " more lines " +
      where +
      "</p>"
    : "";

function looksLikeJson(text) {
  if (!/^\s*[[{]/.test(text)) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function codeBlock(text, lang, limit, where) {
  const cut = clip(String(text).split("\n"), limit);
  const body = cut.lines.join("\n");
  return (
    '<pre class="code">' +
    highlight(body, lang ?? (looksLikeJson(text) ? "json" : null)) +
    "</pre>" +
    restNote(cut.rest, where)
  );
}

function numberedFile(text, lang, limit, where) {
  const lines = text.replace(/\n$/, "").split("\n");
  const parsed = lines.map((line) => line.match(/^\s*(\d+)[\t→](.*)$/));
  if (parsed.filter(Boolean).length < lines.length * 0.6)
    return codeBlock(text, lang, limit, where);
  const cut = clip(parsed, limit);
  const numbers = cut.lines.map((m) => m?.[1] ?? "").join("\n");
  const code = cut.lines.map((m, i) => (m ? m[2] : lines[i])).join("\n");
  return (
    '<div class="numbered"><pre class="numbered__gutter" aria-hidden="true">' +
    numbers +
    '</pre><pre class="code">' +
    highlight(code, lang) +
    "</pre></div>" +
    restNote(cut.rest, where)
  );
}

const section = (title, html, tone = "") =>
  '<section class="detail__part' +
  (tone ? " is-" + tone : "") +
  '"><h3>' +
  esc(title) +
  "</h3>" +
  html +
  "</section>";

export function stepDetail(
  step,
  { limit = MAX_LINES, where = "not shown" } = {},
) {
  const d = describeStep(step);
  const input = step.input ?? {};
  const output = step.output || resultText(step.result);
  const code = (text, lang) => codeBlock(text, lang, limit, where);
  const parts = [];

  if (step.text) {
    return (
      '<div class="prose">' +
      markdown(clip(step.text.split("\n"), limit).lines.join("\n")) +
      "</div>"
    );
  }
  if (d.group === "edit") {
    const cut = clip(changedLines(step), limit);
    parts.push(
      section("Change", diffHtml(cut.lines) + restNote(cut.rest, where)),
    );
    if (step.failed) parts.push(section("Error", code(output), "bad"));
    return parts.join("");
  }
  if (d.group === "read") {
    if (output)
      parts.push(
        section(
          step.failed ? "Error" : "Contents",
          step.failed
            ? code(output)
            : numberedFile(output, langForPath(d.path), limit, where),
          step.failed ? "bad" : "",
        ),
      );
    return parts.join("") || '<p class="detail__empty">No output yet.</p>';
  }
  if (d.group === "run") {
    const command = Array.isArray(input.command)
      ? input.command.join(" ")
      : (input.command ?? input.cmd ?? "");
    parts.push(section("Command", code(command, "bash")));
  } else if (d.group === "script") {
    parts.push(section("Script", code(input.code ?? "", "javascript")));
  } else if (d.group === "agent" && input.prompt) {
    parts.push(
      section(
        "Instructions",
        '<div class="prose">' + markdown(input.prompt) + "</div>",
      ),
    );
  } else if (input.plan && typeof input.plan === "string") {
    parts.push(
      section("Plan", '<div class="prose">' + markdown(input.plan) + "</div>"),
    );
  } else if (step.tool !== "result") {
    parts.push(
      section(
        "Input",
        code(
          typeof input === "string" ? input : JSON.stringify(input, null, 2),
          typeof input === "string" ? null : "json",
        ),
      ),
    );
  }
  if (output) {
    const prose = d.group === "agent" && !looksLikeJson(output);
    parts.push(
      section(
        step.failed ? "Error" : "Output",
        prose
          ? '<div class="prose">' + markdown(output) + "</div>"
          : code(output),
        step.failed ? "bad" : "",
      ),
    );
  } else if (step.endedAt && !step.children.length) {
    parts.push('<p class="detail__empty">Finished with no output.</p>');
  } else if (!step.endedAt) {
    parts.push('<p class="detail__empty">No output yet.</p>');
  }
  return parts.join("");
}
