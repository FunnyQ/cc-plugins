import { waitingOn } from "./map.js";

const rationales = new Map();

function rationaleKey(score) {
  return `${score.task}|${score.attempt}|${score.ts}`;
}

export function rememberRationales(payload) {
  for (const [key, text] of Object.entries(payload?.rationales ?? {})) {
    rationales.set(key, text);
  }
  for (const row of Array.isArray(payload?.rows) ? payload.rows : []) {
    if (!row.score) continue;
    const text = rationales.get(rationaleKey(row.score));
    if (text !== undefined) row.score.rationale = text;
  }
}

export function connectEvents({ onFleet, onState }) {
  const source = new EventSource("/api/events");
  source.addEventListener("open", () => onState?.("connected"));
  source.addEventListener("error", () => onState?.("reconnecting"));
  source.addEventListener("fleet", (event) => {
    try {
      onFleet?.(JSON.parse(event.data));
    } catch {
      onState?.("reconnecting");
    }
  });

  return () => {
    source.close();
    onState?.("closed");
  };
}

export function isInFlight(row) {
  return row.status === "in-flight";
}

export function runElapsed(rows, nowMs = Date.now()) {
  const started = (Array.isArray(rows) ? rows : []).filter(
    (row) => row.startedAt,
  );
  if (!started.length) return null;

  const startMs = Math.min(...started.map((row) => Date.parse(row.startedAt)));
  const live = started.some((row) => isInFlight(row));
  if (live) return { ms: nowMs - startMs, live: true };

  const endMs = Math.max(
    ...started.map(
      (row) => Date.parse(row.startedAt) + (Number(row.elapsedMs) || 0),
    ),
  );
  return { ms: endMs - startMs, live: false };
}

export function elapsedByTask(rows, nowMs = Date.now()) {
  const byRef = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row.ref || !row.startedAt) continue;
    const forRef = byRef.get(row.ref);
    if (forRef) forRef.push(row);
    else byRef.set(row.ref, [row]);
  }

  const elapsed = {};
  for (const [ref, rowsForRef] of byRef) {
    const total = runElapsed(rowsForRef, nowMs);
    if (!total) continue;
    elapsed[ref] = { ...total, startMs: nowMs - total.ms };
  }
  return elapsed;
}

export function roleOf(row) {
  return row.role === "unknown" ? (row.identity.split("|")[1] ?? "") : row.role;
}

export function outcomeOf(row) {
  if (isInFlight(row)) return "flying";
  if (row.status === "abandoned") return "lost";
  if (row.role === "judge" && row.score?.hardFailed) return "failed";
  return row.outcome ?? "finished";
}

export function shownState({ state, invalidRule }) {
  return state === "invalid" && invalidRule === "failed" ? "failed" : state;
}

export function failedRowKeys(tasks, rows) {
  const latest = new Map(
    tasks.filter(({ state }) => state === "failed").map(({ ref }) => [ref]),
  );
  for (const row of rows) {
    if (!latest.has(row.ref) || !row.startedAt || isInFlight(row)) continue;
    if (row.startedAt > (latest.get(row.ref)?.startedAt ?? ""))
      latest.set(row.ref, row);
  }
  return new Set([...latest.values()].filter(Boolean).map((row) => row.key));
}

const VERDICT_PREFIX = /^(PASS|FAIL|SKIP|BLOCKED|CLEAN)\b\s*(?:[—–:-]\s*)?/;

export function splitMessage(message) {
  const text = String(message ?? "").trim();
  const verdict = VERDICT_PREFIX.exec(text);
  return {
    verdict: verdict?.[1] ?? "",
    body: verdict ? text.slice(verdict[0].length) : text,
  };
}

export function foldLog(rows) {
  const groups = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && !row.startedAt && last.row.identity === row.identity)
      last.more.push(row);
    else groups.push({ key: row.key, row, more: [] });
  }
  return groups;
}

export function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1_000));
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `${seconds}s`;
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function headline(tasks, elapsed) {
  if (!tasks.length) return { text: "No tasks in this plan yet." };
  const count = (state) => tasks.filter((task) => task.state === state).length;
  const flying = count("in-progress");
  if (count("done") === tasks.length)
    return {
      text: `All ${plural(tasks.length, "task")} landed${elapsed ? ` in ${elapsed}` : ""}.`,
    };

  const text = flying
    ? `${plural(flying, "task")} in flight.`
    : `Nothing in flight, ${count("ready")} ready to start.`;
  const [hold] = tasks
    .filter(({ state }) => state === "in-progress" || state === "ready")
    .map(({ ref }) => ({ ref, count: waitingOn(tasks, ref).length }))
    .filter((held) => held.count > 0)
    .sort((a, b) => b.count - a.count);
  return hold
    ? {
        text,
        hold: hold.ref,
        waiting: `holds up ${plural(hold.count, "task")}.`,
      }
    : { text };
}
