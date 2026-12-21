import { quantize } from "./chart-scale.js";
import { headline, matrix, modelTable, projectDetail } from "./derive-allocation.js";
import {
  formatDate, formatPercent, formatTokens, formatUSD, modelLabel,
} from "./format.js";

export function AllocationPanel(store) {
  return {
    pickedPath: null,
    query: "",
    relative: false,
    rankedBy: null,
    sortBy: "costUSD",
    get matches() {
      const q = this.query.trim().toLowerCase();
      const projects = store.allProjects;
      if (!q) return projects;
      return projects.filter(p => p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
    },
    rank(key) {
      this.rankedBy = this.rankedBy === key ? null : key;
    },
    pick(path) {
      if (path !== "other") this.pickedPath = path;
    },
    get effectivePath() {
      const projects = this.matches;
      return projects.some((p) => p.path === this.pickedPath)
        ? this.pickedPath
        : projects[0]?.path ?? null;
    },
    get detail() {
      const path = this.effectivePath;
      return projectDetail(this.matches.find((p) => p.path === path));
    },
    get figure() {
      return headline(store.allProjects).figure;
    },
    get caption() {
      return headline(store.allProjects).caption;
    },
    get matrix() {
      const slots = [...store.modelSlots.keys()];
      const projects = this.matches;
      // Rank before folding so a specialist project can enter the top ten.
      const rank = this.rankedBy;
      let ordered = projects;
      if (rank !== null) {
        const ranked = projects.map(project => {
          const cost = project.models.reduce((sum, m) => {
            const included = rank === "other" ? !slots.includes(m.model) : m.model === rank;
            return included ? sum + m.costUSD : sum;
          }, 0);
          return { project, cost };
        });
        ordered = ranked.sort((a, b) => b.cost - a.cost).map(item => item.project);
      }
      const grid = matrix(ordered, slots, 10);
      const rows = new Map(grid.rows.map(row => [row.key, row]));
      const models = new Map(grid.cols.map(col => [col.key, col.label]));
      // Snapshot the labels and values together when a provider removes columns.
      for (const cell of grid.cells) {
        const row = rows.get(cell.row);
        cell.fraction = row.costUSD ? cell.costUSD / row.costUSD : 0;
        cell.tip = this.tip(row.label, models.get(cell.col), cell);
        if (cell.col === rank) row.rankedCost = cell.costUSD;
      }
      return grid;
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
    step(level) {
      const value = quantize(level, 6);
      return value === -1 ? "e" : value;
    },
    share(value) {
      return formatPercent(value * 100);
    },
    tip(project, model, cell) {
      return [project, model, formatUSD(cell.costUSD), this.share(cell.fraction) + " of row"].join(" · ");
    },
    formatDate, formatTokens, formatUSD, modelLabel,
  };
}
