const inks = {
  ok: ["#8fe3d2", "#0d2a30"],
  over: ["#fbc04a", "#2f1c08"],
  full: ["#c8402a", "#fff1ea"],
  none: ["#dfe5e7", "#14272d"],
};

export function tabIcon(state, { x, y }) {
  const [field, ink] = inks[state];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="${field}"/>` +
    `<g stroke="${ink}" stroke-width="2.6" stroke-linecap="round"><path d="M4 24 24 4" stroke-width="1.6" stroke-dasharray="2 3"/>` +
    `<path d="M4 24 ${x.toFixed(1)} ${y.toFixed(1)}"/></g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.4" fill="${ink}"/></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
