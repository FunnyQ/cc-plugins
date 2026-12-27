import { store } from "../app.js";
import { esc } from "./html.js";
import { icon } from "./icons.js";
import { createInspector, stepSpan } from "./inspector.js";
import { createLatestIndicator } from "./latest-indicator.js";
import { jsonBlock, markdown } from "./rich-text.js";
import { stepDetail } from "./step-detail.js";
import { clockTime, duration } from "./time.js";
import {
  currentTurn,
  buildTurns,
  describeStep,
  flatSteps,
  parseEntry,
  summarizeSteps,
} from "./transcript-model.js";

const PAGE = 200;
const FILL_PROMPTS = 4;
const FILL_ROUNDS = 4;
const READ_WINDOW = 2 * 1024 * 1024; // MAX_BACKLOG_READ_BYTES in transcript.rs
const MAX_PAGES = 60;
const NEAR_TOP = 600;
const OVERSIZED = "Entries over 2 MB were not loaded here";
const LISTED_STEPS = 5;
const INLINE_LINES = 16;

const proseCache = new WeakMap();
function prose(item) {
  if (!proseCache.has(item))
    proseCache.set(item, jsonBlock(item.text) ?? markdown(item.text));
  return proseCache.get(item);
}

function delta(added, removed) {
  if (!added && !removed) return "";
  return (
    '<span class="delta">' +
    (added ? `<span class="delta__add">+${added}</span>` : "") +
    (added && removed ? " " : "") +
    (removed ? `<span class="delta__remove">−${removed}</span>` : "") +
    "</span>"
  );
}

function stepRow(step, level) {
  const d = describeStep(step);
  const inside = step.children.length ? summarizeSteps([step]) : null;
  const detail = inside ? inside.text : d.detail;
  const html =
    '<button type="button" class="step' +
    (step.failed ? " is-failed" : "") +
    '" data-step="' +
    esc(step.key) +
    '">' +
    icon(d.group) +
    '<span class="step__text">' +
    (d.verb ? "<b>" + esc(d.verb) + "</b> " : "") +
    esc(d.target) +
    (detail ? ' <span class="step__detail">' + esc(detail) + "</span>" : "") +
    "</span>" +
    (step.failed ? '<span class="step__failed">Failed</span>' : "") +
    delta(inside?.added ?? d.added, inside?.removed ?? d.removed) +
    '<span class="step__span">' +
    stepSpan(step) +
    "</span></button>";
  if (level !== "full") return html;
  return (
    html +
    '<div class="step-inline">' +
    stepDetail(step, { limit: INLINE_LINES, where: "in the step details" }) +
    step.children.map((child) => stepRow(child, "steps")).join("") +
    "</div>"
  );
}

function foldLine(attr, open, steps, says = 0) {
  const sum = summarizeSteps(steps);
  const said = says ? (says === 1 ? "1 update" : says + " updates") : "";
  const groups = [
    ...new Set(flatSteps(steps).map((s) => describeStep(s).group)),
  ].slice(0, 5);
  return (
    '<button type="button" class="fold" ' +
    attr +
    ' aria-expanded="' +
    open +
    '">' +
    '<span class="fold__icons">' +
    groups.map(icon).join("") +
    "</span>" +
    '<span class="fold__text">' +
    esc([sum.text, said].filter(Boolean).join(", ")) +
    "</span>" +
    (sum.failed
      ? '<span class="step__failed">' + sum.failed + " failed</span>"
      : "") +
    delta(sum.added, sum.removed) +
    '<span class="fold__caret">' +
    icon("right") +
    "</span></button>"
  );
}

function askHtml(block) {
  return (
    '<div class="ask">' +
    block.answers
      .map(
        (a) =>
          '<p class="ask__question">' +
          esc(a.question) +
          "</p>" +
          (a.answer
            ? '<p class="ask__answer">You answered <strong>' +
              esc(a.answer) +
              "</strong></p>"
            : '<p class="ask__answer">Options: ' +
              esc(a.options.join(", ")) +
              "</p>"),
      )
      .join("") +
    "</div>"
  );
}

