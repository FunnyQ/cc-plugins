import { STRINGS, pickLanguage } from "./lib/strings.js";

const GROUPS = ["keep", "delete", "drop", "missed"];
const ACTION_LABEL = {
  append: "append",
  create: "create",
  edit: "editAction",
  "delete-line": "deleteLine",
  "delete-file": "deleteFile",
};
const STORE = `mimir-review:${location.pathname}`;
const THEME = "mimir-review:theme";
const SVG = "http://www.w3.org/2000/svg";

const $ = (id) => document.getElementById(id);
let S = STRINGS.en;
const t = (key, vars = {}) =>
  S[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v !== undefined) node.setAttribute(k, v);
  }
  for (const c of children.flat())
    if (c !== null && c !== undefined && c !== false)
      node.append(typeof c === "string" ? document.createTextNode(c) : c);
  return node;
}

function icon(id, cls) {
  const svg = document.createElementNS(SVG, "svg");
  if (cls) svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `#${id}`);
  svg.append(use);
  return svg;
}

const chip = (group) =>
  el(
    "span",
    { class: `chip ${group}` },
    group === "delete" ? icon("chip-x") : null,
  );

let proposals;
let items = [];
const number = new Map();
const dict = (from) => Object.assign(Object.create(null), from);
let state = {
  decisions: dict(),
  edits: dict(),
  open: null,
  phase: "review",
};
let sending = false;
let results = null;
let refused = "";

const byId = (id) => items.find((i) => i.id === id);
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(state));
  } catch {}
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (saved && typeof saved === "object")
      state = {
        ...state,
        ...saved,
        decisions: dict(saved.decisions),
        edits: dict(saved.edits),
      };
  } catch {}
}

const decisionOf = (item) =>
  state.decisions[item.id] ??
  (item.initial === "none"
    ? "none"
    : item.initial === "rejected"
      ? "default"
      : "undecided");
const isRejected = (d) => d === "rejected" || d === "default";
const locked = () => state.phase !== "review";

function editOf(item, index) {
  const original = item.writes[index];
  const edit = state.edits[item.id]?.[index] ?? {};
  return { path: edit.path ?? original.path, text: edit.text ?? original.text };
}
function isEdited(item, index) {
  const { path, text } = editOf(item, index);
  const o = item.writes[index];
  return path !== o.path || text !== o.text;
}
const anyEdited = (item) =>
  item.editable && item.writes.some((_, i) => isEdited(item, i));

function setEdit(item, index, field, value) {
  const list = (state.edits[item.id] ??= []);
  list[index] = { ...(list[index] ?? {}), [field]: value };
  save();
}

function resultOf(item) {
  return results?.items.find((r) => r.id === item.id) ?? null;
}

function setDecision(item, decision) {
  const targets = [item, item.pairWith ? byId(item.pairWith) : null].filter(
    Boolean,
  );
  for (const target of targets) state.decisions[target.id] = decision;
  return new Set(targets.map((x) => x.id));
}

function decide(item, decision) {
  const ids = setDecision(item, decision);
  const next =
    items
      .slice(items.indexOf(item) + 1)
      .find((i) => !ids.has(i.id) && decisionOf(i) === "undecided") ??
    items.find((i) => !ids.has(i.id) && decisionOf(i) === "undecided");
  state.open = next ? next.id : null;
  save();
  render();
  if (next) focusRow(next.id, false);
}

function statusWord(item) {
  const d = decisionOf(item);
  if (d === "none") return t("readOnly");
  if (d === "default") return t("rejectedByDefault");
  if (d === "approved") return t("approved");
  if (d === "rejected") return t("rejected");
  return t("undecided");
}

function detail(item) {
  if (item.reason) return item.reason;
  if (item.writes.length === 0) return null;
  return item.writes.length === 1
    ? t("write")
    : t("writes", { n: item.writes.length });
}

const dot = () => " · ";
function joinMeta(parts) {
  const out = [];
  parts.filter(Boolean).forEach((p, i) => {
    if (i > 0) out.push(dot());
    out.push(p);
  });
  return out;
}

