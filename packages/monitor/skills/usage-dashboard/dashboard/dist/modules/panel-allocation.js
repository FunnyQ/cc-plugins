import { quantize } from "./chart-scale.js";
import { headline, matrix, modelTable, projectDetail } from "./derive-allocation.js";
import {
  formatDate, formatPercent, formatTokens, formatUSD, modelLabel, providerLabel,
} from "./format.js";

export function AllocationPanel(store) {
  return {
    pickedPath: null,
    pick(path) {
      if (path !== "other") this.pickedPath = path;
    },
    get effectivePath() {
      const projects = store.allProjects;
      return projects.some((p) => p.path === this.pickedPath)
        ? this.pickedPath
        : projects[0]?.path ?? null;
    },
    get detail() {
      const path = this.effectivePath;
      return projectDetail(store.allProjects.find((p) => p.path === path));
    },
    get figure() {
      return headline(store.allProjects).figure;
    },
    get caption() {
      return headline(store.allProjects).caption;
    },
    get matrix() {
      const grid = matrix(store.allProjects, [...store.modelSlots.keys()], 10);
      // A provider switch can replace the headers before old cells unmount.
      const projects = new Map(grid.rows.map((row) => [row.key, row.label]));
      const models = new Map(grid.cols.map((col) => [col.key, col.label]));
      for (const cell of grid.cells)
        cell.tip = this.tip(projects.get(cell.row), models.get(cell.col), cell);
      return grid;
    },
    get modelRows() {
      return modelTable(store.byModel);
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
      return [project, model, formatUSD(cell.costUSD), this.share(cell.share)].join(" · ");
    },
    formatDate, formatTokens, formatUSD, modelLabel, providerLabel,
  };
}
