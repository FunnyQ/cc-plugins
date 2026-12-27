import {
  anomalies,
  budgetView,
  delta,
  headline,
  hostSeries,
  periodBuckets,
  summarize,
  trendSeries,
} from "./derive-spend.js";
import { composition, hitRate, savings, sumUsage } from "./derive-cache.js";
import { niceTicks } from "./chart-axis.js";
import { line } from "./chart-path.js";
import {
  clampPercent,
  formatDate,
  formatPercent,
  formatTokens,
  formatUSD,
  modelLabel,
  tokenTotal,
} from "./format.js";

const METRICS = {
  cost: { label: "Spend", format: formatUSD },
  tokens: { label: "Tokens", format: formatTokens },
  rate: { label: "Cache hit", format: (n) => n.toFixed(1) + "%" },
  saved: { label: "Saved by cache", format: formatUSD },
};
const TOP_PARTS = 7;
const TOP_MODELS = 8;
const LEFT = 56;

const hourLabel = (ms) =>
  formatDate(ms).slice(5) +
  " " +
  String(new Date(ms).getHours()).padStart(2, "0") +
  ":00";

function rateOf(rows) {
  const usage = sumUsage(rows);
  return usage.inputTokens + usage.cacheReadTokens
    ? hitRate(usage) * 100
    : null;
}

function segments(points) {
  const out = [[]];
  for (const point of points)
    if (point.y === null) out.push([]);
    else out.at(-1).push(point);
  return out
    .filter((part) => part.length)
    .map(line)
    .join("");
}

