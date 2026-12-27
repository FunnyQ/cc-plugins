const SENTENCE = /^([\s\S]{8,260}?[.!?。！？])(?=\s|$|\p{Script=Han})/u;

export function splitLead(text) {
  const lead = String(text ?? "").trim();
  const first = SENTENCE.exec(lead)?.[1] ?? lead.split("\n")[0];
  return { first, rest: lead.slice(first.length).trim() };
}

export function tally(steps) {
  const counts = new Map();
  for (const { tool } of steps) counts.set(tool, (counts.get(tool) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([tool, count]) => `${count} ${tool}`)
    .join(", ");
}

export function searchChapters(chapters, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return chapters;
  const has = (text) => text.toLowerCase().includes(needle);
  return chapters.flatMap((chapter) => {
    if (has(chapter.lead)) return [chapter];
    const steps = chapter.steps.filter(
      ({ tool, title, input, result }) =>
        has(tool) || has(title) || has(input) || has(result),
    );
    return steps.length ? [{ ...chapter, steps }] : [];
  });
}

const words = (key) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (letter) => letter.toUpperCase());

const isEmpty = (value) =>
  value === null ||
  value === "" ||
  value === false ||
  (typeof value === "object" && Object.keys(value).length === 0);

const plain = (value) => {
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};

export function reportFields(report) {
  return Object.entries(report ?? {})
    .filter(([key, value]) => key === "passed" || !isEmpty(value))
    .map(([key, value]) => {
      const items = [value].flat();
      return {
        key,
        label: words(key),
        items: items.map(plain),
        isData: items.some((item) => typeof item === "object"),
      };
    });
}
