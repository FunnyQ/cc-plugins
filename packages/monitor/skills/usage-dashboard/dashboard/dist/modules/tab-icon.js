const inks = {
  ok: "#e0602b",
  over: "#c2183c",
  full: "#c2183c",
  none: "#7c7a88",
};

export function tabIcon(state, { left, time }) {
  const bar = (y, share, fill) =>
    `<rect x="3" y="${y}" width="${((share * 22) / 100).toFixed(1)}" height="10" rx="2" fill="${fill}"/>`;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#ecebf0"/>' +
    bar(
      13,
      time,
      state === "over" || state === "full" ? "#e58a9c" : "#a9a6b8",
    ) +
    bar(6, left, inks[state]) +
    "</svg>";
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
