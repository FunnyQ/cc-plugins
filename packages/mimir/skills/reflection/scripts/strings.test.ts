import { expect, test } from "bun:test";
import { STRINGS, pickLanguage } from "./strings";

test("every language carries every key", () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const table of Object.values(STRINGS))
    expect(Object.keys(table).sort()).toEqual(keys);
});

test("picks a table from the configured language, English otherwise", () => {
  expect(pickLanguage("zh-TW")).toBe("zh-TW");
  expect(pickLanguage("zh-Hant")).toBe("zh-TW");
  expect(pickLanguage("Traditional Chinese")).toBe("zh-TW");
  expect(pickLanguage("English")).toBe("en");
  expect(pickLanguage("fr")).toBe("en");
});

test("the zh-TW table never uses the words Q refused", () => {
  const text = Object.values(STRINGS["zh-TW"]).join(" ");
  expect(text).not.toContain("測繪");
  expect(text).not.toContain("打卡");
});