function rowMeta(item) {
  const r = results && resultOf(item);
  const d = decisionOf(item);
  if (r) {
    const failed = r.writes.filter((w) => !w.ok);
    if (failed.length)
      return [
        el("span", {
          class: "fail",
          text: failed.map((w) => w.error).join(" · "),
        }),
      ];
    return [
      el("span", {
        class: "path",
        text: `${t("wrote")} ${r.writes.map((w) => w.file).join(", ")}`,
      }),
    ];
  }
  if (results && isRejected(d))
    return joinMeta([
      t(item.group),
      el("b", { text: t("rejected") }),
      t("nothingWritten"),
    ]);
  return [
    chip(item.group),
    ...joinMeta([
      t(item.group),
      item.kind ? t(item.kind) : null,
      detail(item),
      anyEdited(item) ? el("span", { class: "ed", text: t("edited") }) : null,
      d === "none" ? t("readOnly") : el("b", { text: statusWord(item) }),
    ]),
  ];
}

function punch(item) {
  const r = results && resultOf(item);
  if (r) {
    const ok = r.writes.every((w) => w.ok);
    return el(
      "span",
      { class: `res ${ok ? "ok" : "bad"}` },
      icon(ok ? "i-check" : "i-x"),
    );
  }
  const d = decisionOf(item);
  if (d === "none")
    return el("span", { class: "punch none", text: t("readOnly") });
  if (d === "approved")
    return el(
      "span",
      { class: "punch" },
      icon(number.get(item.id) % 2 ? "pins-a" : "pins-b"),
    );
  if (isRejected(d)) return el("span", { class: "punch" }, icon("strike"));
  return el("span", { class: "punch" });
}

function isFailed(item) {
  const r = results && resultOf(item);
  return Boolean(r && r.writes.some((w) => !w.ok));
}

function renderList() {
  const course = $("course");
  course.replaceChildren();
  course.classList.toggle("is-bare", items.length === 0);
  if (items.length === 0) return;
  course.append(
    el(
      "li",
      { class: "end" },
      icon("start"),
      `${t("start")} · ${proposals.source}`,
    ),
  );
  const seen = new Set();
  for (const item of items) {
    const d = decisionOf(item);
    const classes = ["row"];
    if (state.open === item.id) classes.push("is-open");
    if (isRejected(d)) classes.push("is-rej");
    if (isFailed(item)) classes.push("is-fail");
    const row = el(
      "button",
      {
        type: "button",
        class: classes.join(" "),
        "data-id": item.id,
        "aria-current": state.open === item.id ? "true" : false,
        onclick: () => openItem(item.id),
      },
      el("span", { class: "ctl", text: String(number.get(item.id)) }),
      el(
        "span",
        { class: "body" },
        el("span", { class: "sum", text: item.summary }),
        el("span", { class: "meta" }, rowMeta(item)),
      ),
      punch(item),
    );
    const li = el(
      "li",
      {},
      row,
      item.group === "drop" && item.decidable && isRejected(d) && !locked()
        ? el(
            "button",
            {
              type: "button",
              class: "link rescue",
              onclick: () => {
                setDecision(item, "approved");
                state.open = item.id;
                save();
                render();
              },
            },
            t("rescue"),
          )
        : null,
    );
    if (!seen.has(item.group)) {
      li.id = `group-${item.group}`;
      seen.add(item.group);
    }
    course.append(li);
  }
  course.append(el("li", { class: "end" }, icon("finish"), t("finish")));
}

function renderTabs() {
  const nav = $("tabs");
  nav.setAttribute(
    "aria-label",
    proposals.mode === "audit" ? t("auditTitle") : t("title"),
  );
  const groups = proposals.mode === "audit" ? ["delete"] : GROUPS;
  const openGroup =
    byId(state.open)?.group ??
    groups.find((g) => items.some((i) => i.group === g));
  nav.replaceChildren(
    ...groups.map((g) =>
      el(
        "button",
        {
          type: "button",
          class: `tab${g === openGroup ? " is-on" : ""}`,
          onclick: () => {
            for (const tab of nav.children) tab.classList.remove("is-on");
            nav.querySelector(`[data-group="${g}"]`).classList.add("is-on");
            $(`group-${g}`)?.scrollIntoView({
              block: "start",
              behavior: "smooth",
            });
          },
          "data-group": g,
        },
        chip(g),
        t(g),
        el("b", { text: String(items.filter((i) => i.group === g).length) }),
      ),
    ),
  );
}

function plateHead(item, heading) {
  return el(
    "div",
    { class: "ph" },
    el("span", { class: "ctl", text: String(number.get(item.id)) }),
    el(
      "div",
      {},
      el("h2", { text: heading }),
      el(
        "p",
        { class: "meta" },
        chip(item.group),
        joinMeta([
          t(item.group),
          item.kind ? t(item.kind) : null,
          item.reason ?? null,
        ]),
      ),
    ),
  );
}

