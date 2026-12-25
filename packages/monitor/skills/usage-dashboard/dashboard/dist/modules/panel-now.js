import { windowView } from "./derive-pulse.js";
import { composition, hitRate, savings, sumUsage } from "./derive-cache.js";
import { budgetView } from "./derive-spend.js";
import { niceTicks } from "./chart-axis.js";
import { PART_SLOTS } from "./panel-cache.js";
import {
  clampPercent,
  formatAgo,
  formatDate,
  formatDuration,
  formatTokens,
  formatUSD,
  modelLabel,
  providerLabel,
} from "./format.js";

const HOUR = 3600000,
  DAY = 24 * HOUR;
const TOP_MODELS = 6;
const pad = (n) => String(n).padStart(2, "0");
const clockOf = (ms) => new Date(ms).toTimeString().slice(0, 5);
const weekday = (ms, style = "long") =>
  new Date(ms).toLocaleDateString("en", { weekday: style });
const tokenFields = [
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheCreationTokens",
  "reasoningTokens",
];
const tokensOf = (u) =>
  tokenFields.reduce((sum, key) => sum + (u[key] ?? 0), 0);

const METRICS = {
  cost: { label: "Spend", of: (u) => u.costUSD ?? 0, format: formatUSD },
  tokens: { label: "Tokens", of: tokensOf, format: formatTokens },
  rate: { label: "Cache hit", format: (n) => n.toFixed(1) + "%" },
  saved: {
    label: "Saved by cache",
    of: (u) => u.cacheSavingsUSD ?? 0,
    format: formatUSD,
  },
};

function countdown(ms) {
  if (!(ms > 0)) return "";
  const s = Math.floor(ms / 1000),
    d = Math.floor(s / 86400),
    h = Math.floor(s / 3600) % 24;
  return (
    (d ? d + "d " : "") +
    pad(h) +
    ":" +
    pad(Math.floor(s / 60) % 60) +
    ":" +
    pad(s % 60)
  );
}

function gapLabel(ms) {
  if (ms < HOUR) return Math.max(1, Math.round(ms / 60000)) + " min";
  const hours = Math.round(ms / HOUR);
  if (hours === 1) return "1 hour";
  return ms < 48 * HOUR ? hours + " hours" : (ms / DAY).toFixed(1) + " days";
}

function runs(points) {
  const out = [];
  let open = false;
  for (const p of points) {
    if (p.y === null) {
      open = false;
      continue;
    }
    out.push((open ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1));
    open = true;
  }
  return out.join("");
}

function sumModels(models) {
  return Object.values(models ?? {}).reduce((sum, value) => sum + value, 0);
}

function isBusy(status) {
  return status === "busy" || status === "active-inferred";
}

function weekStart(date) {
  const day = new Date(date + "T00:00:00");
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return formatDate(day);
}

function urgency(view, clock) {
  if (view.full) return 3;
  if (!view.over) return view.projected == null ? 0 : 1;
  return view.crossMs > clock ? 2 : 1;
}

const HOST_NOTES = {
  offline: " is offline.",
  outdated: " needs a monitor update to share live sessions.",
  refused: " refused this machine's token.",
};

function beatKey(session) {
  return (session.host ?? "") + session.id;
}

function placeTag(on, head, right, floor) {
  if (on) return { x: head.x - 14, y: head.y - 14, anchor: "end" };
  const atEdge = head.x > right - 130;
  const drop = atEdge ? 22 : 18;
  return {
    x: head.x + (atEdge ? -12 : 12),
    y: head.y + drop < floor ? head.y + drop : head.y - 12,
    anchor: atEdge ? "end" : "start",
  };
}

function paceLabel(view, drift) {
  if (!view.hasUsage) return "Waiting for a reading";
  if (view.full) return "Nothing left";
  if (!Number.isFinite(view.resetMs)) return "No reset time in the reading";
  if (Math.abs(drift) < 1) return "On even pace";
  const side = drift > 0 ? "over" : "under";
  return Math.abs(drift).toFixed(0) + " points " + side + " even pace";
}

