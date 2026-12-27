import { createApp, nextTick, reactive } from "./vendor/petite-vue.es.js";
import {
  clock,
  connectEvents,
  elapsedByTask,
  foldLog,
  failedRowKeys,
  headline,
  isInFlight,
  outcomeOf,
  rememberRationales,
  roleOf,
  runElapsed,
  shownState,
  splitMessage,
} from "./modules/fleet.js";
import {
  allHarnessTokens,
  escapeHtml,
  formatModelList,
  formatScore,
  formatTokens,
  freshTokens,
  renderInline,
  renderRationale,
  renderRubric,
  tokenTier,
  totalTokens,
  waveHint,
} from "./modules/format.js";
import { PLATE, layoutMap, lineage } from "./modules/map.js";
import { createSky } from "./modules/sky.js";
import {
  reportFields,
  searchChapters,
  splitLead,
  tally,
} from "./modules/transcript.js";

const TREE_POLL_MS = 3_000;
const TRANSCRIPT_POLL_MS = 2_500;
const MAX_TICKS = 24;

const STATES = [
  ["in-progress", "in flight"],
  ["ready", "ready"],
  ["blocked", "blocked"],
  ["done", "landed"],
  ["failed", "failed"],
  ["invalid", "unreadable"],
];
const OUTCOME_WORDS = {
  flying: "In flight",
  passed: "Passed",
  failed: "Failed",
  lost: "Never reported back",
  finished: "",
};
const ROLE_ICONS = {
  dev: "dev",
  verify: "verify",
  requalify: "verify",
  reverify: "verify",
  judge: "judge",
  review: "review",
  fix: "fix",
  land: "land",
  scout: "scout",
  commit: "commit",
};

const $ = (selector) => document.querySelector(selector);
const remembered = (name, fallback) =>
  localStorage.getItem(`flightdeck:${name}`) ?? fallback;
const remember = (name, value) =>
  localStorage.setItem(`flightdeck:${name}`, value);
const count = (amount, word) => `${amount} ${word}${amount === 1 ? "" : "s"}`;
const present = (counts) => (counts ? formatTokens(freshTokens(counts)) : "");

function pageFromHash() {
  const [, kind, id] = /^#\/(task|agent)\/(.+)$/.exec(location.hash) ?? [];
  try {
    return kind
      ? { kind, id: decodeURIComponent(id) }
      : { kind: "run", id: "" };
  } catch {
    return { kind: "run", id: "" };
  }
}
const depthOfPage = ({ kind }) => ["run", "task", "agent"].indexOf(kind);

