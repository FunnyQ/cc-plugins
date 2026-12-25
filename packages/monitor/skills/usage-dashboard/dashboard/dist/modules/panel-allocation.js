import {
  headline,
  modelTable,
  projectBars,
  projectDetail,
} from "./derive-allocation.js";
import {
  formatDate,
  formatPercent,
  formatTokens,
  formatUSD,
  modelLabel,
} from "./format.js";

const PAGE = 10;
const DETAIL_MODELS = 12;

export function AllocationPanel(store) {
  return {
    pickedPath: null,
    query: "",
    relative: false,
    model: null,
    lit: null,
    limit: PAGE,
    sortBy: "costUSD",
    get matches() {
      const q = this.query.trim().toLowerCase();
      const projects = store.allProjects;
      if (!q) return projects;
      return projects.filter(p => p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
    },
    only(key) {
      this.model = this.model === key ? null : key;
      this.lit = null;
      this.limit = PAGE;
    },
    pick(path) {
      this.pickedPath = this.pickedPath === path ? null : path;
    },
    more() {
      this.limit += 20;
    },
    get view() {
      const view = projectBars(store.allProjects, this.matches, this);
      const picked = this.matches.find((p) => p.path === this.pickedPath);
      for (const row of view.rows)
        row.detail = row.path === picked?.path ? this.detail(picked) : null;
      return view;
    },
    detail(project) {
      const detail = projectDetail(project);
      const rest = detail.models.slice(DETAIL_MODELS);
      return {
        ...detail,
        models: detail.models.slice(0, DETAIL_MODELS),
        folded: rest.length
          ? {
              count: rest.length,
              costUSD: rest.reduce((sum, m) => sum + m.costUSD, 0),
            }
          : null,
      };
    },
    color(key) {
      return key === "other" ? "var(--s-other)" : store.modelColor(key);
    },
    shortLabel(label) {
      return label.split(" · ").at(-1);
    },
    get emptyNote() {
      return this.query
        ? "No project matches this search."
        : "No project has usage yet.";
    },
    restNote({ count, costUSD }, noun) {
      return (
        count.toLocaleString() +
        " more " +
        noun +
        (count === 1 ? "" : "s") +
        " · " +
        formatUSD(costUSD)
      );
    },
    partTip(row, part) {
      return [row.name, part.label, formatUSD(part.costUSD)].join(" · ");
    },
    get figure() {
      return headline(store.allProjects).figure;
    },
    get caption() {
      return headline(store.allProjects).caption;
    },
    get modelRows() {
      const rows = modelTable(store.byModel);
      return this.sortBy === "tokens" ? rows.sort((a, b) => b.tokens - a.tokens) : rows;
    },
    get pricingNote() {
      const meta = store.stats?.pricingMeta;
      const basis = meta?.openRouter?.used ? "OpenRouter prices" : "Bundled default prices";
      return basis + (meta?.userOverride?.loaded ? " + your overrides" : "");
    },
    get fallbackModels() {
      return store.stats?.pricingMeta?.models?.fallbackModels ?? [];
    },
    share(value) {
      return formatPercent(value * 100);
    },
    formatDate,
    formatTokens,
    formatUSD,
    modelLabel,
  };
}