function quotaView(entry, readTick, clock, sessions) {
  const { id, provider, capturedAt, stale } = entry;
  const { usedPercent, resetAt, durationMs: duration } = entry.window;
  const resetMs = Date.parse(resetAt);
  const { state, forecast, curve } = windowView(
    entry,
    resetMs <= clock ? clock : readTick,
  );
  const pacedAt = stale && capturedAt ? Date.parse(capturedAt) : clock;
  const start = resetMs - duration;
  const elapsed = clampPercent(((pacedAt - start) / duration) * 100);
  const hasUsage = Number.isFinite(usedPercent) && state !== "expired";
  const full = hasUsage && usedPercent >= 100;
  const projected = forecast.projectedPercentAtReset;
  const crossMs =
    projected >= 100 ? start + (duration * 100) / projected : null;
  const view = {
    id,
    provider,
    stale,
    curve,
    resetMs,
    start,
    duration,
    elapsed,
    usedPercent,
    hasUsage,
    full,
    projected,
    crossMs,
    label: entry.label.replace("5hr", "5-hour").replace("Weekly", "weekly"),
    tone: provider + "-" + (duration < DAY ? "short" : "weekly"),
    used: hasUsage ? Number(usedPercent.toFixed(1)) + "%" : "–",
    fill: hasUsage ? clampPercent(usedPercent) + "%" : "0%",
    over: crossMs !== null && !full,
    age: capturedAt ? formatAgo(capturedAt, clock) : "at an unknown time",
    left:
      resetMs > clock
        ? "Resets in " + countdown(resetMs - clock)
        : hasUsage
          ? "Reset time unknown"
          : "Window has reset",
    burning:
      sessions.some((s) => s.provider === provider && isBusy(s.status)) ||
      entry.buckets.some((row) => row.tokens > 0 && row.tMs + HOUR > clock),
  };
  view.pace = paceLabel(view, usedPercent - elapsed);
  if (stale && hasUsage) view.pace += ", read " + view.age;
  return view;
}

