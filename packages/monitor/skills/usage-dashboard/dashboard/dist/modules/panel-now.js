import { burnRate, windowView } from "./derive-pulse.js";
import { budgetView } from "./derive-spend.js";
import { todayPace } from "./derive-today.js";
import { area, line } from "./chart-path.js";
import { heightAt } from "./stage.js";
import {
  clampPercent,
  formatAgo,
  formatDate,
  formatDuration,
  formatTokens,
  formatUSD,
  providerLabel,
} from "./format.js";

const HOUR = 3600000,
  DAY = 24 * HOUR;
const pad = (n) => String(n).padStart(2, "0");
const clockOf = (ms) => new Date(ms).toTimeString().slice(0, 5);
const weekday = (ms, style = "long") =>
  new Date(ms).toLocaleDateString("en", { weekday: style });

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

function sumModels(models) {
  return Object.values(models ?? {}).reduce((sum, value) => sum + value, 0);
}

function isBusy(status) {
  return status === "busy" || status === "active-inferred";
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

function paceLabel(view, drift) {
  if (!view.hasUsage) return "Waiting for a reading";
  if (view.full) return "Nothing left";
  if (!Number.isFinite(view.resetMs)) return "No reset time in the reading";
  if (Math.abs(drift) < 1) return "On even pace";
  const side = drift > 0 ? "over" : "under";
  return Math.abs(drift).toFixed(0) + " points " + side + " even pace";
}

function outcome(view, clock) {
  if (!view.hasUsage) return { tone: "none", title: "No reading", note: "" };
  if (view.full)
    return {
      tone: "full",
      title: "Used up",
      note:
        view.resetMs > clock
          ? "Back in " + gapLabel(view.resetMs - clock)
          : "Reset time unknown",
    };
  if (view.projected == null)
    return { tone: "none", title: "No forecast", note: view.pace };
  if (!view.over)
    return {
      tone: "ok",
      title: "Lasts",
      note: Math.round(100 - view.projected) + "% spare at reset",
    };
  if (view.crossMs <= clock)
    return {
      tone: "over",
      title: "Due out " + clockOf(view.crossMs),
      note: "Last read " + view.age,
    };
  return {
    tone: "over",
    title:
      "Out " + weekday(view.crossMs, "short") + " " + clockOf(view.crossMs),
    note: gapLabel(view.resetMs - view.crossMs) + " before reset",
  };
}

function placeTag(name, on, points, r) {
  const head = points.at(-1);
  const width = name.length * (on ? 10 : 7);
  if (head.x + 14 + width < r)
    return { x: head.x + 14, y: head.y - 12, anchor: "start" };
  return { x: r, y: heightAt(points, r - width) - 16, anchor: "end" };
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
    over: crossMs !== null && !full,
    age: capturedAt ? formatAgo(capturedAt, clock) : "at an unknown time",
    countdown:
      resetMs > clock
        ? "Resets in " + countdown(resetMs - clock)
        : hasUsage
          ? "Reset time unknown"
          : "Window has reset",
    burning: sessions.some((s) => s.provider === provider && isBusy(s.status)),
  };
  view.left = hasUsage ? 100 - clampPercent(usedPercent) : 0;
  view.timeLeft = resetMs > clock ? 100 - elapsed : 0;
  view.remaining = hasUsage ? Number(view.left.toFixed(1)) + "%" : "–";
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
  let rates = {};
  return {
    clock: store.nowTick,
    readAt: null,
    picked: null,
    hoverX: null,
    beats: {},
    graphSize: { w: 760, h: 520 },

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
          view.label +
          " gets closest, with " +
          (100 - view.projected).toFixed(0) +
          "% left.",
      };
    },
    get mark() {
      const view = this.worst(this.views);
      if (!view?.hasUsage) return { left: 100, time: 100 };
      const longest = Math.max(view.left, view.timeLeft) || 1;
      return {
        left: (view.left / longest) * 100,
        time: (view.timeLeft / longest) * 100,
      };
    },
    rate(provider) {
      const hourly = store.stats?.hourlyUsage;
      if (!hourly) return { tokensPerHour: 0, level: 0 };
      const minute = Math.floor(this.clock / 60000);
      if (rates.hourly !== hourly || rates.minute !== minute)
        rates = { hourly, minute };
      return (rates[provider] ??= burnRate(hourly, provider, this.clock));
    },
    get slabs() {
      return this.views.map((view) => {
        const { tokensPerHour, level } = this.rate(view.provider);
        return {
          ...view,
          level,
          outcome: outcome(view, this.clock),
          rate: tokensPerHour
            ? formatTokens(Math.round(tokensPerHour)) +
              " tokens in the last hour"
            : "Idle for the last hour",
        };
      });
    },
    get quotaErrors() {
      return [
        ["claude", store.stats?.usageLimits],
        ["codex", store.stats?.codexUsageLimits],
      ]
        .filter(([, limits]) => limits?.error)
        .map(([key, { error }]) => providerLabel(key) + " quota: " + error);
    },
    pick(id) {
      this.picked = this.picked === id ? null : id;
    },

    get graph() {
      const focus = this.focus;
      if (!focus?.curve.length) return null;
      const { w, h } = this.graphSize;
      const l = 48,
        r = w - 14,
        t = 28,
        b = h - 30;
      const y = (left) => b - (clampPercent(left) / 100) * (b - t);
      const placeIn = (view) => (ms) =>
        l +
        Math.min(1, Math.max(0, (ms - view.start) / view.duration)) * (r - l);
      const x = placeIn(focus);
      const lines = this.slabs
        .filter((view) => view.curve.length)
        .map((view) => {
          const at = placeIn(view);
          const points = view.curve.map((p) => ({
            x: at(p.tMs),
            y: y(100 - p.percent),
          }));
          const head = points.at(-1);
          const end = view.crossMs
            ? { x: at(view.crossMs), y: b }
            : { x: r, y: y(100 - view.projected) };
          const on = view.id === focus.id;
          const name = on ? view.label + " " + view.remaining : view.label;
          return {
            id: view.id,
            tone: view.tone,
            on,
            level: view.level,
            burning: view.burning,
            points,
            head,
            end,
            fill: area(points, b),
            edge: line(points),
            ahead: view.full ? "" : line([head, end]),
            name,
            tag: placeTag(name, on, points, r),
          };
        })
        .sort((a, c) => a.on - c.on);
      const ticks = [];
      const daily = focus.duration > 2 * DAY;
      const at = new Date(focus.start);
      if (daily) at.setHours(24, 0, 0, 0);
      else at.setMinutes(60, 0, 0);
      while (+at < focus.resetMs) {
        if (x(+at) < r - 24)
          ticks.push({
            x: x(+at),
            label: daily ? weekday(+at, "short") : clockOf(+at),
          });
        if (daily) at.setDate(at.getDate() + 1);
        else at.setHours(at.getHours() + 1);
      }
      return {
        w,
        h,
        l,
        r,
        t,
        b,
        lines,
        ticks,
        isOver: focus.over,
        dry: focus.over
          ? {
              x: x(focus.crossMs),
              text: gapLabel(focus.resetMs - focus.crossMs) + " without quota",
            }
          : null,
        even: {
          x: l + (r - l) * 0.62,
          y: t + (b - t) * 0.62 - 9,
          angle: (Math.atan2(b - t, r - l) * 180) / Math.PI,
        },
        levels: [0, 25, 50, 75, 100].map((p) => ({ y: y(p), label: p + "%" })),
        reading: this.readGraph(focus, { l, r, x, y }),
        caption: focus.label + ": " + focus.remaining + " left, " + focus.pace,
      };
    },
    readGraph(view, { l, r, x, y }) {
      if (this.hoverX === null) return null;
      const share = Math.min(1, Math.max(0, (this.hoverX - l) / (r - l)));
      const ms = view.start + share * view.duration;
      const last = view.curve.at(-1);
      const next = view.curve.findIndex((p) => p.tMs >= ms);
      let used = Math.min(100, view.projected * share);
      if (ms <= last.tMs && next > 0) {
        const a = view.curve[next - 1],
          c = view.curve[next];
        used =
          a.percent +
          ((ms - a.tMs) / (c.tMs - a.tMs)) * (c.percent - a.percent);
      } else if (ms <= last.tMs) used = 0;
      return {
        x: x(ms),
        y: y(100 - used),
        isRight: share > 0.7,
        time: weekday(ms, "short") + " " + clockOf(ms),
        left:
          (100 - used).toFixed(0) +
          "% left" +
          (ms > last.tMs ? ", forecast" : ""),
      };
    },
    inspectGraph(event) {
      this.hoverX =
        event.clientX - event.currentTarget.getBoundingClientRect().left;
    },
    stepGraph(event) {
      if (event.key === "Escape") this.hoverX = null;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const graph = this.graph;
      if (!step || !graph) return;
      event.preventDefault();
      const from = this.hoverX ?? graph.lines.at(-1).head.x;
      this.hoverX = Math.min(
        graph.r,
        Math.max(graph.l, from + (step * (graph.r - graph.l)) / 48),
      );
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
      const pace = todayPace(store.stats?.hourlyUsage ?? [], this.clock);
      const gap = costUSD - (pace.usualByNow ?? 0);
      const at = clockOf(this.clock);
      const height = (value) =>
        pace.max ? (value / pace.max) * 100 + "%" : "0%";
      return {
        cost: formatUSD(costUSD),
        tokens: formatTokens(tokens),
        sessions,
        usual:
          pace.usualByNow == null
            ? "No earlier days to compare with."
            : Math.abs(gap) < 0.5
              ? "The same as usual by " + at + "."
              : formatUSD(Math.abs(gap)) +
                (gap > 0 ? " more" : " less") +
                " than usual by " +
                at +
                ".",
        usualDay:
          pace.usualDay == null
            ? ""
            : "A usual day ends at " + formatUSD(pace.usualDay) + ".",
        hours: pace.hours.map((item) => ({
          ...item,
          solid: height(item.cost),
          shade: height(item.usual),
          tip:
            pad(item.hour) +
            ":00\n" +
            (item.isAhead ? "" : formatUSD(item.cost) + " today\n") +
            formatUSD(item.usual) +
            " usually",
        })),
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