const quotePanel = (item) =>
  el(
    "div",
    { class: "panel" },
    el("h3", { text: t("fromSession") }),
    el("pre", { class: "quote", text: item.quote }),
  );

function writeBlock(item, index) {
  const w = item.writes[index];
  const cur = editOf(item, index);
  const edited = isEdited(item, index);
  const pathInput = el("input", {
    type: "text",
    "aria-label": t("path"),
    spellcheck: "false",
    disabled: locked(),
  });
  pathInput.value = cur.path;
  const textArea = el("textarea", {
    "aria-label": t("text"),
    rows: "3",
    disabled: locked(),
  });
  textArea.value = cur.text;
  const block = el(
    "div",
    { class: `write${edited ? " is-edited" : ""}` },
    el(
      "div",
      { class: "wh" },
      t("writeOf", { i: index + 1, n: item.writes.length }),
      el(
        "span",
        { class: "edited", hidden: !edited },
        icon("i-pen"),
        t("edited"),
      ),
      el(
        "button",
        {
          type: "button",
          class: "link",
          hidden: !edited,
          disabled: locked(),
          onclick: () => {
            state.edits[item.id][index] = {};
            save();
            render();
          },
        },
        icon("i-reset"),
        t("reset"),
      ),
    ),
    el(
      "div",
      { class: "fields" },
      pathInput,
      el("span", { class: "action", text: t(ACTION_LABEL[w.action]) }),
    ),
    w.replaces === undefined
      ? null
      : el(
          "div",
          { class: "replaces" },
          el("p", { class: "at", text: t("replaces") }),
          el("pre", { class: "quote", text: w.replaces }),
        ),
    textArea,
  );
  const sync = () => {
    const now = isEdited(item, index);
    block.classList.toggle("is-edited", now);
    block.querySelector(".edited").hidden = !now;
    block.querySelector(".link").hidden = !now;
    renderList();
  };
  pathInput.addEventListener("input", () => {
    setEdit(item, index, "path", pathInput.value);
    sync();
  });
  textArea.addEventListener("input", () => {
    setEdit(item, index, "text", textArea.value);
    sync();
  });
  return block;
}

function proposedPanel(item, writes = item.writes) {
  return writes.map((w) =>
    el(
      "div",
      { class: "panel" },
      el("p", {
        class: "at",
        text: `${t(ACTION_LABEL[w.action])} · ${w.path}`,
      }),
      w.replaces === undefined
        ? null
        : el("pre", { class: "quote was", text: w.replaces }),
      w.text ? el("pre", { class: "quote", text: w.text }) : null,
    ),
  );
}

function renderPlate() {
  const plate = $("plate");
  const item = byId(state.open);
  if (items.length === 0) {
    plate.replaceChildren(
      el(
        "div",
        { class: "panel empty" },
        icon("i-clear"),
        el("h3", { text: t("empty") }),
      ),
    );
    return;
  }
  if (!item) {
    plate.replaceChildren(
      el(
        "div",
        { class: "panel empty" },
        el("h3", { text: t("pickControl") }),
        el("p", { text: t("pickControlBody") }),
      ),
    );
    return;
  }
  const n = number.get(item.id);
  const parts = [];
  if (isFailed(item)) {
    const final = item.writes.map((w, i) => ({ ...w, ...editOf(item, i) }));
    parts.push(plateHead(item, t("notWritten", { n })));
    parts.push(
      el(
        "div",
        { class: "panel" },
        resultOf(item).writes.map((w, i) =>
          w.ok
            ? el("p", { class: "path", text: `${t("wrote")} ${w.file}` })
            : el("p", { class: "fail", text: `${final[i].path}: ${w.error}` }),
        ),
      ),
    );
    parts.push(...proposedPanel(item, final));
    parts.push(
      el(
        "div",
        { class: "acts" },
        el("span", { class: "hint solo", text: t("failedHint") }),
      ),
    );
    plate.replaceChildren(...parts);
    return;
  }
  const pair = item.pairWith ? byId(item.pairWith) : null;
  if (pair)
    parts.push(
      el(
        "div",
        { class: "pair" },
        icon("i-link"),
        el("b", { text: t("pairedWith", { n: number.get(pair.id) }) }),
        el("span", { text: t("pairedHint") }),
      ),
    );
  parts.push(plateHead(item, item.summary));
  if (item.group === "delete" || (!item.editable && item.writes.length))
    parts.push(...proposedPanel(item));
  parts.push(quotePanel(item));
  if (item.editable)
    item.writes.forEach((_, i) => parts.push(writeBlock(item, i)));
  if (item.decidable && !results) {
    const d = decisionOf(item);
    const both = Boolean(pair);
    parts.push(
      el(
        "div",
        { class: "acts" },
        el(
          "button",
          {
            type: "button",
            class: "btn pri",
            disabled: locked(),
            "aria-pressed": d === "approved" ? "true" : "false",
            onclick: () => decide(item, "approved"),
          },
          icon("i-check"),
          t(both ? "approveBoth" : "approve"),
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn",
            disabled: locked(),
            "aria-pressed": d === "rejected" ? "true" : "false",
            onclick: () => decide(item, "rejected"),
          },
          icon("i-x"),
          t(both ? "rejectBoth" : "reject"),
        ),
        el("span", {
          class: "hint",
          text: t(item.group === "delete" ? "deleteHint" : "nextHint"),
        }),
      ),
    );
  }
  plate.replaceChildren(...parts);
  plate.scrollTop = 0;
}

