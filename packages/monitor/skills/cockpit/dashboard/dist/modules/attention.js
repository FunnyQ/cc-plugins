const pending = new Set(); // request_ids currently awaiting a verdict

let permissionAsked = false; // requestPermission() fired at most once

function notifySupported() {
  return typeof Notification !== "undefined";
}

function ensureNotificationPermission() {
  if (!notifySupported() || permissionAsked) return;
  permissionAsked = true;
  if (Notification.permission === "default") {
    try {
      Notification.requestPermission().catch(() => {});
    } catch {
      // older sync API or hostile environment — degrade silently
    }
  }
}

function showNotification({ request_id, tool_name, description }) {
  if (!notifySupported() || Notification.permission !== "granted") return;
  try {
    const n = new Notification("Tool permission needed", {
      body: `${tool_name || "Tool"}: ${description || ""}`.trim(),
      tag: request_id, // coalesce re-renders of the same request
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // notification construction can throw (permissions, browser quirks) — the
    // title flash + badge still carry the signal, so swallow it.
  }
}

const FLASH_TITLE = "🔔 Permission needed";
const FLASH_INTERVAL_MS = 1_000;
let originalTitle = null; // exact title captured at first flash; restored verbatim
let flashTimer = null;
let flashShowingAlert = false;

function tabUnfocused() {
  return document.visibilityState === "hidden" || !document.hasFocus();
}

function startFlash() {
  if (flashTimer || !tabUnfocused()) return;
  originalTitle = document.title;
  flashShowingAlert = false;
  flashTimer = setInterval(() => {
    flashShowingAlert = !flashShowingAlert;
    document.title = flashShowingAlert ? FLASH_TITLE : originalTitle;
  }, FLASH_INTERVAL_MS);
  flashShowingAlert = true;
  document.title = FLASH_TITLE;
}

function stopFlash() {
  if (!flashTimer) return;
  clearInterval(flashTimer);
  flashTimer = null;
  if (originalTitle !== null) document.title = originalTitle; // restore exactly
  originalTitle = null;
  flashShowingAlert = false;
}

let faviconLink = null; // index.html has no icon link, so this one exists only while a badge shows

function drawBadge(count) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#1a2238";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff5a5a";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.fill();
  if (count > 1) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 38px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(count > 9 ? "9+" : count), size / 2, size / 2 + 2);
  }
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function showBadge(count) {
  const href = drawBadge(count);
  if (!href) return;
  if (!faviconLink) {
    faviconLink = document.createElement("link");
    faviconLink.rel = "icon";
    document.head.appendChild(faviconLink);
  }
  faviconLink.setAttribute("href", href);
}

function removeBadge() {
  faviconLink?.remove();
  faviconLink = null;
}

function render() {
  if (pending.size > 0) {
    startFlash(); // no-op when the tab is focused, or already flashing
    showBadge(pending.size);
  } else {
    stopFlash();
    removeBadge();
  }
}

export function raiseAttention(req) {
  const id = req && req.request_id;
  if (!id || pending.has(id)) return; // idempotent on the same request_id
  ensureNotificationPermission(); // one-shot prompt on the first ever request
  pending.add(id);
  showNotification(req);
  render();
}

export function clearAttention(request_id) {
  if (!request_id || !pending.has(request_id)) return; // idempotent on unknown id
  pending.delete(request_id);
  render();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") stopFlash();
});