export function SpendPanel(store, trace) {
  return {
    metric: "cost",
    split: "model",
    width: 900,
    hover: null,
    pinned: null,
    spotlight: null,
    fullScale: false,
    sortKey: "cost",
    allModels: false,

    get rows() {
      return store.window.isHourly ? store.hourly : store.daily;
    },
    get summary() {
      return summarize(this.rows);
    },
    get caption() {
      const { cost } = this.change;
      return headline(this.summary, cost, store.periodPhrase);
    },
    get change() {
      const previous = store.previous?.summary;
      const { costUSD, tokens } = this.summary;
      return {
        cost: delta(costUSD, previous?.cost),
        tokens: delta(tokens, previous?.tokens),
        sessions: delta(store.summary.sessions, previous?.sessions),
      };
    },
    get sessionsNote() {
      const { sessions } = store.summary;
      const change = this.change.sessions;
      const count =
        sessions.toLocaleString() + (sessions === 1 ? " session" : " sessions");
      if (!change || change.sign === "flat") return count + " in this period.";
      return count + ", " + change.sign + " " + formatPercent(change.pct) + ".";
    },
    get metrics() {
      const sum = (source) => ({
        cost: source.summary.cost,
        tokens: source.summary.tokens,
        rate: rateOf(store.window.isHourly ? source.hourly : source.daily),
        saved: savings(source.byModel).totalUSD,
      });
      const current = sum(store);
      const before = store.previous && sum(store.previous);
      return Object.entries(METRICS).map(([key, { label, format }]) => {
        const isRate = key === "rate";
        let change = before ? "No baseline" : "No earlier period";
        if (before?.[key] != null && current[key] != null) {
          const gap = current[key] - before[key];
          const moved = isRate
            ? gap
            : before[key]
              ? (gap / before[key]) * 100
              : null;
          if (moved !== null)
            change =
              (moved > 0 ? "+" : moved < 0 ? "−" : "") +
              Math.abs(moved).toFixed(1) +
              (isRate ? " points" : "%") +
              " vs previous";
        }
        return {
          key,
          label,
          value: current[key] == null ? "–" : format(current[key]),
          change,
        };
      });
    },
    setMetric(key) {
      this.metric = key;
      this.spotlight = null;
    },

    get buckets() {
      return periodBuckets(this.rows, store.window.isHourly, store.nowTick);
    },
    get hostPeriods() {
      const field = { cost: "ByHost", tokens: "TokensByHost" }[this.metric];
      return (
        field &&
        store.stats?.[(store.window.isHourly ? "hourly" : "daily") + field]
      );
    },
    get canSplit() {
      return (
        store.hostKey === "all" &&
        store.providerKey === "all" &&
        !!store.stats?.hosts?.length &&
        !!this.hostPeriods
      );
    },
    get byHost() {
      return this.split === "host" && this.canSplit;
    },
    get plot() {
      const buckets = this.buckets;
      const rows = buckets.map((bucket) => bucket.row);
      const isRate = this.metric === "rate";
      const { format } = METRICS[this.metric];
      const series = this.byHost
        ? hostSeries(this.hostPeriods, store.hostOptions.slice(1), rows)
        : trendSeries(rows, this.metric);
      const before = this.byHost ? [] : this.previousValues(buckets.length);
      const values = isRate ? rows.map((row) => rateOf([row])) : [];
      const lanes = this.byHost
        ? series.hosts.map((host, slot) => ({
            key: host.id,
            name: host.name,
            columns: series.columns.map((column) => column.groups[slot]),
          }))
        : [{ key: "all", name: "", columns: series.columns }];
      const seen = [...values, ...before].filter((value) => value !== null);
      const top = isRate
        ? 100
        : Math.max(
            0.01,
            ...before,
            ...lanes.flatMap(({ columns }) =>
              columns.map(({ total }) => total),
            ),
          );
      const low =
        isRate && !this.fullScale
          ? Math.max(0, Math.floor(Math.min(98, ...seen) / 2) * 2)
          : 0;
      const right = this.width - 6;
      const step = (right - LEFT) / Math.max(1, buckets.length);
      const bar = Math.max(1, Math.min(44, step * 0.64));
      const height = this.byHost ? 104 : 300;
      const gap = this.byHost ? 34 : 0;
      const start = this.byHost ? 26 : 14;
      const x = (i) => LEFT + (i + 0.5) * step;
      const drawn = lanes.map((lane, slot) => {
        const base = start + slot * (height + gap) + height;
        const y = (value) =>
          value === null ? null : base - ((value - low) / (top - low)) * height;
        const bars = [];
        if (!isRate)
          lane.columns.forEach((column, i) => {
            let sum = 0;
            column.parts.forEach(({ key, value }) => {
              if (!value) return;
              const from = y(sum);
              sum += value;
              const size = from - y(sum);
              bars.push({
                key: i + key,
                i,
                model: key,
                x: x(i) - bar / 2,
                y: y(sum),
                width: bar,
                height: Math.max(0.5, size - (size > 4 ? 1.5 : 0)),
                color: store.modelColor(key),
              });
            });
          });
        const reach = Math.max(2, bar * 0.3);
        return {
          key: lane.key,
          name: lane.name,
          total: format(
            lane.columns.reduce((sum, { total }) => sum + total, 0),
          ),
          base,
          nameY: base - height - 10,
          ticks: (isRate
            ? [low, (low + top) / 2, 100]
            : niceTicks(0, top, this.byHost ? 2 : 4)
          ).map((value) => ({
            y: y(value),
            label: isRate ? Number(value.toFixed(1)) + "%" : format(value),
          })),
          bars,
          shades: isRate
            ? []
            : before.map((value, i) => ({
                i,
                x: x(i) - bar / 2 + reach,
                y: y(value),
                width: bar,
                height: base - y(value),
              })),
          rate: isRate
            ? segments(values.map((value, i) => ({ x: x(i), y: y(value) })))
            : "",
          before: isRate
            ? segments(before.map((value, i) => ({ x: x(i), y: y(value) })))
            : "",
          dots: values.flatMap((value, i) =>
            value === null ? [] : [{ i, x: x(i), y: y(value) }],
          ),
        };
      });
      const stride = Math.ceil(
        buckets.length / Math.max(3, Math.floor((right - LEFT) / 80)),
      );
      const last = buckets.at(-1)?.isCurrent ? buckets.length - 1 : null;
      const bottom = drawn.at(-1)?.base ?? start + height;
      return {
        lanes: drawn,
        left: LEFT,
        right,
        top: start,
        bottom,
        height: bottom + 30,
        step,
        count: buckets.length,
        hasPrevious: before.length > 0,
        labels: buckets.flatMap(({ short }, i) =>
          i === last
            ? [{ x: x(i), label: "Now", isNow: true }]
            : i % stride || (last !== null && last - i < stride * 0.6)
              ? []
              : [{ x: x(i), label: short, isNow: false }],
        ),
      };
    },
    previousValues(count) {
      const { previous } = store;
      const rows =
        (store.window.isHourly ? previous?.hourly : previous?.daily) ?? [];
      return rows.slice(0, count).map((row) => {
        if (this.metric === "rate") return rateOf([row]);
        return trendSeries([row], this.metric).columns[0].total;
      });
    },

    get active() {
      if (this.hover !== null) return this.hover;
      return this.buckets.findIndex(({ key }) => key === this.pinned);
    },
    get reading() {
      const buckets = this.buckets;
      const index = this.active;
      const bucket = buckets[index] ?? null;
      const { format } = METRICS[this.metric];
      const isRate = this.metric === "rate";
      const rows = bucket ? [bucket.row] : this.rows;
      const series = trendSeries(rows, isRate ? "tokens" : this.metric);
      const parts = series.keys
        .map((model, k) => ({
          model,
          value: series.columns.reduce(
            (sum, { parts }) => sum + parts[k].value,
            0,
          ),
        }))
        .sort((a, b) => b.value - a.value);
      const total = parts.reduce((sum, { value }) => sum + value, 0);
      const rest = parts.slice(TOP_PARTS);
      const before = this.previousValues(buckets.length);
      const earlier = bucket ? before[index] : null;
      const rate = rateOf(rows);
      const text = isRate ? formatTokens : format;
      return {
        label: bucket ? bucket.label : store.window.label,
        noun: bucket ? bucket.noun : "period",
        isPinned: !!bucket && bucket.key === this.pinned,
        value: isRate
          ? rate === null
            ? "No input"
            : format(rate)
          : format(total),
        before: earlier == null ? "" : format(earlier) + " one period earlier",
        parts: parts.slice(0, TOP_PARTS).map(({ model, value }) => ({
          model,
          label: modelLabel(model),
          color: store.modelColor(model),
          value: text(value),
          share: total ? (value / total) * 100 : 0,
        })),
        rest: rest.length
          ? rest.length +
            " more, " +
            text(rest.reduce((sum, { value }) => sum + value, 0))
          : "",
        mix: composition(sumUsage(rows)).map((part) => ({
          ...part,
          color: "var(--mix-" + part.key + ")",
          amount: formatTokens(part.tokens),
          percent: (part.share * 100).toFixed(1) + "%",
        })),
      };
    },
    get plotText() {
      const { label, value } = this.reading;
      return label + ", " + value;
    },
    inspect(plot, event) {
      const box = event.currentTarget.getBoundingClientRect();
      const at = Math.floor((event.clientX - box.left - plot.left) / plot.step);
      this.hover = Math.max(0, Math.min(plot.count - 1, at));
    },
    pin(index) {
      const key = this.buckets[index]?.key ?? null;
      this.pinned = key === this.pinned ? null : key;
      this.hover = null;
    },
    pinKey(key) {
      this.pinned = key === this.pinned ? null : key;
      this.hover = null;
    },
    step(plot, event) {
      const last = plot.count - 1;
      const at = this.active < 0 ? last + 1 : this.active;
      if (event.key === "Escape") this.hover = this.pinned = null;
      const next = {
        ArrowLeft: at - 1,
        ArrowRight: at + 1,
        Home: 0,
        End: last,
      }[event.key];
      if (next === undefined || last < 0) return;
      event.preventDefault();
      this.hover = null;
      this.pinned = this.buckets[Math.max(0, Math.min(last, next))].key;
    },
    traceReading() {
      const bucket = this.buckets[this.active];
      trace.clear();
      if (bucket) trace.setPeriod(bucket);
      store.setPanel("trace");
    },
    traceModel(model) {
      trace.clear();
      trace.model = model;
      store.setPanel("trace");
    },

    get models() {
      const total = store.byModel.reduce(
        (sum, row) => sum + (row.costUSD ?? 0),
        0,
      );
      const value = {
        cost: (row) => row.costUSD ?? 0,
        tokens: tokenTotal,
        rate: (row) => rateOf([row]) ?? -1,
        reads: (row) => row.cacheReadTokens ?? 0,
        saved: (row) => row.cacheSavingsUSD ?? 0,
      }[this.sortKey];
      const rows = [...store.byModel]
        .sort((a, b) => value(b) - value(a))
        .map((row) => {
          const rate = rateOf([row]);
          return {
            model: row.model,
            label: modelLabel(row.model),
            color: store.modelColor(row.model),
            isExternal: !!row.isExternal,
            share: total ? ((row.costUSD ?? 0) / total) * 100 : 0,
            cost: formatUSD(row.costUSD),
            tokens: formatTokens(tokenTotal(row)),
            rate: rate === null ? "–" : rate.toFixed(1) + "%",
            reads: formatTokens(row.cacheReadTokens ?? 0),
            saved: formatUSD(row.cacheSavingsUSD ?? 0),
          };
        });
      return {
        rows: this.allModels ? rows : rows.slice(0, TOP_MODELS),
        hidden: Math.max(0, rows.length - TOP_MODELS),
      };
    },
    get pricingNote() {
      const meta = store.stats?.pricingMeta;
      const basis = meta?.openRouter?.used
        ? "OpenRouter prices"
        : "Bundled default prices";
      return (
        basis + (meta?.userOverride?.loaded ? " and your overrides." : ".")
      );
    },
    get fallbackNote() {
      const models = store.stats?.pricingMeta?.models?.fallbackModels ?? [];
      return models.length
        ? "Priced by a fallback rate: " +
            models.map((key) => modelLabel(key)).join(", ") +
            "."
        : "";
    },

    get peaks() {
      const field = this.metric === "tokens" ? "tokens" : "costUSD";
      const { rows, ...summary } = this.summary;
      if (summary[field] <= 0) return [];
      return rows
        .filter((row) => row[field] > 0)
        .sort((a, b) => b[field] - a[field])
        .slice(0, 5)
        .map((row) => ({
          key: store.window.isHourly ? row.timestampMs : row.date,
          label: store.window.isHourly ? hourLabel(row.timestampMs) : row.date,
          share: (row[field] / summary[field]) * 100,
          cost: formatUSD(row.costUSD),
          tokens: formatTokens(row.tokens),
        }));
    },
    get unusual() {
      if (store.window.isHourly) return [];
      return anomalies(this.summary.rows).map((day) => ({
        ...day,
        text:
          day.metric === "cost"
            ? formatUSD(day.value)
            : formatTokens(day.value) + " tokens",
        times: day.ratio.toFixed(1) + "× the median",
        model: day.topModel ? modelLabel(day.topModel) : "No model recorded",
      }));
    },
    get peaksTitle() {
      if (this.unusual.length) return "Unusual days";
      return store.window.isHourly ? "Peak hours" : "Peak days";
    },
    get unusualNote() {
      if (store.window.isHourly || this.unusual.length) return "";
      const active = this.rows.filter(
        (row) => row.costUSD > 0 || row.tokens > 0,
      );
      return active.length < 5
        ? "Unusual days need at least 5 active days."
        : "No day stands out from the median.";
    },

    get budget() {
      const view = budgetView(
        store.stats?.budget ?? null,
        store.monthDaily,
        store.nowTick,
      );
      const over = view.remainingUSD < 0;
      return {
        ...view,
        isOver: view.configured && view.state === "over",
        spent: formatUSD(view.monthToDateUSD),
        projected: formatUSD(view.projectedUSD),
        limit: formatUSD(view.monthlyBudgetUSD),
        used: formatPercent(view.usedPct),
        solid: clampPercent(view.usedPct) + "%",
        shade: clampPercent(view.projectedPct) + "%",
        left:
          formatUSD(Math.abs(view.remainingUSD ?? 0)) +
          (over ? " over" : " left"),
        file: view.source ?? "~/.config/cc-dashboard/budget.json",
      };
    },
  };
}