function tallyItem(n, label) {
  return el("span", {}, el("b", { text: String(n) }), label);
}

function renderBar() {
  const decidable = items.filter((i) => i.decidable);
  const tally = $("tally");
  const why = $("why");
  const apply = $("apply");
  const chat = $("chat");
  why.classList.toggle("is-error", Boolean(refused));
  if (results) {
    const withResult = items.filter((i) => resultOf(i));
    const failed = withResult.filter(isFailed).length;
    tally.replaceChildren(
      tallyItem(withResult.length - failed, t("countWritten")),
      tallyItem(failed, t("countFailed")),
      tallyItem(
        decidable.filter((i) => isRejected(decisionOf(i))).length,
        t("countRejected"),
      ),
    );
    why.textContent = t("resultsInChat");
    apply.hidden = true;
    chat.hidden = true;
    return;
  }
  const count = (fn) => decidable.filter((i) => fn(decisionOf(i))).length;
  const undecided = count((d) => d === "undecided");
  tally.replaceChildren(
    tallyItem(
      count((d) => d === "approved"),
      t("countApproved"),
    ),
    tallyItem(count(isRejected), t("countRejected")),
    tallyItem(undecided, t("countUndecided")),
  );
  why.textContent = refused
    ? t("refused", { error: refused })
    : undecided
      ? t("applyBlocked", { n: undecided })
      : t("applyReady");
  apply.textContent = t("apply");
  apply.disabled = locked() || sending || undecided > 0;
  chat.disabled = locked() || sending;
  $("chat-text").textContent = t("openInChat");
}

function renderHeader() {
  const status = $("status");
  status.hidden = state.phase !== "applying" || Boolean(results);
  $("status-text").textContent = t("applying");
}

function render() {
  renderHeader();
  renderTabs();
  renderList();
  renderPlate();
  renderBar();
}

function focusRow(id, scroll = true) {
  const row = document.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: "nearest" });
  if (scroll) row.focus();
}

function openItem(id) {
  state.open = id;
  save();
  render();
  focusRow(id);
}

function moveOpen(step) {
  if (!items.length) return;
  const at = items.findIndex((i) => i.id === state.open);
  const next = at < 0 ? 0 : Math.min(items.length - 1, Math.max(0, at + step));
  openItem(items[next].id);
}

function decisionsBody() {
  return {
    mode: "review",
    items: items
      .filter((i) => i.decidable)
      .map((item) => {
        const decision = decisionOf(item) === "approved" ? "approve" : "reject";
        const entry = { id: item.id, decision };
        if (decision === "approve" && item.editable) {
          const writes = item.writes
            .map((w, index) => {
              const cur = editOf(item, index);
              const change = { index };
              if (cur.path !== w.path) change.path = cur.path;
              if (cur.text !== w.text) change.text = cur.text;
              return change;
            })
            .filter((c) => "path" in c || "text" in c);
          if (writes.length) entry.writes = writes;
        }
        return entry;
      }),
  };
}

async function post(body) {
  const res = await fetch("apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  try {
    return (await res.json()).error ?? String(res.status);
  } catch {
    return String(res.status);
  }
}

