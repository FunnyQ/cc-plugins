import { clockTime, duration } from "./time.js";
import { esc } from "./html.js";
import { icon } from "./icons.js";
import { stepDetail } from "./step-detail.js";
import { describeStep } from "./transcript-model.js";

export const stepSpan = (step) =>
  step.at && step.endedAt
    ? duration(new Date(step.endedAt) - new Date(step.at))
    : "";

// source: { find(key) -> step, order() -> [key] }; onMove marks the open row in the transcript.
export function createInspector(root, { source, onMove }) {
  root.innerHTML =
    '<header class="panel__head"><div class="panel__title"><h2 tabindex="-1"></h2><p></p></div>' +
    '<div class="panel__tools">' +
    '<button type="button" class="icon-button" data-act="prev" title="Previous step (↑)" aria-label="Previous step">' +
    icon("up") +
    "</button>" +
    '<button type="button" class="icon-button" data-act="next" title="Next step (↓)" aria-label="Next step">' +
    icon("down") +
    "</button>" +
    '<button type="button" class="icon-button" data-act="close" title="Close (Esc)" aria-label="Close details">' +
    icon("close") +
    "</button>" +
    '</div></header><div class="panel__body" tabindex="0"></div>';
  const title = root.querySelector("h2");
  const meta = root.querySelector("p");
  const body = root.querySelector(".panel__body");
  let current = null;
  let painted = "";
  let returnTo = null;

  function paint() {
    const step = source.find(current);
    if (!step) return;
    const d = describeStep(step);
    const inner = step.children
      .map((child) => {
        const c = describeStep(child);
        return (
          '<button type="button" class="step" data-step="' +
          esc(child.key) +
          '">' +
          icon(c.group) +
          '<span class="step__text"><b>' +
          esc(c.verb) +
          "</b> " +
          esc(c.target) +
          "</span></button>"
        );
      })
      .join("");
    const html =
      (inner
        ? '<section class="detail__part"><h3>What it did</h3><div class="steps">' +
          inner +
          "</div></section>"
        : "") + stepDetail(step);
    title.textContent = (d.group === "think" ? [d.verb] : [d.verb, d.target])
      .filter(Boolean)
      .join(" ");
    meta.textContent = [d.path || d.detail, clockTime(step.at), stepSpan(step)]
      .filter(Boolean)
      .join("   ");
    root.classList.toggle("is-failed", !!step.failed);
    if (html === painted) return;
    painted = html;
    body.innerHTML = html;
  }

  function show(key) {
    current = key;
    painted = "";
    body.scrollTop = 0;
    paint();
    onMove(key);
  }

  function open(key) {
    if (!source.find(key)) return;
    const wasClosed = !current;
    if (wasClosed) returnTo = document.activeElement;
    show(key);
    root.inert = false;
    root.classList.add("is-open");
    if (wasClosed) title.focus({ preventScroll: true });
  }

  function close() {
    if (!current) return;
    current = null;
    root.classList.remove("is-open");
    root.inert = true;
    onMove(null);
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
  }

  function move(delta) {
    const order = source.order();
    const at = order.indexOf(current);
    const next = order[at < 0 ? 0 : at + delta];
    if (next) show(next);
  }

  root.addEventListener("click", (e) => {
    const step = e.target.closest("[data-step]");
    if (step) return show(step.dataset.step);
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "close") close();
    else if (act) move(act === "next" ? 1 : -1);
  });
  document.addEventListener("keydown", (e) => {
    if (!current || e.defaultPrevented) return;
    if (/^(?:input|textarea)$/i.test(e.target?.tagName || "")) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    }
  });
  root.inert = true;

  return {
    open,
    close,
    refresh() {
      if (current) paint();
    },
  };
}