const store = reactive({
  tree: { repo: "", slug: "", tasks: [], errors: [], waves: { remaining: 0 } },
  title: "Flightdeck",
  loading: true,
  loadError: "",
  connection: "reconnecting",
  logPresent: false,
  usage: { agentCount: 0 },
  spend: "",
  elapsed: "",
  now: Date.now(),

  plates: [],
  fieldStyle: {},
  tally: [],
  onlyState: "",
  focusRef: "",

  page: pageFromHash(),
  pageKey: "",
  direction: "",
  query: "",
  filter: "agents",
  filters: [],
  line: { text: "" },
  flying: [],
  log: [],
  task: null,
  agent: null,
  found: false,
  taskRef: "",

  transcript: { status: "", brief: "", summary: "" },
  chapters: [],
  report: [],
  opened: {},
  openSteps: {},
  whole: {},
  copied: "",
  here: "",
  atEnd: true,
  depth: remembered("depth", "read"),
  depths: [
    {
      id: "skim",
      label: "Skim",
      hint: "One sentence per thought, plus failures",
    },
    { id: "read", label: "Read", hint: "Full thoughts, tool calls folded" },
    { id: "trace", label: "Trace", hint: "Every tool call listed" },
  ],

  wide: false,
  sky: remembered("sky", "on") === "on",
  skyWorks: true,
  theme: remembered("theme", "auto"),
  themes: ["auto", "light", "dark"],

  icon: (name) =>
    `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><use href="#i-${name}" /></svg>`,
  roleIcon: (row) => ROLE_ICONS[roleOf(row)] ?? "note",
  roleName: (row) =>
    roleOf(row).replace(/^./, (letter) => letter.toUpperCase()) +
    (row.lens ? ` (${row.lens})` : ""),
  stateName: (state) =>
    STATES.find(([id]) => id === state)[1].replace(/^./, (letter) =>
      letter.toUpperCase(),
    ),
  since: (startMs) => clock(store.now - startMs),
  scoreLine: (score) =>
    score.hardFailed
      ? `Hard fail${score.vetoedBy?.length ? `: ${score.vetoedBy.join(", ")}` : ""}`
      : `${score.passed ? "Clears" : "Misses"} the ${score.threshold} pass line`,
  emptyLog: () =>
    store.query || store.filter !== "agents"
      ? "Nothing in the log matches."
      : "Agents appear here as soon as they report to the run log.",
  emptyTranscript: () =>
    store.query
      ? "Nothing in this transcript matches."
      : "This agent has not written anything yet.",
  missingPage: () => `This run has no ${store.page.kind} "${store.page.id}".`,
  inline: (text) => renderInline(text),
  formatScore,
  renderRubric,
  waveHint,

  mounted: () => queueMicrotask(start),
  derive,
  go,
  back,
  hover,
  unhover,
  tilt,
  showOnly(state) {
    store.onlyState = store.onlyState === state ? "" : state;
    paintFocus();
  },
  setFilter(id) {
    store.filter = id;
    derive();
  },
  setDepth(id) {
    store.depth = id;
    store.opened = {};
    remember("depth", id);
  },
  isOpen: (chapter) =>
    store.opened[chapter.id] ?? (store.depth === "trace" || store.query !== ""),
  toggleChapter(chapter) {
    store.opened[chapter.id] = !store.isOpen(chapter);
  },
  resultOf: (step) => store.whole[step.id]?.result ?? step.result,
  codeOf(step, side) {
    const text = store.whole[step.id]?.[side] ?? step[side];
    if (step.tool !== "Edit" || side !== "input") return escapeHtml(text);
    return text
      .split("\n")
      .map((line) => {
        const mark = { "+": "ins", "-": "del" }[line[0]];
        return mark
          ? `<${mark}>${escapeHtml(line)}</${mark}>`
          : escapeHtml(line);
      })
      .join("\n");
  },
  async loadWhole(step) {
    const response = await fetch(
      `/api/transcript?key=${encodeURIComponent(store.page.id)}&step=${encodeURIComponent(step.id)}`,
    );
    if (response.ok) store.whole[step.id] = await response.json();
  },
  async copy(step) {
    const { input, result } = store.whole[step.id] ?? step;
    await navigator.clipboard.writeText(`${input}\n\n${result}`);
    store.copied = step.id;
    setTimeout(() => (store.copied = ""), 1_400);
  },
  jump(id) {
    $(`[data-chapter="${id}"]`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  },
  toEnd() {
    const scroll = $(".c-reader-scroll");
    scroll.scrollTo({ top: scroll.scrollHeight, behavior: "smooth" });
  },
  scrolled,
  toggleSky() {
    store.sky = !store.sky;
    remember("sky", store.sky ? "on" : "off");
    showSky();
  },
  setTheme(name) {
    store.theme = name;
    remember("theme", name);
    document.documentElement.dataset.theme = name;
    sky?.refresh();
  },
});

let rows = [];
let failedKeys = new Set();
let layout = { places: new Map(), edges: [] };
let layoutKey = "";
let statesSeen = null;
let raw = null;
let sky = null;
const scrollTops = new Map();

function entryOf({ row, more = [] }) {
  const { verdict, body } = splitMessage(row.message);
  const outcome = failedKeys.has(row.key) ? "failed" : outcomeOf(row);
  const isScore = row.role === "judge" && row.score;
  const files = row.role === "land" && verdict === "CLEAN" && body.split(", ");
  const gist = isScore
    ? `${formatScore(row.score.weighted)}. ${store.scoreLine(row.score)}`
    : files
      ? `${count(files.length, "file")} merged`
      : splitLead(body).first;
  return {
    key: row.key,
    row,
    outcome,
    more: more.length,
    word:
      OUTCOME_WORDS[outcome] ||
      verdict.toLowerCase().replace(/^./, (letter) => letter.toUpperCase()),
    gist: renderInline(gist),
    took: row.elapsedMs === undefined ? "" : clock(row.elapsedMs),
    tokens: present(row.usage),
    tier: tokenTier(freshTokens(row.usage)),
  };
}

function derive() {
  const { page, query } = store;
  const { tasks } = store.tree;
  store.pageKey = `${page.kind}:${page.id}`;
  store.elapsed = clockOfRun();
  store.line = headline(tasks, store.elapsed);
  failedKeys = failedRowKeys(tasks, rows);

  const agent =
    page.kind === "agent" ? rows.find(({ key }) => key === page.id) : null;
  if (agent) store.agent = describeAgent(agent);
  const ref = page.kind === "task" ? page.id : agent?.ref;
  const task = tasks.find((candidate) => candidate.ref === ref);
  if (task) store.task = describeTask(task);
  store.taskRef = task?.ref ?? "";
  store.found = Boolean(page.kind === "agent" ? agent : task);

  if (page.kind === "run") deriveLog(query.trim().toLowerCase());
  if (page.kind === "agent") deriveChapters();
  paintFocus();
}

function clockOfRun() {
  const run = runElapsed(rows, store.now);
  return run ? clock(run.ms) : "";
}

const onAgent = () => store.page.kind === "agent" && store.found;
const isNote = (row) => row.role === "unknown" && !row.startedAt;

function deriveLog(needle) {
  const landed = rows.filter((row) => !isInFlight(row));
  store.flying = rows.filter(isInFlight);
  const kinds = {
    agents: (row) => !isNote(row),
    trouble: (row) =>
      failedKeys.has(row.key) || ["failed", "lost"].includes(outcomeOf(row)),
    verdicts: (row) => ["passed", "failed"].includes(outcomeOf(row)),
    notes: isNote,
  };
  store.filters = [
    ["agents", "Agents"],
    ["trouble", "Failures"],
    ["verdicts", "Verdicts"],
    ["notes", "Notes"],
  ].map(([id, label]) => ({
    id,
    label,
    count: landed.filter(kinds[id]).length,
  }));
  const matches = (row) =>
    !needle ||
    `${row.ref} ${store.roleName(row)} ${row.message ?? ""}`
      .toLowerCase()
      .includes(needle);
  store.log = foldLog(landed.filter(kinds[store.filter]).filter(matches)).map(
    entryOf,
  );
}

const chronological = (a, b) =>
  (a.startedAt ?? a.endedAt ?? "").localeCompare(
    b.startedAt ?? b.endedAt ?? "",
  );

function agentsOf(ref) {
  return rows.filter((row) => row.ref === ref).sort(chronological);
}

function describeTask(task) {
  const groups = Map.groupBy(agentsOf(task.ref), (row) => row.attempt ?? 0);
  const time = elapsedByTask(rows, store.now)[task.ref];
  return {
    ...task,
    unlocks: store.tree.tasks
      .filter(({ dependsOn }) => dependsOn.includes(task.ref))
      .map(({ ref }) => ref),
    scores: task.latestScore ? [task.latestScore] : [],
    tokens: formatTokens(freshTokens(store.usage.byTask?.[task.ref])),
    codex: present(store.usage.codexByTask?.[task.ref]),
    time: time ? clock(time.ms) : "",
    attemptGroups: [...groups]
      .sort(([a], [b]) => (b || -1) - (a || -1))
      .map(([attempt, members]) => ({
        attempt,
        entries: foldLog(members).map(entryOf),
      })),
  };
}

function describeAgent(row) {
  const siblings = agentsOf(row.ref);
  const at = siblings.findIndex(({ key }) => key === row.key);
  const neighbour = (sibling) =>
    sibling && {
      key: sibling.key,
      name: `${store.roleName(sibling)}${sibling.attempt ? ` #${sibling.attempt}` : ""}`,
    };
  return {
    ...entryOf({ row }),
    message: renderRationale(splitMessage(row.message).body),
    models: formatModelList(
      row.models?.filter((model) => model !== "<synthetic>"),
    ),
    codex: present(row.codexUsage),
    billed: row.usage
      ? `${formatTokens(totalTokens(row.usage))} billed, cache re-reads included`
      : "",
    scores:
      ["judge", "verify"].includes(row.role) && row.score ? [row.score] : [],
    previous: neighbour(siblings[at - 1]),
    next: neighbour(siblings[at + 1]),
    position: `${at + 1} of ${siblings.length}`,
  };
}

function deriveChapters() {
  if (!raw) return;
  const startMs = Date.parse(
    raw.chapters[0]?.at ?? store.agent?.row.startedAt ?? "",
  );
  store.chapters = searchChapters(raw.chapters, store.query).map((chapter) => {
    const { first, rest } = splitLead(chapter.lead);
    const failed = chapter.steps.filter(({ status }) => status === "error");
    const offset = Date.parse(chapter.at) - startMs;
    return {
      ...chapter,
      first,
      rest,
      firstHtml: renderInline(first),
      restHtml: renderRationale(rest),
      failed,
      errors: failed.length,
      tally: tally(chapter.steps),
      weight: Math.min(chapter.steps.length, MAX_TICKS) + 1,
      ticks: chapter.steps.slice(0, MAX_TICKS).map(({ status }) => status),
      offset: offset > 0 ? `+${clock(offset)}` : "",
    };
  });
  const steps = raw.chapters.flatMap((chapter) => chapter.steps);
  const failures = steps.filter(({ status }) => status === "error").length;
  store.transcript.brief = raw.brief;
  store.transcript.summary = [
    count(raw.chapters.filter(({ lead }) => lead).length, "thought"),
    count(steps.length, "tool call"),
    failures && `${failures} failed`,
  ]
    .filter(Boolean)
    .join(", ");
  store.report = reportFields(raw.report);
}

let transcriptTimer;
let transcriptEtag = "";
let transcriptFor = "";

async function loadTranscript() {
  clearTimeout(transcriptTimer);
  const { kind, id } = store.page;
  if (kind !== "agent" || !store.found) return;
  const { row } = store.agent;

  if (transcriptFor !== id) {
    transcriptFor = id;
    transcriptEtag = "";
    raw = null;
    Object.assign(store, {
      chapters: [],
      report: [],
      opened: {},
      openSteps: {},
    });
    store.transcript.status = "loading";
  }
  if (!row.usage) {
    store.transcript.status = isInFlight(row) ? "loading" : "none";
  } else if (!document.hidden) {
    const response = await fetch(
      `/api/transcript?key=${encodeURIComponent(id)}`,
      transcriptEtag ? { headers: { "If-None-Match": transcriptEtag } } : {},
    ).catch(() => null);
    if (transcriptFor !== id || store.page.id !== id) return;
    if (response?.status === 200) {
      const follow = raw && isInFlight(row) && store.atEnd;
      raw = await response.json();
      transcriptEtag = response.headers.get("ETag") ?? "";
      store.transcript.status = "ready";
      deriveChapters();
      if (follow) nextTick(store.toEnd);
      else nextTick(scrolled);
    } else if (!raw) store.transcript.status = "none";
  }
  if (isInFlight(row))
    transcriptTimer = setTimeout(loadTranscript, TRANSCRIPT_POLL_MS);
}

function go(kind, id = "") {
  if (kind === store.page.kind && id === store.page.id) return;
  location.hash = kind === "run" ? "#/" : `#/${kind}/${encodeURIComponent(id)}`;
}

function back() {
  if (store.page.kind === "agent" && store.taskRef) go("task", store.taskRef);
  else go("run");
}

function followHash() {
  const from = store.page;
  scrollTops.set(store.pageKey, $(".c-reader-scroll").scrollTop);
  store.page = pageFromHash();
  const step = depthOfPage(store.page) - depthOfPage(from);
  store.direction = step > 0 ? "-deeper" : step < 0 ? "-shallower" : "-beside";
  store.query = "";
  store.focusRef = "";
  store.atEnd = true;
  derive();
  loadTranscript();
  nextTick(() => {
    $(".c-reader-scroll").scrollTop =
      step < 0 ? (scrollTops.get(store.pageKey) ?? 0) : 0;
    revealPlate();
  });
}

function revealPlate() {
  if (!store.taskRef) return;
  $(`.c-task-plate[data-ref="${CSS.escape(store.taskRef)}"]`)?.scrollIntoView({
    block: "nearest",
    behavior: "smooth",
  });
}

let scrollFrame = 0;
function scrolled() {
  cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(() => {
    const scroll = $(".c-reader-scroll");
    store.atEnd =
      scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
    const line =
      ($(".c-flight-recorder")?.getBoundingClientRect().bottom ?? 0) + 60;
    let here = "";
    for (const chapter of scroll.querySelectorAll("[data-chapter]")) {
      if (here && chapter.getBoundingClientRect().top > line) break;
      here = chapter.dataset.chapter;
    }
    store.here = here;
  });
}

function hover(ref) {
  store.focusRef = ref ?? "";
  paintFocus();
}

function unhover({ currentTarget }) {
  currentTarget.style.removeProperty("--tilt-x");
  currentTarget.style.removeProperty("--tilt-y");
  store.focusRef = "";
  paintFocus();
}

function tilt({ currentTarget, clientX, clientY }) {
  const box = currentTarget.getBoundingClientRect();
  const x = (clientX - box.left) / box.width - 0.5;
  const y = (clientY - box.top) / box.height - 0.5;
  currentTarget.style.setProperty("--tilt-x", `${(-y * 9).toFixed(2)}deg`);
  currentTarget.style.setProperty("--tilt-y", `${(x * 9).toFixed(2)}deg`);
}

function drawMap() {
  const { tasks } = store.tree;
  const pane = $(".c-task-map");
  const style = getComputedStyle(pane);
  const available =
    pane.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight);
  const key = JSON.stringify([
    available,
    tasks.map(({ ref, dependsOn }) => [ref, dependsOn]),
  ]);
  if (key !== layoutKey) {
    layoutKey = key;
    layout = layoutMap(tasks, available);
    store.fieldStyle = {
      width: `${layout.width}px`,
      height: `${layout.height}px`,
    };
    $(".c-map-edges").innerHTML = layout.edges
      .map(
        ({ from, to, d }) =>
          `<path data-from="${escapeHtml(from)}" data-to="${escapeHtml(to)}" pathLength="100" d="${d}" />`,
      )
      .join("");
  }
  drawPlates();
}

