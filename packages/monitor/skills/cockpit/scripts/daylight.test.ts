import { expect, test } from "bun:test";

const { daylight, nextTurn, themeAt } = await import(
  `${import.meta.dir}/../dashboard/dist/modules/daylight.js`
);

const at = (hours: number, minutes = 0) =>
  daylight(new Date(2026, 5, 15, hours, minutes));

test("noon is full day and midnight is full night", () => {
  expect(at(12)).toMatchObject({ day: 1 });
  expect(at(0)).toMatchObject({ day: 0 });
  expect(at(12).glow).toBeLessThan(0.01);
  expect(at(0).glow).toBeLessThan(0.01);
});

test("the sun rises on the left at six and sets on the right at eighteen", () => {
  expect(at(6).glow).toBeCloseTo(1);
  expect(at(18).glow).toBeCloseTo(1);
  expect(at(6).sunX).toBeLessThan(0);
  expect(at(18).sunX).toBeGreaterThan(0);
  expect(at(6).dusk).toBe(0);
  expect(at(18).dusk).toBe(1);
});

test("no minute of the day jumps, midnight included", () => {
  for (let m = 0; m < 1440; m++) {
    const a = at(0, m);
    const b = at(0, m + 1);
    for (const k of ["day", "glow", "sunX", "sunY"] as const)
      expect(Math.abs(a[k] - b[k])).toBeLessThan(0.02);
    if (a.dusk !== b.dusk) expect(a.glow).toBeLessThan(0.01);
  }
});

const noon = new Date(2026, 5, 15, 12);
const evening = new Date(2026, 5, 15, 20);

test("the theme is day from six to eighteen and night otherwise", () => {
  const themes = [5, 6, 17, 18].map((h) =>
    themeAt(new Date(2026, 5, 15, h), ""),
  );
  expect(themes).toEqual(["night", "day", "day", "night"]);
});

test("a manual choice lasts until the next sunrise or sunset, then the clock rules again", () => {
  const choice = `night@${nextTurn(noon)}`;
  expect(themeAt(noon, choice)).toBe("night");
  expect(themeAt(new Date(2026, 5, 16, 8), choice)).toBe("day");
  expect(nextTurn(noon)).toBe(new Date(2026, 5, 15, 18).getTime());
  expect(nextTurn(evening)).toBe(new Date(2026, 5, 16, 6).getTime());
  expect(nextTurn(new Date(2026, 5, 15, 3))).toBe(
    new Date(2026, 5, 15, 6).getTime(),
  );
});

test("a choice saved before choices expired no longer holds the theme", () => {
  expect(themeAt(noon, "night")).toBe("day");
});

test("the inline script that prevents a flash picks the same theme as the module", async () => {
  const html = await Bun.file(
    `${import.meta.dir}/../dashboard/dist/index.html`,
  ).text();
  const inline = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  for (const now of [noon, evening])
    for (const saved of ["", "night", `night@${nextTurn(now)}`, "day@1"]) {
      const document = { documentElement: { dataset: { theme: "" } } };
      class Clock extends Date {
        constructor() {
          super(now.getTime());
        }
        static override now() {
          return now.getTime();
        }
      }
      new Function("document", "localStorage", "Date", inline)(
        document,
        { getItem: () => saved },
        Clock,
      );
      expect(document.documentElement.dataset.theme).toBe(themeAt(now, saved));
    }
});
