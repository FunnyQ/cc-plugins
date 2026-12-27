import { marked } from "../vendor/marked.esm.js";
import hljs from "../vendor/highlight.esm.js";
import { DOMPurify, esc } from "./html.js";

const EXT_TO_LANG = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "json",
  css: "css",
  scss: "scss",
  sass: "scss",
  less: "less",
  html: "xml",
  htm: "xml",
  xml: "xml",
  svg: "xml",
  vue: "xml",
  py: "python",
  rb: "ruby",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  swift: "swift",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  hpp: "cpp",
  cs: "csharp",
  php: "php",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  yml: "yaml",
  yaml: "yaml",
  toml: "ini",
  ini: "ini",
  md: "markdown",
  markdown: "markdown",
  sql: "sql",
  lua: "lua",
  r: "r",
  pl: "perl",
  dockerfile: "dockerfile",
};

export function langForPath(path) {
  const base = String(path || "")
    .split("/")
    .pop()
    .toLowerCase();
  const lang = EXT_TO_LANG[base.split(".").pop()];
  return lang && hljs.getLanguage(lang) ? lang : null;
}

export function highlight(text, lang) {
  if (!lang || !hljs.getLanguage(lang)) return esc(text);
  return hljs.highlight(String(text), { language: lang }).value;
}

export function jsonBlock(text) {
  if (!/^\s*[[{]/.test(text)) return null;
  try {
    const pretty = JSON.stringify(JSON.parse(text), null, 2);
    return `<pre class="code">${highlight(pretty, "json")}</pre>`;
  } catch {
    return null;
  }
}

marked.setOptions({ gfm: true, breaks: false });
marked.use({
  renderer: {
    code: ({ text, lang }) =>
      '<pre class="code"><code>' +
      highlight(text, (lang || "").split(/\s/)[0]) +
      "</code></pre>",
  },
});

export const markdown = (text) =>
  DOMPurify.sanitize(marked.parse(String(text)), {
    USE_PROFILES: { html: true },
  });

export function diffHtml(lines) {
  let oldLine = null;
  let newLine = null;
  const rows = lines.map((line) => {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
    }
    let kind = "same";
    if (/^(?:@@|\*\*\* |diff |\+\+\+ |--- )/.test(line)) kind = "meta";
    else if (line.startsWith("+")) kind = "add";
    else if (line.startsWith("-")) kind = "remove";
    let number = "";
    if (newLine !== null && kind !== "meta") {
      number = kind === "remove" ? oldLine : newLine;
      if (kind !== "add") oldLine++;
      if (kind !== "remove") newLine++;
    }
    if (hunk)
      return (
        '<div class="diff__row is-meta"><i></i><span>Line ' +
        newLine +
        "</span></div>"
      );
    return (
      '<div class="diff__row is-' +
      kind +
      '"><i>' +
      number +
      "</i><span>" +
      (esc(line) || " ") +
      "</span></div>"
    );
  });
  return '<div class="diff">' + rows.join("") + "</div>";
}