function drawPlates() {
  const { tasks } = store.tree;
  const times = elapsedByTask(rows, store.now);
  const working = Map.groupBy(rows.filter(isInFlight), ({ ref }) => ref);
  store.plates = tasks.map((task) => {
    const { x, y } = layout.places.get(task.ref);
    const isCyclic = layout.cyclic.has(task.ref);
    const time = times[task.ref];
    const crew = working.get(task.ref) ?? [];
    const claude = store.usage.byTask?.[task.ref];
    const codex = store.usage.codexByTask?.[task.ref];
    const spend =
      claude || codex ? formatTokens(allHarnessTokens(claude, codex)) : "";
    const state = isCyclic ? "invalid" : task.state;
    return {
      ref: task.ref,
      title: isCyclic ? "Depends on itself in a cycle" : task.title,
      icon: state,
      attempts: task.attempts,
      left: crew.length
        ? [...new Set(crew.map(roleOf))].join(", ")
        : task.blockedBy.length
          ? `waits on ${task.blockedBy.length}`
          : spend,
      right: time && !crew.length ? clock(time.ms) : "",
      live: crew.length > 0 && Boolean(time),
      startMs: time?.startMs,
      style: { "--x": `${x}px`, "--y": `${y}px` },
      classes: `-${state}`,
      label: `${task.ref}, ${task.title}, ${store.stateName(state)}`,
    };
  });
  store.tally = STATES.map(([state, label]) => ({
    state,
    label,
    count: tasks.filter((task) => task.state === state).length,
  })).filter((part) => part.count);
  nextTick(() => {
    paintFocus();
    announceLandings(tasks);
  });
}

