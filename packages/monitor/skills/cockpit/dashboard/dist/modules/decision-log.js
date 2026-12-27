// it as cards. Imperative (not petite-vue reactive) so each record's HTML is
// built once on receipt and never re-run on store polls — same discipline as
// the transcript renderer.
import { store } from "../app.js";
import { marked } from "../vendor/marked.esm.js";
import { DOMPurify, esc } from "./html.js";
import { createLatestIndicator } from "./latest-indicator.js";
import { relTime } from "./time.js";
import { renderDiagram, openDiagramLightbox } from "./diagram.js";

const KINDS = ["decision", "rationale", "learning", "caveat"];

const md = (t) =>
  DOMPurify.sanitize(marked.parse(t || "", { gfm: true, breaks: true }));
const mdInline = (t) =>
  DOMPurify.sanitize(marked.parseInline(t || "", { gfm: true }));

const sentenceCase = (label) => {
  const text = String(label || "").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Stable dedupe key — NOT receive order. New records carry ids; old JSONL logs
// fall back to content-derived keys so reconnects still avoid duplicate cards.
function recordKey(rec) {
  if (rec.id) return `${rec.type}|${rec.id}`;
  if (rec.type === "decision")
    return `decision|${rec.timestamp || ""}|${rec.decision || ""}`;
  if (rec.type === "response")
    return `response|${rec.ts || ""}|${rec.answer || ""}`;
  return `${rec.type}|${rec.timestamp || rec.ts || ""}`;
}

let _tokenPromise = null;
function getToken() {
  if (!_tokenPromise) {
    _tokenPromise = fetch("/api/token")
      .then((r) => r.json())
      .then((j) => j.token)
      .catch(() => null);
  }
  return _tokenPromise;
}

export function formatAnswer(selected, comment) {
  if (selected && comment) {
    return `Selected option: ${selected}\n\nAdditional instructions:\n${comment}`;
  }
  return selected || comment;
}

export function splitAnswer(answer) {
  const combined = (answer || "").match(
    /^Selected option:\s*([\s\S]*?)\n\nAdditional instructions:\n([\s\S]*)$/,
  );
  return combined
    ? { option: combined[1].trim(), instructions: combined[2].trim() }
    : null;
}

export function initDecisionLog(rootEl) {
  if (!rootEl) return;

  let es = null;
  const seen = new Set(); // dedupe reconnect resends by stable record key
  let lastOpenCall = null; // most recent unresolved needs_your_call card
  let currentSession = null;
  let live = false;
  // Only the selected session's *active* status makes a call answerable —
  // an ended/idle session has no live `cockpit wait` to wake.
  const sessionActive = () => {
    const s = store.sessions.find((x) => x.sessionId === currentSession);
    return !!s && s.status === "active";
  };

  rootEl.classList.add("decision-log");
  rootEl.innerHTML = `
    <div class="decision-log__cards"></div>
    <p class="decision-log__empty placeholder">No decisions logged yet.</p>`;
  const cardsEl = rootEl.querySelector(".decision-log__cards");
  const emptyEl = rootEl.querySelector(".decision-log__empty");
  const latest = createLatestIndicator(rootEl, {
    single: "New decision",
    plural: "new",
  });

  cardsEl.addEventListener("click", (e) => {
    const card = e.target.closest(".decision-card");
    if (!card || card !== lastOpenCall || !sessionActive()) return;
    if (e.target.matches(".respond__opt")) {
      selectOption(card, e.target);
    } else if (e.target.matches(".respond__send")) {
      if (card.dataset.responseState === "sent") return;
      const answer = composeAnswer(card);
      if (!answer) return;
      submitAnswer(card, answer);
    } else {
      return;
    }
  });

  cardsEl.addEventListener("input", (e) => {
    if (!e.target.matches(".respond__input")) return;
    const card = e.target.closest(".decision-card");
    if (!card || card !== lastOpenCall) return;
    autosizeInput(e.target);
    updateSendState(card);
  });

  cardsEl.addEventListener("keydown", (e) => {
    if (!e.target.matches(".respond__input")) return;
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    const card = e.target.closest(".decision-card");
    if (!card || card !== lastOpenCall || !sessionActive()) return;
    if (card.dataset.responseState === "sent") return;
    const answer = composeAnswer(card);
    if (!answer) return;
    e.preventDefault();
    submitAnswer(card, answer);
  });

  const isUntracked = () => {
    const s = store.sessions.find((x) => x.sessionId === currentSession);
    return !!s && s.tracked === false;
  };

  function renderEmptyState() {
    if (isUntracked()) {
      emptyEl.innerHTML =
        "<strong>This session keeps no decision trail.</strong> Run <code>/cockpit</code> or <code>/thoughtful</code> in it to log decisions as it works. Anything worth remembering lands here.";
    } else {
      emptyEl.textContent = currentSession
        ? "No decisions logged yet. They appear here as the agent makes them."
        : "Pick a session to see its decisions.";
    }
  }

  function reset() {
    seen.clear();
    live = false;
    lastOpenCall = null;
    store.awaitingCall = false;
    store.callText = "";
    cardsEl.innerHTML = "";
    emptyEl.hidden = false;
    latest.reset();
  }

  function decisionCard(rec) {
    const card = document.createElement("article");
    card.className = "decision-card";
    if (rec.id) card.dataset.callId = rec.id;
    if (rec.needs_your_call) card.classList.add("is-call", "is-open");
    // Whitelist kind values before passing to classList to prevent
    // InvalidCharacterError from malformed/space-containing values.
    const kind = KINDS.includes(rec.kind) ? rec.kind : "decision";
    card.classList.add("is-kind-" + kind);

    const files = (rec.files || [])
      .map((f) => `<code class="decision-card__file">${esc(f)}</code>`)
      .join("");
    const facets = (rec.facets || [])
      .filter((f) => f && (f.text || f.label))
      .map(
        (f) =>
          `<div class="facet"><dt>${esc(sentenceCase(f.label))}</dt><dd>${mdInline(f.text)}</dd></div>`,
      )
      .join("");
    const more = [
      facets && `<dl class="facets">${facets}</dl>`,
      rec.tradeoff &&
        `<div class="facets"><div class="facet"><dt>Trade-off</dt><dd>${esc(rec.tradeoff)}</dd></div></div>`,
      files && `<div class="decision-card__files">${files}</div>`,
    ]
      .filter(Boolean)
      .join("");
    const fileCount = (rec.files || []).length;
    const moreLabel =
      facets || rec.tradeoff
        ? "Reasoning" + (fileCount ? " and files" : "")
        : fileCount === 1
          ? "1 file"
          : `${fileCount} files`;
    const options = (rec.options || [])
      .map((o) => `<li>${esc(o)}</li>`)
      .join("");
    const diagram = rec.diagram
      ? `<figure class="decision-card__diagram" data-pending>
           <pre class="decision-card__diagram-src">${esc(rec.diagram)}</pre>
         </figure>`
      : "";

    card.innerHTML = `
      <header class="decision-card__head">
        <span class="decision-card__kind">${rec.needs_your_call ? "Needs your answer" : esc(sentenceCase(kind))}</span>
        <time class="decision-card__time" datetime="${esc(rec.timestamp || "")}">${relTime(rec.timestamp)}</time>
      </header>
      <div class="decision-card__decision">${mdInline(rec.decision)}</div>
      <div class="decision-card__reason prose">${md(rec.reason)}</div>
      ${diagram}
      ${more ? `<details class="decision-card__more"${rec.needs_your_call ? " open" : ""}><summary>${moreLabel}</summary>${more}</details>` : ""}
      ${options ? `<ul class="decision-card__options">${options}</ul>` : ""}
      ${rec.needs_your_call ? respondForm(rec) : ""}
      <div class="decision-card__answer" hidden></div>`;
    if (rec.diagram) mountDiagram(card, rec.diagram);
    return card;
  }

  async function mountDiagram(card, source) {
    const figure = card.querySelector(".decision-card__diagram");
    if (!figure) return;
    const result = await renderDiagram(source);
    if (result.ok) {
      figure.innerHTML = result.svg;
      figure.removeAttribute("data-pending");
      figure.classList.add("is-zoomable");
      figure.setAttribute("role", "button");
      figure.setAttribute("tabindex", "0");
      figure.setAttribute("aria-label", "Enlarge diagram");
      const title =
        card.querySelector(".decision-card__decision")?.textContent || "";
      figure.addEventListener("click", () =>
        openDiagramLightbox(result.svg, title),
      );
      figure.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openDiagramLightbox(result.svg, title);
        }
      });
    } else {
      figure.removeAttribute("data-pending");
      figure.setAttribute("data-failed", "");
    }
  }

  function respondForm(rec) {
    const btns = (rec.options || [])
      .map(
        (o) =>
          `<button type="button" class="respond__opt" data-answer="${esc(o)}" aria-pressed="false">${esc(o)}</button>`,
      )
      .join("");
    return `
      <div class="decision-card__respond" hidden>
        ${btns ? `<div class="respond__opts">${btns}</div>` : ""}
        <div class="respond__free">
          <textarea rows="1" class="respond__input" placeholder="Add instructions or type a custom answer…"></textarea>
          <button type="button" class="respond__send" disabled>Send</button>
        </div>
        <p class="respond__note" hidden></p>
      </div>`;
  }

  function showRespond(card) {
    if (!card) return;
    card.classList.add("is-answerable");
    const form = card.querySelector(".decision-card__respond");
    if (form) {
      form.hidden = false;
      const input = form.querySelector(".respond__input");
      if (input) autosizeInput(input);
      updateSendState(card);
    }
  }

  function hideRespond(card) {
    if (!card) return;
    card.classList.remove("is-answerable");
    const form = card.querySelector(".decision-card__respond");
    if (form) form.hidden = true;
  }

  function refreshCallState() {
    if (!lastOpenCall) {
      store.awaitingCall = false;
      return;
    }
    if (sessionActive()) {
      showRespond(lastOpenCall);
      store.awaitingCall = true;
      store.callText = lastOpenCall.querySelector(
        ".decision-card__decision",
      ).textContent;
    } else {
      hideRespond(lastOpenCall);
      store.awaitingCall = false;
    }
  }

  function setFormDisabled(form, disabled) {
    form
      .querySelectorAll("button, textarea")
      .forEach((el) => (el.disabled = disabled));
  }

  function selectOption(card, button) {
    const form = card.querySelector(".decision-card__respond");
    for (const opt of form.querySelectorAll(".respond__opt")) {
      const selected = opt === button;
      opt.classList.toggle("is-selected", selected);
      opt.setAttribute("aria-pressed", selected ? "true" : "false");
    }
    card.dataset.selectedAnswer = button.dataset.answer || "";
    updateSendState(card);
  }

  function composeAnswer(card) {
    const selected = (card.dataset.selectedAnswer || "").trim();
    const input = card.querySelector(".respond__input");
    const comment = input ? input.value.trim() : "";
    return formatAnswer(selected, comment);
  }

  function updateSendState(card) {
    const send = card.querySelector(".respond__send");
    if (!send) return;
    send.disabled =
      card.dataset.responseState === "sent" || !composeAnswer(card);
  }

  function autosizeInput(input) {
    input.style.height = "auto";
    const max = Math.round(parseFloat(getComputedStyle(input).lineHeight) * 6);
    const next = Math.min(input.scrollHeight, max);
    input.style.height = `${next}px`;
    input.style.overflowY = input.scrollHeight > max ? "auto" : "hidden";
  }

  async function submitAnswer(card, answer) {
    const form = card.querySelector(".decision-card__respond");
    const note = form.querySelector(".respond__note");
    if (card.dataset.responseState === "sent") return;
    setFormDisabled(form, true); // optimistic
    const token = await getToken();
    if (!token) {
      note.hidden = false;
      note.textContent = "Could not reach the daemon.";
      setFormDisabled(form, false);
      return;
    }
    try {
      const r = await fetch("/api/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session: currentSession,
          answer,
          call: card.dataset.callId || null,
          token,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "respond failed");
      card.dataset.responseState = "sent";
      resolveCallCard(
        card,
        answer,
        j && j.delivered === false
          ? "logged, session not listening right now"
          : "",
      );
    } catch {
      note.hidden = false;
      note.textContent = "Failed to send. Try again.";
      delete card.dataset.responseState;
      setFormDisabled(form, false);
      updateSendState(card);
    }
  }

  function resolveCallCard(card, answer, detail = "") {
    hideRespond(card); // answered → retire the buttons

    const opts = card.querySelector(".decision-card__options");
    const lis = opts ? [...opts.querySelectorAll("li")] : [];
    let option = "";
    let instructions = "";
    const combined = splitAnswer(answer);
    if (combined) {
      option = combined.option;
      instructions = combined.instructions;
    } else {
      const a = (answer || "").trim();
      if (lis.some((li) => li.textContent.trim() === a)) option = a;
      else instructions = a;
    }

    if (option) {
      const pick = lis.find((li) => li.textContent.trim() === option);
      if (pick) pick.classList.add("is-chosen");
    }

    const slot = card.querySelector(".decision-card__answer");
    if (instructions || detail) {
      slot.hidden = false;
      const suffix = detail
        ? ` <span class="decision-card__answer-detail">(${esc(detail)})</span>`
        : "";
      const body = instructions ? ` ${esc(instructions)}` : "";
      slot.innerHTML = `<span class="decision-card__answer-label">You answered</span>${body}${suffix}`;
    } else {
      slot.hidden = true;
      slot.innerHTML = "";
    }

    card.classList.remove("is-open");
    card.classList.add("is-resolved");
    card.querySelector(".decision-card__kind").textContent = "Answered";
    if (lastOpenCall === card) lastOpenCall = null;
    store.awaitingCall = false;
  }

  function appendResponse(rec) {
    let card = null;
    if (rec.call) {
      card =
        cardsEl.querySelector(`.decision-card[data-call-id="${rec.call}"]`) ||
        null;
    }
    card = card || lastOpenCall;
    if (!card) return false;
    resolveCallCard(card, rec.answer);
    return true;
  }

  function handle(rec) {
    const key = recordKey(rec);
    if (seen.has(key)) return;
    seen.add(key);

    // Legacy tolerance: silently skip retired goal records from old logs.
    if (rec.type === "goal") return;
    if (rec.type === "decision") {
      const pinned = latest.atBottom();
      const card = decisionCard(rec);
      cardsEl.appendChild(card);
      emptyEl.hidden = true;
      if (rec.needs_your_call) {
        if (lastOpenCall) hideRespond(lastOpenCall); // older call isn't latest
        lastOpenCall = card;
        refreshCallState();
      }
      latest.notify(pinned);
      return;
    }
    if (rec.type === "response") {
      const pinned = latest.atBottom();
      if (appendResponse(rec)) {
        latest.notify(pinned);
      }
    }
  }

  function open(project, session) {
    if (es) {
      es.close();
      es = null;
    }
    reset();
    currentSession = session;
    renderEmptyState();
    connect(project, session);
  }

  function connect(project, session) {
    if (!project || !session || document.hidden) return;
    const url = `/api/log/stream?project=${encodeURIComponent(project)}&session=${encodeURIComponent(session)}`;
    es = new EventSource(url);
    es.onmessage = (e) => {
      if (!e.data) return;
      let rec;
      try {
        rec = JSON.parse(e.data);
      } catch {
        return; // skip malformed
      }
      handle(rec);
    };
    es.addEventListener("backlog-done", () => {
      if (live) return;
      live = true;
      latest.scrollToBottom(false);
      latest.setEnabled(true);
    });
    es.onerror = () => {
      // EventSource auto-reconnects; dedupe guards against backlog resends.
    };
  }

  setInterval(() => {
    for (const el of cardsEl.querySelectorAll(".decision-card__time[datetime]"))
      el.textContent = relTime(el.getAttribute("datetime"));
  }, 15_000);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      es?.close();
      es = null;
    } else if (!es) connect(store.selectedProject, currentSession);
  });
  store.subscribe((project, session) => open(project, session));
  store.subscribeSessions(refreshCallState);
  // A deep-linked session may only appear in the list after a poll — refresh the
  // empty-state copy so its untracked invite resolves once the flag arrives.
  store.subscribeSessions(() => {
    if (!emptyEl.hidden) renderEmptyState();
  });
  open(store.selectedProject, store.selectedSessionId);
}