async function apply() {
  if (sending) return;
  refused = "";
  sending = true;
  renderBar();
  let error;
  try {
    error = await post(decisionsBody());
  } catch (e) {
    error = String(e?.message ?? e);
  }
  sending = false;
  if (error) {
    const delivered = await adoptDelivered();
    if (delivered === "chat") return showMovedToChat();
    if (delivered === "review") error = "";
  }
  if (error) {
    refused = error;
    renderBar();
    return;
  }
  state.phase = "applying";
  save();
  render();
  pollResults();
}

async function fetchResults() {
  try {
    const res = await fetch("results");
    if (res.status !== 200) return false;
    results = await res.json();
    state.phase = "done";
    save();
    render();
    return true;
  } catch {
    return false;
  }
}

async function pollResults() {
  while (!(await fetchResults())) await new Promise((r) => setTimeout(r, 1000));
}

async function moveToChat() {
  refused = "";
  let error;
  try {
    error = await post({ mode: "chat" });
  } catch (e) {
    error = String(e?.message ?? e);
  }
  if (error && (await adoptDelivered()) === "review") {
    render();
    return pollResults();
  }
  if (error) {
    refused = error;
    renderBar();
    return;
  }
  showMovedToChat();
}

function showMovedToChat() {
  $("main").replaceChildren(
    el("div", { class: "panel moved" }, el("h3", { text: t("movedToChat") })),
  );
  $("tabs").replaceChildren();
  $("bar").hidden = true;
}

async function adoptDelivered() {
  let delivered;
  try {
    const res = await fetch("decisions");
    if (res.status !== 200) return "none";
    delivered = await res.json();
  } catch {
    return "none";
  }
  if (delivered.mode === "chat") return "chat";
  state.decisions = dict();
  state.edits = dict();
  for (const id of delivered.rejected) state.decisions[id] = "rejected";
  for (const { id, writes } of delivered.approved) {
    state.decisions[id] = "approved";
    state.edits[id] = writes.map((w) =>
      w.edited ? { path: w.path, text: w.text } : {},
    );
  }
  if (state.phase === "review") state.phase = "applying";
  save();
  return "review";
}

function effectiveTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function paintThemeButton() {
  $("theme").classList.toggle("is-dark", effectiveTheme() === "dark");
}
function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME);
  } catch {}
  if (saved === "dark" || saved === "light")
    document.documentElement.dataset.theme = saved;
  paintThemeButton();
  matchMedia("(prefers-color-scheme: dark)").addEventListener(
    "change",
    paintThemeButton,
  );
  $("theme").addEventListener("click", () => {
    const next = effectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME, next);
    } catch {}
    paintThemeButton();
  });
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function main() {
  initTheme();
  proposals = await (await fetch("proposals.json")).json();
  const lang = pickLanguage(proposals.language);
  S = STRINGS[lang];
  document.documentElement.lang = lang === "zh-TW" ? "zh-Hant-TW" : "en";
  const title = proposals.mode === "audit" ? t("auditTitle") : t("title");
  document.title = `Mimir · ${title}`;
  $("mode").textContent = title;
  $("theme").setAttribute("aria-label", t("theme"));
  $("theme").title = t("theme");
  const repo =
    proposals.repo.split(/[\\/]/).filter(Boolean).pop() ?? proposals.repo;
  $("sheet-source").textContent = proposals.source;
  $("sheet-sub").textContent = `${repo} · ${today()}`;

  const groups = proposals.mode === "audit" ? ["delete"] : GROUPS;
  items = groups.flatMap((g) => proposals.items.filter((i) => i.group === g));
  items.forEach((item, i) => number.set(item.id, i + 1));
  $("sheet-count").textContent = t("controls", { n: items.length });

  load();
  if (state.open !== null && !byId(state.open)) state.open = null;
  if (state.open === null && state.phase === "review")
    state.open =
      (items.find((i) => decisionOf(i) === "undecided") ?? items[0])?.id ??
      null;

  $("apply").addEventListener("click", apply);
  $("chat").addEventListener("click", moveToChat);
  document.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
    const decision = { KeyA: "approved", KeyR: "rejected" }[e.code];
    const item = byId(state.open);
    if (!decision || !item?.decidable || results || locked()) return;
    e.preventDefault();
    decide(item, decision);
  });
  $("list").addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "j") moveOpen(1);
    else if (e.key === "ArrowUp" || e.key === "k") moveOpen(-1);
    else return;
    e.preventDefault();
  });

  if ((await adoptDelivered()) === "chat") return showMovedToChat();
  render();
  if (state.phase !== "review" && !(await fetchResults())) pollResults();
}

main();