function paintFocus() {
  const { tasks } = store.tree;
  const selected = store.taskRef;
  const focus = store.focusRef;
  const lit = focus ? lineage(tasks, focus) : null;
  const states = new Map(tasks.map(({ ref, state }) => [ref, state]));
  for (const plate of document.querySelectorAll(".c-task-plate")) {
    const { ref } = plate.dataset;
    const shown = lit
      ? lit.has(ref)
      : !store.onlyState || states.get(ref) === store.onlyState;
    plate.toggleAttribute("data-dim", !shown);
    plate.toggleAttribute("data-selected", ref === selected);
  }
  for (const edge of document.querySelectorAll(".c-map-edges path")) {
    const { from, to } = edge.dataset;
    edge.classList.toggle("-cleared", states.get(from) === "done");
    edge.classList.toggle("-feeding", states.get(to) === "in-progress");
    edge.classList.toggle("-lit", Boolean(lit?.has(from) && lit.has(to)));
    edge.classList.toggle(
      "-dim",
      Boolean(lit && !(lit.has(from) && lit.has(to))),
    );
  }
}

function announceLandings(tasks) {
  const states = new Map(tasks.map(({ ref, state }) => [ref, state]));
  for (const [ref, state] of states) {
    if (state !== "done" || !statesSeen || statesSeen.get(ref) === "done")
      continue;
    const plate = $(`.c-task-plate[data-ref="${CSS.escape(ref)}"]`);
    if (!plate) continue;
    plate.dataset.landed = "";
    setTimeout(() => delete plate.dataset.landed, 1_200);
    const box = plate.getBoundingClientRect();
    sky?.land({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }
  statesSeen = states;
}

const systemDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () =>
  store.theme === "dark" || (store.theme === "auto" && systemDark.matches);

function readScene() {
  const { tasks } = store.tree;
  const done = tasks.filter(({ state }) => state === "done").length;
  const pane = $(".c-task-map")?.getBoundingClientRect();
  return {
    dawn: tasks.length ? (done / tasks.length) ** 1.6 : 0,
    light: isDark() ? 0 : 1,
    beacons: [...document.querySelectorAll(".c-task-plate.-in-progress")]
      .map((plate) => ({
        ref: plate.dataset.ref,
        box: plate.getBoundingClientRect(),
      }))
      .filter(({ box }) => box.bottom > pane.top && box.top < pane.bottom)
      .map(({ ref, box }) => ({
        ref,
        x: box.left + PLATE.width / 2,
        y: box.top + PLATE.height / 2 + 14,
      })),
  };
}

function showSky() {
  document.documentElement.toggleAttribute(
    "data-sky",
    store.sky && Boolean(sky),
  );
  sky?.show(store.sky);
}

let treeTimer;
async function loadTree() {
  clearTimeout(treeTimer);
  if (document.hidden) return;
  try {
    const response = await fetch("/api/tree");
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    const tree = await response.json();
    store.tree = {
      ...tree,
      tasks: tree.tasks.map((task) => ({ ...task, state: shownState(task) })),
    };
    store.title = tree.planTitle || tree.slug;
    store.loadError = "";
    const { done, total } = tree.counts;
    document.title = `${done}/${total} ${store.title}`;
    drawMap();
    derive();
  } catch (error) {
    store.loadError =
      error instanceof Error ? error.message : "The server is not answering";
  } finally {
    store.loading = false;
    treeTimer = setTimeout(loadTree, TREE_POLL_MS);
  }
}

function onKey(event) {
  const typing = event.target.matches("input");
  if (event.key === "Escape") {
    if (typing) {
      store.query = "";
      event.target.blur();
      derive();
    } else back();
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  const actions = {
    "/": () => $(".c-search-box input").focus(),
    f: () => (store.wide = !store.wide),
    j: () => onAgent() && store.agent.next && go("agent", store.agent.next.key),
    k: () =>
      onAgent() &&
      store.agent.previous &&
      go("agent", store.agent.previous.key),
  };
  const action = actions[event.key];
  if (!action) return;
  event.preventDefault();
  action();
}

function start() {
  sky = createSky($(".c-sky-canvas"), readScene);
  store.skyWorks = sky !== null;
  showSky();
  derive();

  systemDark.addEventListener("change", () => sky?.refresh());
  addEventListener("hashchange", followHash);
  addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => {
    loadTree();
    loadTranscript();
  });
  new ResizeObserver(() => store.tree.tasks.length && drawMap()).observe(
    $(".c-task-map"),
  );
  setInterval(() => {
    if (!rows.some(isInFlight)) return;
    store.now = Date.now();
    store.elapsed = clockOfRun();
  }, 1_000);

  connectEvents({
    onFleet(payload) {
      rememberRationales(payload);
      rows = payload.rows;
      store.now = Date.now();
      store.usage = payload.usage;
      store.spend = formatTokens(
        allHarnessTokens(payload.usage.totals, payload.usage.codexTotals),
      );
      store.logPresent = payload.logPresent;
      const waiting =
        store.page.kind === "agent" && transcriptFor !== store.page.id;
      derive();
      if (store.tree.tasks.length) drawPlates();
      if (waiting) loadTranscript();
    },
    onState(connection) {
      store.connection = connection;
    },
  });
  loadTree().then(revealPlate);
}

createApp(store).mount(".c-flight-deck");