export function NowPanel(store) {
  const isPicked = ({ host }) =>
    store.hostKey === "all" ||
    !store.hosts?.length ||
    (host ?? store.hosts.find((item) => item.local)?.id) === store.hostKey;
  let read = null;
  return {
    clock: store.nowTick,
    readAt: null,
    picked: null,
    metric: "cost",
    hover: null,
    allModels: false,
    beats: {},
    paceSize: { w: 720, h: 380 },
    usageSize: { w: 800 },

    get views() {
      return store.quotaWindows.map((entry) =>
        quotaView(entry, store.nowTick, this.clock, store.liveSessions),
      );
    },
    worst(views) {
      const rank = (v) => urgency(v, this.clock);
      return (
        [...views].sort(
          (a, b) =>
            rank(b) - rank(a) ||
            (rank(a) === 2
              ? a.crossMs - b.crossMs
              : (b.projected ?? -1) - (a.projected ?? -1)),
        )[0] ?? null
      );
    },
    get focus() {
      const views = this.views;
      return views.find((v) => v.id === this.picked) ?? this.worst(views);
    },
    get state() {
      const view = this.worst(this.views);
      if (!view) return "none";
      return view.full ? "full" : view.over ? "over" : "ok";
    },
    get verdict() {
      const view = this.worst(this.views);
      if (!view)
        return {
          lead: "No quota reading yet.",
          rest: "Run a Claude Code or Codex session to capture one.",
        };
      if (view.full)
        return {
          lead: view.label + " is used up.",
          rest: Number.isFinite(view.resetMs)
            ? "It resets " +
              weekday(view.resetMs) +
              " at " +
              clockOf(view.resetMs) +
              "."
            : "The reading has no reset time.",
        };
      if (view.over && view.crossMs <= this.clock)
        return {
          lead:
            view.label +
            " was due to run out at " +
            clockOf(view.crossMs) +
            ".",
          rest: "The last reading came " + view.age + ".",
        };
      if (view.over) {
        const today =
          new Date(view.crossMs).toDateString() ===
          new Date(this.clock).toDateString();
        return {
          lead:
            view.label +
            " runs out " +
            (today ? "today" : weekday(view.crossMs)) +
            " at " +
            clockOf(view.crossMs) +
            ",",
          rest: gapLabel(view.resetMs - view.crossMs) + " before it resets.",
        };
      }
      if (view.projected == null)
        return {
          lead: "No forecast yet.",
          rest: "The next reading brings one.",
        };
      return {
        lead: this.views.every((v) => v.projected != null)
          ? "Every quota lasts to its reset."
          : "Every quota with a reading lasts to its reset.",
        rest:
          view.label + " gets closest, at " + view.projected.toFixed(0) + "%.",
      };
    },
    get mark() {
      const view = this.worst(this.views);
      if (!view?.hasUsage) return { x: 14, y: 14 };
      return {
        x: 4 + view.elapsed / 5,
        y: 24 - clampPercent(view.usedPercent) / 5,
      };
    },
    get quotaErrors() {
      return [
        ["claude", store.stats?.usageLimits],
        ["codex", store.stats?.codexUsageLimits],
      ]
        .filter(([, limits]) => limits?.error)
        .map(([key, { error }]) => providerLabel(key) + " quota: " + error);
    },
    get runway() {
      const view = this.focus;
      if (!view || !(view.resetMs > this.clock)) return null;
      const total = view.resetMs - this.clock;
      const lasts = view.full
        ? 0
        : view.over
          ? Math.max(0, view.crossMs - this.clock)
          : total;
      const known = view.full || view.projected != null;
      return {
        covered: known ? (lasts / total) * 100 : 0,
        gap: known && lasts < total,
        burning: view.burning,
        tone: view.tone,
        title: !known
          ? "No forecast for " + view.label
          : view.full
            ? "No runway left on " + view.label
            : view.over
              ? view.label +
                " covers " +
                formatDuration(lasts) +
                " of the next " +
                formatDuration(total)
              : view.label +
                " covers all " +
                formatDuration(total) +
                " to reset",
        captured: (view.stale ? "Stale, read " : "Read ") + view.age,
        reset:
          "Resets " +
          weekday(view.resetMs, "short") +
          " " +
          clockOf(view.resetMs),
      };
    },
    pick(id) {
      this.picked = this.picked === id ? null : id;
    },

    get pace() {
      const { w, h } = this.paceSize;
      const l = 44,
        r = w - 14,
        t = 46,
        b = h - 30;
      const y = (percent) => b - (clampPercent(percent) / 100) * (b - t);
      const focus = this.focus;
      const lines = this.views
        .filter((v) => v.curve.length)
        .map((view) => {
          const x = (ms) =>
            l +
            Math.min(1, Math.max(0, (ms - view.start) / view.duration)) *
              (r - l);
          const points = view.curve.map((p) => ({
            x: x(p.tMs),
            y: y(p.percent),
          }));
          const head = points.at(-1);
          const end = view.crossMs
            ? { x: x(view.crossMs), y: y(100) }
            : { x: r, y: y(view.projected) };
          const on = view.id === focus?.id;
          return {
            id: view.id,
            tone: view.tone,
            label: view.label,
            used: view.used,
            on,
            burning: view.burning,
            full: view.full,
            path: runs(points),
            area:
              runs(points) +
              "L" +
              head.x +
              " " +
              b +
              "L" +
              points[0].x +
              " " +
              b +
              "Z",
            ahead: "M" + head.x + " " + head.y + "L" + end.x + " " + end.y,
            head,
            end,
            tag: placeTag(on, head, r, b),
            endLabel:
              view.crossMs || view.projected == null
                ? null
                : view.projected.toFixed(0) + "%",
          };
        })
        .sort((a, b) => a.on - b.on);
      const ticks = [];
      if (focus && Number.isFinite(focus.start)) {
        const daily = focus.duration > 2 * DAY;
        const at = new Date(focus.start);
        if (daily) at.setHours(24, 0, 0, 0);
        else at.setMinutes(60, 0, 0);
        while (+at < focus.resetMs) {
          ticks.push({
            x: l + ((+at - focus.start) / focus.duration) * (r - l),
            label: daily ? weekday(+at, "short") : clockOf(+at),
          });
          if (daily) at.setDate(at.getDate() + 1);
          else at.setHours(at.getHours() + 1);
        }
      }
      const dry = focus?.over
        ? {
            x: l + ((focus.crossMs - focus.start) / focus.duration) * (r - l),
            text: gapLabel(focus.resetMs - focus.crossMs) + " without quota",
          }
        : null;
      return {
        w,
        h,
        l,
        r,
        t,
        b,
        lines,
        ticks,
        dry,
        angle: (-Math.atan2(b - t, r - l) * 180) / Math.PI,
        levels: [0, 25, 50, 75, 100].map((p) => ({ y: y(p), label: p + "%" })),
        note: { x: l + (r - l) * 0.84, y: b - (b - t) * 0.84 + 18 },
        caption: focus
          ? focus.label + ": " + focus.used + " used, " + focus.pace
          : "No quota reading",
      };
    },

    get buckets() {
      const hourly = store.window.isHourly;
      const rows = hourly ? store.hourly : store.daily;
      if (hourly)
        return rows.map((row) => ({
          rows: [row],
          short: clockOf(row.timestampMs),
          label:
            weekday(row.timestampMs, "short") + " " + clockOf(row.timestampMs),
          isCurrent: row.timestampMs + HOUR > this.clock,
        }));
      const today = formatDate(new Date(this.clock));
      if (rows.length <= 120)
        return rows.map((row) => ({
          rows: [row],
          short: row.date.slice(5),
          label: row.date,
          isCurrent: row.date === today,
        }));
      const weeks = new Map();
      for (const row of rows) {
        const start = weekStart(row.date);
        weeks.set(start, [...(weeks.get(start) ?? []), row]);
      }
      return [...weeks].map(([start, days]) => ({
        rows: days,
        short: start.slice(0, 7),
        label: "Week of " + start,
        isCurrent: start === weekStart(today),
      }));
    },
    models(rows) {
      const map = new Map();
      for (const row of rows)
        for (const [model, usage] of Object.entries(row.usageByModel ?? {}))
          map.set(
            model,
            (map.get(model) ?? 0) + METRICS[this.metric].of(usage),
          );
      return map;
    },
    rateOf(rows) {
      const u = sumUsage(rows);
      return u.inputTokens + u.cacheReadTokens ? hitRate(u) * 100 : null;
    },
    get metrics() {
      const hourly = store.window.isHourly;
      const sum = (s) => ({
        cost: s.summary.cost,
        tokens: s.summary.tokens,
        rate: this.rateOf(hourly ? s.hourly : s.daily),
        saved: savings(s.byModel).totalUSD,
      });
      const cur = sum(store);
      const old = store.previous && sum(store.previous);
      return Object.entries(METRICS).map(([key, { label, format }]) => {
        let diff = null;
        if (old && old[key] != null && cur[key] != null) {
          if (key === "rate") diff = cur[key] - old[key];
          else if (old[key]) diff = ((cur[key] - old[key]) / old[key]) * 100;
        }
        return {
          key,
          label,
          value: cur[key] == null ? "–" : format(cur[key]),
          change:
            diff == null
              ? old
                ? "No baseline"
                : "No earlier period"
              : (diff > 0 ? "+" : diff < 0 ? "−" : "") +
                Math.abs(diff).toFixed(1) +
                (key === "rate" ? " points" : "%") +
                " vs previous",
        };
      });
    },
    get usage() {
      const w = this.usageSize.w,
        h = 290,
        l = 52,
        r = w - 4,
        t = 14,
        b = h - 28;
      const { format } = METRICS[this.metric];
      const isRate = this.metric === "rate";
      const buckets = this.buckets;
      const step = (r - l) / Math.max(1, buckets.length);
      const width = Math.min(46, Math.max(1, step - Math.min(5, step * 0.22)));
      const order = store.byModel.map((row) => row.model);
      const prior = store.previous;
      const before = (
        (store.window.isHourly ? prior?.hourly : prior?.daily) ?? []
      ).slice(0, buckets.length);
      const total = (map) => [...map.values()].reduce((a, n) => a + n, 0);
      const cols = buckets.map((bucket, i) => {
        const models = isRate ? new Map() : this.models(bucket.rows);
        return {
          i,
          label: bucket.label,
          short: bucket.short,
          x: l + (i + 0.5) * step,
          value: isRate ? this.rateOf(bucket.rows) : total(models),
          parts: [...models].filter(([, v]) => v > 0),
        };
      });
      const old = before.map((row) =>
        isRate ? this.rateOf([row]) : total(this.models([row])),
      );
      const values = [...cols.map((c) => c.value), ...old].filter(
        (v) => v != null,
      );
      const low = isRate
        ? Math.max(0, Math.floor(Math.min(98, ...values) / 2) * 2)
        : 0;
      const high = isRate ? 100 : Math.max(...values, 0.01);
      const y = (v) =>
        v == null ? null : b - ((v - low) / (high - low)) * (b - t);
      const bars = [];
      for (const col of cols) {
        let base = 0;
        for (const [model, value] of [...col.parts].sort(
          (a, c) => order.indexOf(a[0]) - order.indexOf(c[0]),
        )) {
          const top = y(base + value),
            size = y(base) - top;
          bars.push({
            key: col.i + model,
            i: col.i,
            x: col.x - width / 2,
            y: top,
            width,
            height: Math.max(0.5, size - (base && size > 3 ? 1.5 : 0)),
            color: store.modelColor(model),
          });
          base += value;
        }
      }
      const stride = Math.ceil(
        cols.length / Math.max(3, Math.floor((r - l) / 84)),
      );
      const last = buckets.at(-1)?.isCurrent ? cols.at(-1) : null;
      return {
        w,
        h,
        l,
        r,
        t,
        b,
        step,
        width,
        cols,
        bars,
        isRate,
        ticks: (isRate
          ? [low, (low + high) / 2, 100]
          : niceTicks(0, high, 4)
        ).map((v) => ({
          y: y(v),
          label: isRate ? Number(v.toFixed(1)) + "%" : format(v),
        })),
        labels: cols.filter(
          (c) =>
            c.i % stride === 0 &&
            (!last || cols.length - 1 - c.i >= stride * 0.6),
        ),
        line: isRate ? runs(cols.map((c) => ({ x: c.x, y: y(c.value) }))) : "",
        dots: isRate
          ? cols
              .filter((c) => c.value != null)
              .map((c) => ({ i: c.i, x: c.x, y: y(c.value) }))
          : [],
        prior: runs(old.map((v, i) => ({ x: l + (i + 0.5) * step, y: y(v) }))),
        live: last ? { x: last.x, y: y(last.value) ?? b } : null,
        hasData: buckets.some(({ rows }) =>
          rows.some((row) => row.tokens > 0 || row.costUSD > 0),
        ),
      };
    },
    inspect(plot, event) {
      const box = event.currentTarget.getBoundingClientRect();
      this.hover = Math.max(
        0,
        Math.min(
          plot.cols.length - 1,
          Math.floor((event.clientX - box.left - plot.l) / plot.step),
        ),
      );
    },
    key(plot, event) {
      const last = plot.cols.length - 1,
        at = this.hover ?? last + 1;
      const next = {
        ArrowLeft: at - 1,
        ArrowRight: at + 1,
        Home: 0,
        End: last,
      }[event.key];
      if (event.key === "Escape") this.hover = null;
      if (next === undefined) return;
      event.preventDefault();
      this.hover = Math.max(0, Math.min(last, next));
    },
    reading(plot) {
      const col = this.hover === null ? null : plot.cols[this.hover];
      if (!col) return null;
      const { format } = METRICS[this.metric];
      const right = col.x > plot.w * 0.62;
      return {
        x: right ? col.x - plot.step / 2 - 12 : col.x + plot.step / 2 + 12,
        right,
        mark: col.x,
        label: col.label,
        value: col.value == null ? "No input" : format(col.value),
        parts: [...col.parts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([model, v]) => ({
            model,
            name: modelLabel(model),
            value: format(v),
            color: store.modelColor(model),
          })),
      };
    },
    hoverText(plot) {
      const read = this.reading(plot);
      return read
        ? read.label + " · " + read.value
        : "All of " + store.window.label;
    },

    get live() {
      return store.liveSessions.filter(isPicked).map((session) => {
        const seen = Date.parse(session.updatedAt);
        return {
          id: session.provider + beatKey(session),
          session,
          opens: store.cockpitUp && !session.host,
          title: session.host
            ? "Running on " + session.hostName
            : store.cockpitUp
              ? "Open in cockpit"
              : "Cockpit is offline",
          project: session.projectName || session.cwd,
          provider:
            providerLabel(session.provider) +
            (session.host ? " on " + session.hostName : ""),
          status: session.status,
          since: this.sinceLabel(session, seen),
          spans: this.spans(beatKey(session)),
        };
      });
    },
    get hostNotes() {
      return (store.liveHosts ?? [])
        .filter(({ status }) => HOST_NOTES[status])
        .map(({ name, status }) => name + HOST_NOTES[status]);
    },
    sinceLabel(session, seen) {
      const span = this.clock - seen;
      if (session.provider !== "claude")
        return span < 60000
          ? "Active just now"
          : "Active " + formatDuration(span) + " ago";
      const status = session.status[0].toUpperCase() + session.status.slice(1);
      return (
        status +
        " for " +
        (span < 60000
          ? Math.max(0, Math.floor(span / 1000)) + "s"
          : formatDuration(span))
      );
    },
    spans(id) {
      const x = (t) => Math.max(0, 300 - (this.clock - t) / 1000);
      const list = this.beats[id] ?? [];
      return list
        .map((beat, i) => {
          const from = x(beat.from),
            to = i < list.length - 1 ? x(list[i + 1].from) : 300;
          return {
            from: beat.from,
            status: beat.status,
            busy: isBusy(beat.status),
            x: from,
            width: Math.max(0, to - from),
          };
        })
        .filter((span) => span.width > 0);
    },
    tick(at) {
      this.clock = at;
      if (store.stats && store.stats !== read) {
        read = store.stats;
        this.readAt = at;
      }
      for (const session of store.liveSessions) {
        const { status, updatedAt } = session;
        const id = beatKey(session);
        const list = this.beats[id] ?? [];
        if (list.at(-1)?.status === status) continue;
        const from = Math.min(
          this.clock,
          Math.max(Date.parse(updatedAt), list.at(-1)?.from ?? 0),
        );
        this.beats[id] = [...list, { from, status }].slice(-60);
      }
    },

    get modelRows() {
      const total = store.byModel.reduce(
        (sum, row) => sum + (row.costUSD ?? 0),
        0,
      );
      return store.byModel
        .slice(0, this.allModels ? undefined : TOP_MODELS)
        .map((row) => {
          const rate = this.rateOf([row]);
          return {
            model: row.model,
            label: modelLabel(row.model),
            color: store.modelColor(row.model),
            cost: formatUSD(row.costUSD),
            tokens: formatTokens(tokensOf(row)),
            rate: rate == null ? "–" : rate.toFixed(1) + "%",
            share: total ? (row.costUSD / total) * 100 : 0,
          };
        });
    },
    get hiddenModels() {
      return Math.max(0, store.byModel.length - TOP_MODELS);
    },
    get mix() {
      const rows = store.window.isHourly ? store.hourly : store.daily;
      return composition(sumUsage(rows)).map((part, i) => ({
        ...part,
        color: store.seriesColor(PART_SLOTS[i]),
        amount: formatTokens(part.tokens),
        percent: (part.share * 100).toFixed(1) + "%",
      }));
    },
    get month() {
      const {
        monthToDateUSD,
        projectedUSD,
        configured,
        monthlyBudgetUSD,
        error,
        state,
      } = budgetView(
        store.stats?.budget ?? null,
        store.monthDaily,
        store.nowTick,
      );
      return {
        spent: formatUSD(monthToDateUSD),
        projected: formatUSD(projectedUSD),
        budget: error
          ? "Unavailable"
          : configured
            ? formatUSD(monthlyBudgetUSD)
            : "Not set",
        isOver: configured && state === "over",
      };
    },
    get readAgo() {
      return this.readAt
        ? Math.max(0, Math.round((this.clock - this.readAt) / 1000))
        : null;
    },
    get today() {
      const { costUSD, tokens, sessions } = store.todayUsage;
      return {
        cost: formatUSD(costUSD),
        tokens: formatTokens(tokens),
        sessions,
      };
    },
    get todayHosts() {
      if (store.hostKey !== "all") return [];
      const today = formatDate(new Date(store.nowTick));
      const costs = store.stats?.dailyByHost?.[today] ?? {};
      const tokens = store.stats?.dailyTokensByHost?.[today] ?? {};
      return store.hostOptions
        .slice(1)
        .map(({ id, name }) => ({ id, name, cost: sumModels(costs[id]) }))
        .filter((host) => host.cost > 0 || sumModels(tokens[host.id]) > 0)
        .map((host) => ({ ...host, cost: formatUSD(host.cost) }));
    },
  };
}