function promptHtml(turn, isOpen) {
  const p = turn.prompt;
  const who =
    p.from === "you"
      ? p.midTurn
        ? "You, while it worked"
        : "You"
      : p.from === "task"
        ? "Task finished"
        : "Sent by " + p.from;
  const long = p.text.length > 420 || p.text.split("\n").length > 6;
  const task = p.task;
  const usage = task
    ? [
        task.tokens && task.tokens.toLocaleString() + " tokens",
        task.tools && task.tools.toLocaleString() + " tool calls",
        duration(task.durationMs),
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  return (
    '<header class="prompt__head"><span class="prompt__who">' +
    esc(who) +
    "</span>" +
    (task && task.status !== "completed"
      ? '<span class="step__failed">' + esc(task.status) + "</span>"
      : "") +
    "<span>" +
    esc(usage) +
    "</span>" +
    '<time datetime="' +
    esc(turn.at || "") +
    '">' +
    esc(clockTime(turn.at)) +
    "</time>" +
    (turn.durationMs
      ? "<span>took " + duration(turn.durationMs) + "</span>"
      : "") +
    "</header>" +
    '<div class="prompt__text' +
    (long && !isOpen ? " is-clamped" : "") +
    '">' +
    esc(p.text) +
    "</div>" +
    (p.images
      ? '<p class="prompt__images">' +
        (p.images === 1 ? "1 image attached" : p.images + " images attached") +
        "</p>"
      : "") +
    (task?.body
      ? '<details class="prompt__result"><summary>Read its report</summary><div class="prose">' +
        markdown(task.body) +
        "</div></details>"
      : "") +
    (long
      ? '<button type="button" class="text-button" data-prompt="' +
        esc(turn.key) +
        '">' +
        (isOpen ? "Show less" : "Show all") +
        "</button>"
      : "")
  );
}

// One flat list of keyed rows per turn, so a live update repaints only the rows that changed.
export function turnRows(turn, level, opened) {
  const rows = [];
  if (turn.prompt)
    rows.push({
      key: "p",
      cls: "prompt" + (turn.prompt.from === "you" ? "" : " is-relayed"),
      html: promptHtml(turn, opened.has("prompt:" + turn.key)),
    });
  const lastSay = turn.blocks.findLastIndex((b) => b.kind === "say");
  const isOpen = level !== "gist" || opened.has("turn:" + turn.key);
  if (level === "gist") {
    const hidden = turn.blocks.filter(
      (b, i) => b.kind === "work" || (b.kind === "say" && i !== lastSay),
    );
    const steps = hidden.flatMap((b) => b.steps ?? []);
    if (steps.length)
      rows.push({
        key: "fold",
        cls: "well",
        html: foldLine(
          'data-turn="' + esc(turn.key) + '"',
          isOpen,
          steps,
          hidden.filter((b) => b.kind === "say").length,
        ),
      });
  }
  turn.blocks.forEach((block, i) => {
    if (block.kind === "say") {
      if (!isOpen && i !== lastSay) return;
      rows.push({
        key: block.key,
        cls: "say prose" + (i === lastSay ? "" : " is-interim"),
        html: prose(block.source),
      });
    } else if (block.kind === "ask") {
      rows.push({ key: block.key, cls: "row", html: askHtml(block) });
    } else if (block.kind === "notice") {
      rows.push({
        key: block.key,
        cls: "notice is-" + block.tone,
        html: esc(block.text),
      });
    } else if (isOpen) {
      const many = block.steps.length > LISTED_STEPS && level !== "full";
      const listed = !many || opened.has("work:" + block.key);
      rows.push({
        key: block.key,
        cls: "well",
        html:
          (many
            ? foldLine(
                'data-work="' + esc(block.key) + '"',
                listed,
                block.steps,
              )
            : "") +
          (listed
            ? '<div class="steps">' +
              block.steps.map((s) => stepRow(s, level)).join("") +
              "</div>"
            : ""),
      });
    }
  });
  return rows;
}

function patchRows(parent, rows, animate) {
  const nodes = (parent.__rows ??= new Map());
  const keep = new Set(rows.map((r) => r.key));
  for (const [key, node] of nodes) {
    if (keep.has(key)) continue;
    node.remove();
    nodes.delete(key);
  }
  rows.forEach((row, i) => {
    let node = nodes.get(row.key);
    if (!node) {
      node = document.createElement("div");
      node.className = row.cls + (animate ? " is-arriving" : "");
      nodes.set(row.key, node);
    } else if (node.__cls !== row.cls) {
      node.className = row.cls;
    }
    node.__cls = row.cls;
    if (parent.children[i] !== node)
      parent.insertBefore(node, parent.children[i] ?? null);
    if (node.__html !== row.html) {
      node.innerHTML = row.html;
      node.__html = row.html;
    }
  });
}

export function initTranscript(rootEl, { rail, reading, inspectorEl } = {}) {
  if (!rootEl) return;

  let es = null;
  let items = [];
  let turns = [];
  let seq = 0;
  const seen = new Set(); // reconnects resend the backlog
  const opened = new Set();
  let stepIndex = new Map();
  let queued = false;
  let pendingNew = 0;
  let historyStart = 0;
  let hasMore = false;
  let loadingOlder = false;
  let fillRounds = 0;
  let overlap = false;
  let live = false;
  let session = null;
  let provider = "claude";
  let marked = null;

  rootEl.innerHTML =
    '<div class="transcript__older"></div><div class="transcript__body"></div>' +
    '<div class="transcript__live is-off"></div><p class="transcript__empty"></p>';
  const olderEl = rootEl.querySelector(".transcript__older");
  const bodyEl = rootEl.querySelector(".transcript__body");
  const liveEl = rootEl.querySelector(".transcript__live");
  const emptyEl = rootEl.querySelector(".transcript__empty");
  const latest = createLatestIndicator(rootEl, {
    single: "New activity",
    plural: "new",
  });

  const inspector = inspectorEl
    ? createInspector(inspectorEl, {
        source: {
          find: (key) => stepIndex.get(key),
          order: () => [...stepIndex.keys()],
        },
        onMove(key) {
          marked = key;
          store.detailOpen = !!key;
          markStep(true);
        },
      })
    : null;

  function markStep(reveal) {
    for (const el of bodyEl.querySelectorAll(".step.is-marked"))
      if (el.dataset.step !== marked) el.classList.remove("is-marked");
    if (!marked) return;
    const el = bodyEl.querySelector('[data-step="' + CSS.escape(marked) + '"]');
    if (!el) return;
    el.classList.add("is-marked");
    if (reveal) el.scrollIntoView({ block: "nearest" });
  }

  function reset() {
    items = [];
    turns = [];
    seq = 0;
    seen.clear();
    opened.clear();
    stepIndex = new Map();
    pendingNew = 0;
    historyStart = 0;
    hasMore = false;
    loadingOlder = false;
    fillRounds = 0;
    live = false;
    inspector?.close();
    bodyEl.innerHTML = "";
    bodyEl.__rows = new Map();
    if (rail) rail.innerHTML = "";
    latest.reset();
    paintEdges();
  }

  function ingest(entry) {
    const key = entry?.uuid ?? JSON.stringify(entry);
    if (seen.has(key)) {
      overlap = true;
      return [];
    }
    seen.add(key);
    const parsed = parseEntry(entry);
    for (const item of parsed) item.key = "k" + ++seq;
    return parsed;
  }

  function paint(animate = false) {
    turns = buildTurns(items);
    stepIndex = new Map();
    for (const turn of turns)
      for (const block of turn.blocks)
        for (const step of block.steps ?? []) {
          stepIndex.set(step.key, step);
          for (const child of step.children) stepIndex.set(child.key, child);
        }
    const nodes = bodyEl.__rows ?? new Map();
    patchRows(
      bodyEl,
      turns.map((t) => ({ key: t.key, cls: "turn", html: undefined })),
      false,
    );
    for (const turn of turns)
      patchRows(
        bodyEl.__rows.get(turn.key),
        turnRows(turn, store.level ?? "gist", opened),
        animate && nodes.size > 0,
      );
    paintRail();
    paintEdges();
    inspector?.refresh();
    markStep(false);
  }

  function paintEdges() {
    olderEl.innerHTML = hasMore
      ? '<button type="button" class="text-button" data-older>' +
        (loadingOlder ? "Loading earlier turns" : "Load earlier turns") +
        "</button>"
      : turns.length
        ? "<span>Start of this session</span>"
        : "";
    emptyEl.hidden = turns.length > 0;
    emptyEl.textContent = session
      ? "Nothing in this transcript yet. New turns appear here as they happen."
      : "Pick a session to read its transcript.";
    paintLive();
  }

  function paintLive() {
    const status = store.selectedLiveStatus;
    const on = turns.length > 0 && status === "working";
    liveEl.classList.toggle("is-off", !on);
    if (!on) return;
    const block = turns.at(-1).blocks.at(-1);
    const step = block?.kind === "work" ? block.steps.at(-1) : null;
    const d = step && !step.endedAt ? describeStep(step) : null;
    const html =
      '<span class="live-mark"></span><span>' +
      (d ? esc([d.verb, d.target].filter(Boolean).join(" ")) : "Working") +
      "</span>";
    if (liveEl.__html !== html) liveEl.innerHTML = liveEl.__html = html;
  }

  function paintRail() {
    if (!rail) return;
    const html = turns
      .filter((t) => t.prompt)
      .map(
        (t) =>
          '<button type="button" class="rail__turn" data-jump="' +
          esc(t.key) +
          '"><i></i><span>' +
          esc(t.prompt.text.split("\n")[0].slice(0, 90) || "Image") +
          "</span></button>",
      )
      .join("");
    if (rail.__html !== html) rail.innerHTML = rail.__html = html;
    trackReading();
  }

  function trackReading() {
    if (!rail || !bodyEl.children.length) return;
    const nodes = turns.map((turn) => bodyEl.__rows.get(turn.key));
    const index = currentTurn(
      nodes.map((node) => node.offsetTop),
      rootEl.scrollTop + 90,
      latest.atBottom(),
    );
    const current = { turn: turns[index], node: nodes[index] };
    const key = current.turn.key;
    for (const b of rail.children)
      b.classList.toggle("is-current", b.dataset.jump === key);
    const promptNode = current.node.firstElementChild;
    const passed =
      current.turn.prompt &&
      rootEl.scrollTop > current.node.offsetTop + promptNode.offsetHeight;
    reading.classList.toggle("is-shown", !!passed);
    reading.dataset.jump = key;
    if (passed) reading.textContent = current.turn.prompt.text.split("\n")[0];
  }

  function jump(key) {
    const node = bodyEl.__rows.get(key);
    if (node)
      rootEl.scrollTo({
        top: node.offsetTop - 12,
        behavior: store.calm ? "auto" : "smooth",
      });
  }

  function schedulePaint() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const pinned = latest.atBottom();
      const top = rootEl.scrollTop;
      const count = pendingNew;
      pendingNew = 0;
      paint(live);
      if (!pinned) rootEl.scrollTop = top;
      latest.notify(pinned, count);
    });
  }

  const nearTop = () => rootEl.scrollTop < NEAR_TOP;

  async function loadOlder() {
    if (loadingOlder || !hasMore || !session || historyStart <= 0) return;
    loadingOlder = true;
    paintEdges();
    const asked = session;
    let loaded = false;
    try {
      let older = [];
      for (
        let page = 0;
        hasMore && page < MAX_PAGES && !older.some((i) => i.kind === "prompt");
        page++
      ) {
        const before = historyStart;
        const res = await fetch(
          `/api/transcript/history?session=${encodeURIComponent(session)}&provider=${encodeURIComponent(provider)}&before=${before}&limit=${PAGE}`,
        );
        if (!res.ok || asked !== session) return;
        const data = await res.json();
        if (asked !== session) return;
        older = [...(data?.entries ?? []).flatMap(ingest), ...older];
        historyStart = Number(data?.historyStart) || 0;
        // One line longer than the server's read window never moves the cursor, so step over it.
        if (historyStart >= before) {
          historyStart = Math.max(0, before - READ_WINDOW);
          if (older[0]?.title !== OVERSIZED)
            older.unshift({
              kind: "note",
              title: OVERSIZED,
              text: "The daemon reads 2 MB at a time, so a longer entry cannot be shown.",
              key: "k" + ++seq,
            });
        }
        hasMore = !!data?.hasMore && historyStart > 0;
      }
      const pinned = latest.atBottom();
      const height = rootEl.scrollHeight;
      const top = rootEl.scrollTop;
      items = [...older, ...items];
      paint();
      rootEl.scrollTop = pinned
        ? rootEl.scrollHeight
        : rootEl.scrollHeight - height + top;
      loaded = true;
    } catch {
      // The button stays, so the person can ask again.
    } finally {
      requestAnimationFrame(() => {
        if (asked !== session) return;
        loadingOlder = false;
        paintEdges();
        if (loaded && nearTop() && !latest.atBottom()) loadOlder();
        else fill();
      });
    }
  }

  // The backlog is counted in raw lines, and one long turn can fill all of it.
  function fill() {
    const prompts = turns.filter((t) => t.prompt).length;
    if (prompts >= FILL_PROMPTS || fillRounds >= FILL_ROUNDS) return;
    fillRounds++;
    loadOlder();
  }

  // The live line, the composer and late fonts all change heights without a scroll event.
  let atEnd = true;
  const resizes = new ResizeObserver(() => {
    if (atEnd) rootEl.scrollTop = rootEl.scrollHeight;
  });
  for (const el of [rootEl, bodyEl, liveEl]) resizes.observe(el);

  rootEl.addEventListener("scroll", () => {
    atEnd = latest.atBottom();
    if (nearTop()) loadOlder();
    trackReading();
  });
  // A transcript shorter than its pane never fires a scroll event.
  rootEl.addEventListener(
    "wheel",
    (e) => {
      if (e.deltaY < 0 && nearTop()) loadOlder();
    },
    { passive: true },
  );

  bodyEl.addEventListener("click", (e) => {
    const step = e.target.closest("[data-step]");
    if (step) return inspector?.open(step.dataset.step);
    const fold = e.target.closest("[data-turn], [data-work], [data-prompt]");
    if (!fold) return;
    const [kind, key] = Object.entries(fold.dataset)[0];
    const id = kind + ":" + key;
    if (!opened.delete(id)) opened.add(id);
    atEnd = false;
    paint();
  });
  olderEl.addEventListener("click", () => loadOlder());
  for (const el of [rail, reading])
    el?.addEventListener("click", (e) => {
      const target = e.target.closest("[data-jump]");
      if (target) jump(target.dataset.jump);
    });

  function open(nextSession, nextProvider = "claude") {
    es?.close();
    es = null;
    session = nextSession || null;
    provider = nextProvider || "claude";
    reset();
    connect();
  }

  function connect() {
    if (!session || document.hidden) return;
    overlap = false;
    es = new EventSource(
      "/api/transcript/stream?session=" +
        encodeURIComponent(session) +
        "&provider=" +
        encodeURIComponent(provider),
    );
    es.onmessage = (e) => {
      if (!e.data) return;
      let entry;
      try {
        entry = JSON.parse(e.data);
      } catch {
        return; // skip unparseable frames
      }
      const parsed = ingest(entry);
      if (!parsed.length) return;
      items.push(...parsed);
      pendingNew++;
      schedulePaint();
    };
    es.addEventListener("backlog-done", (e) => {
      if (live) {
        // A reconnect replays only the newest lines; with none known, some were missed.
        if (!overlap && items.length) open(session, provider);
        overlap = false;
        return;
      }
      const meta = e.data ? JSON.parse(e.data) : {};
      historyStart = Number(meta.historyStart) || 0;
      hasMore = !!meta.hasMore && historyStart > 0;
      paint();
      live = true;
      latest.scrollToBottom(false);
      latest.setEnabled(true);
      fill();
    });
  }

  store.applyLevel = () => {
    const anchor = reading?.dataset.jump;
    const pinned = latest.atBottom();
    const before = bodyEl.__rows.get(anchor)?.offsetTop ?? 0;
    opened.clear();
    paint();
    if (pinned) latest.scrollToBottom(false);
    else
      rootEl.scrollTop += (bodyEl.__rows.get(anchor)?.offsetTop ?? 0) - before;
  };
  // A browser opens six connections per host, so hidden tabs must not hold any.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      es?.close();
      es = null;
    } else if (!es) connect();
  });
  store.subscribe((_project, id, name) => open(id, name));
  store.subscribeSessions?.(paintLive);
  open(store.selectedSessionId, store.selectedProvider);
}
