import { expect, test } from "claude-code/testing";

import {
  DEFAULTS,
  isComplete,
  normalize,
  RUNES,
  setSwitch,
  TEMPLATE,
  upgrade,
} from "./config";

const CURRENT = () => ({
  clawd: { enabled: true },
  transcript: {
    enabled: true,
    prompt: { enabled: true },
    reply: { enabled: true },
    bash: { enabled: true },
    read: { enabled: true },
    edit: { enabled: true },
    write: { enabled: true },
    agent: { enabled: true },
    skill: { enabled: true },
    peer: { enabled: true },
    fold: { enabled: true },
    glow: null,
  },
  minimap: { enabled: true },
  teacher: { enabled: true },
  explain: { enabled: true },
});

test("normalize fills every missing field from the defaults", () => {
  expect(normalize(null)).toEqual({ config: DEFAULTS, problems: [] });
  const { config, problems } = normalize({
    transcript: { prompt: { side: "left" } },
  });
  expect(config.prompt).toEqual({ ...DEFAULTS.prompt, side: "left" });
  expect(config.reply).toEqual(DEFAULTS.reply);
  expect(problems).toEqual([]);
});

test("reply.editor defaults to auto and takes any command", () => {
  expect(DEFAULTS.reply.editor).toBe("auto");
  expect(
    normalize({ transcript: { reply: { editor: "nano -v" } } }).config.reply
      .editor,
  ).toBe("nano -v");
  expect(
    normalize({ transcript: { reply: { editor: "" } } }).problems.length,
  ).toBe(1);
  expect(TEMPLATE(DEFAULTS.enabled)).toContain("# editor: auto");
});

test("teacher.notice_ms defaults to 3000, takes 0 to keep the notice, and refuses a negative or fractional one", () => {
  expect(DEFAULTS.teacher.notice_ms).toBe(3000);
  expect(
    normalize({ teacher: { notice_ms: 0 } }).config.teacher.notice_ms,
  ).toBe(0);
  for (const bad of [-1, 1.5, "3000"]) {
    const { config, problems } = normalize({ teacher: { notice_ms: bad } });
    expect(config.teacher.notice_ms).toBe(3000);
    expect(problems.join("\n")).toContain("teacher.notice_ms");
  }
  expect(TEMPLATE(DEFAULTS.enabled)).toContain("# notice_ms: 3000");
});

test("normalize reads each switch and field under transcript, and drops only an invalid one", () => {
  const { config, problems } = normalize({
    clawd: { enabled: "off" },
    transcript: {
      enabled: false,
      prompt: { enabled: false, color: "blue", side: "middle", fold_lines: 3 },
      glow: { style: 7 },
    },
  });
  // YAML 1.2 reads off as a string, so it must not count as false
  expect(config.enabled.clawd).toBe(true);
  expect(config.enabled.transcript).toBe(false);
  expect(config.enabled.prompt).toBe(false);
  expect(config.prompt.color).toBe(DEFAULTS.prompt.color);
  expect(config.prompt.side).toBe("right");
  expect(config.prompt.fold_lines).toBe(3);
  expect(config.glow.style).toBe("dark");
  expect(problems.join("\n")).toContain("clawd.enabled");
  expect(problems.join("\n")).toContain("transcript.prompt.color");
  expect(problems.join("\n")).toContain("transcript.prompt.side");
  expect(problems.join("\n")).toContain("transcript.glow.style");
  expect(problems).toHaveLength(4);
});

test("normalize still reads both older layouts, the nested one winning", () => {
  const { config, problems } = normalize({
    enabled: { clawd: false, bash: false, reply: false },
    bash: { enabled: true, side: "right" },
    reply: { side: "right" },
    transcript: { reply: { enabled: true } },
  });
  expect(config.enabled.clawd).toBe(false);
  expect(config.enabled.bash).toBe(true);
  expect(config.bash.side).toBe("right");
  expect(config.enabled.reply).toBe(true);
  expect(config.reply.side).toBe(DEFAULTS.reply.side);
  expect(problems).toEqual([]);
});

test("normalize refuses a file that is not a mapping", () => {
  const { config, problems } = normalize(["a"]);
  expect(config).toEqual(DEFAULTS);
  expect(problems).toHaveLength(1);
});

test("TEMPLATE nests the bubbles and glow under transcript, setting only the switches", () => {
  const text = TEMPLATE({ ...DEFAULTS.enabled, clawd: false, bash: false });
  expect(text).toContain("clawd:\n  enabled: false\n");
  expect(text).toContain("transcript:\n  enabled: true");
  expect(text).toContain("  prompt:\n    enabled: true");
  expect(text).toContain("  bash:\n    enabled: false");
  expect(text).toContain("  glow:\n    # style: dark");
  expect(text).toContain('    # color: "#5f8f6a"');
  const set = text.split("\n").filter((l) => /^\s+\w+:\s*\S/.test(l));
  expect(set.every((l) => /^\s+enabled:/.test(l))).toBe(true);
  expect(text).not.toMatch(/^(enabled|prompt|reply|bash|peer|glow):/m);
});

test("setSwitch edits only the switch's own line, top-level or nested, keeping its comment", () => {
  const text = TEMPLATE(DEFAULTS.enabled);
  const out = setSwitch(text, "prompt", false);
  expect(out).toContain(
    "  prompt:\n    enabled: false    # the person's bubble",
  );
  expect(
    out.split("\n").filter((l, i) => l !== text.split("\n")[i]),
  ).toHaveLength(1);
  expect(setSwitch(text, "transcript", false)).toContain(
    "transcript:\n  enabled: false",
  );
  expect(setSwitch(text, "transcript", false)).toContain(
    "  prompt:\n    enabled: true",
  );
});

test("setSwitch opens a section without a switch with one", () => {
  expect(
    setSwitch("transcript:\n  bash:\n    side: right\n", "bash", false),
  ).toBe("transcript:\n  bash:\n    enabled: false\n    side: right\n");
});

test("setSwitch adds a missing section in the template's order, and transcript when it is missing too", () => {
  expect(
    setSwitch(
      "transcript:\n  enabled: true\n  prompt:\n    enabled: true\n  bash:\n    side: right\n",
      "reply",
      false,
    ),
  ).toBe(
    "transcript:\n  enabled: true\n  prompt:\n    enabled: true\n  reply:\n    enabled: false\n  bash:\n    side: right\n",
  );
  expect(setSwitch("clawd:\n  enabled: true\n", "peer", false)).toBe(
    "clawd:\n  enabled: true\ntranscript:\n  peer:\n    enabled: false\n",
  );
});

test("setSwitch leaves a flow mapping alone, so the read-back refuses it", () => {
  const text = "transcript: { prompt: { enabled: true } }\n";
  expect(setSwitch(text, "prompt", false)).toBe(text);
});

test("upgrade nests 0.5.0's flat sections under transcript, every line and comment moving with them", () => {
  const old = [
    "# mine",
    "clawd:",
    "  enabled: true",
    "transcript:",
    "  enabled: true    # every bubble below needs it",
    "prompt:",
    "  enabled: false",
    "  side: left   # I like it here",
    "glow:",
    "  style: light",
    "bash:",
    "  enabled: true",
    "",
  ].join("\n");
  const raw = {
    clawd: { enabled: true },
    transcript: { enabled: true },
    prompt: { enabled: false, side: "left" },
    glow: { style: "light" },
    bash: { enabled: true },
  };
  const out = upgrade(old, raw);
  expect(out).not.toMatch(/^(prompt|reply|bash|peer|glow):/m);
  expect(out).toContain("# mine\n");
  expect(out).toContain(
    "  prompt:\n    enabled: false\n    side: left   # I like it here\n",
  );
  expect(out).toContain("  glow:\n    style: light\n");
  expect(out).toContain("  reply:\n    enabled: true");
  expect(out).toContain("  peer:\n    enabled: true");
  const order = ["  prompt:", "  reply:", "  bash:", "  peer:", "  glow:"].map(
    (s) => out.indexOf(`\n${s}\n`),
  );
  expect(order.every((i) => i > out.indexOf("\ntranscript:"))).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

test("upgrade moves the oldest top-level enabled block into the nested sections", () => {
  const old = "enabled:\n  clawd: false\n  bash: false\n";
  const out = upgrade(old, { enabled: { clawd: false, bash: false } });
  expect(out).not.toMatch(/^enabled:/m);
  expect(out).toContain("clawd:\n  enabled: false\n");
  expect(out).toContain("  bash:\n    enabled: false    # Bash calls");
  expect(out).toContain("transcript:\n  enabled: true");
  expect(out).toContain(
    '  bash:\n    enabled: false    # Bash calls and their output\n    # color: "#5f8f6a"\n',
  );
  expect(out).toContain("  glow:\n    # style: dark");
});

test("upgrade leaves a current file alone, and isComplete tells current from older", () => {
  const full = TEMPLATE(DEFAULTS.enabled);
  expect(upgrade(full, CURRENT())).toBe(full);
  expect(isComplete(CURRENT())).toBe(true);
  expect(isComplete({ ...CURRENT(), enabled: { clawd: true } })).toBe(false);
  expect(isComplete({ ...CURRENT(), bash: { enabled: true } })).toBe(false);
  const bare = CURRENT();
  bare.transcript.bash = null as never;
  expect(isComplete(bare)).toBe(false);
});

test("a section left empty gets its switch back, and never throws", () => {
  const raw = CURRENT() as Record<string, unknown>;
  raw.clawd = null;
  expect(isComplete(raw)).toBe(false);
  const text = TEMPLATE(DEFAULTS.enabled).replace(
    "clawd:\n  enabled: true\n",
    "clawd:\n",
  );
  expect(upgrade(text, raw)).toContain("clawd:\n  enabled: true\n");
});

test("upgrade gives an explain block written before themes its theme line, under the switch", () => {
  const full = TEMPLATE(DEFAULTS.enabled);
  const lines = full.split("\n");
  const at = lines.findIndex((l) => l.includes("# theme:"));
  const old = lines.filter((_, i) => i !== at && i !== at + 1).join("\n");
  expect(lines[at + 1]).toContain("# auto asks TypeSafe's Jev");
  expect(upgrade(old, CURRENT())).toBe(full);
});

test("upgrade refreshes a stale theme list and keeps the chosen theme", () => {
  const list =
    "auto | random | picture-book | blueprint | lab-notebook | editorial | card-table | guide-map";
  const full = TEMPLATE(DEFAULTS.enabled);
  expect(upgrade(full, CURRENT())).toBe(full);
  const stale = full.replace(list, "random | picture-book | blueprint");
  expect(upgrade(stale, CURRENT())).toBe(full);
  const older = full.replace(
    `  # theme: auto   # ${list}`,
    "  # theme: random   # random | picture-book | blueprint",
  );
  expect(upgrade(older, CURRENT())).toBe(full);
  const chosen = full.replace("  # theme: auto   #", "  theme: random   #");
  expect(
    upgrade(chosen.replace(list, "random | picture-book"), CURRENT()),
  ).toBe(chosen);
  const named = full.replace("  # theme: auto   #", "  theme: blueprint   #");
  expect(upgrade(named.replace(list, "random"), CURRENT())).toBe(named);
});

test("upgrade adds the privacy line under a theme line that lacks it, once", () => {
  const full = TEMPLATE(DEFAULTS.enabled);
  const lines = full.split("\n");
  const at = lines.findIndex((l) => l.includes("# theme:"));
  const bare = lines.filter((_, i) => i !== at + 1).join("\n");
  expect(upgrade(bare, CURRENT())).toBe(full);
  const named = bare.replace("  # theme: auto   #", "  theme: editorial   #");
  expect(upgrade(upgrade(named, CURRENT()), CURRENT())).toBe(
    full.replace("  # theme: auto   #", "  theme: editorial   #"),
  );
});

test("upgrade leaves a theme line with a note of its own alone", () => {
  const full = TEMPLATE(DEFAULTS.enabled);
  const own = full.replace(
    /  # theme: auto {3}# .*\n/,
    "  theme: editorial   # the newspaper one\n",
  );
  expect(upgrade(own, CURRENT())).toBe(own);
});

test("a section holding only comments reads as null, which is neither a problem nor incomplete", () => {
  expect(normalize(CURRENT()).problems).toEqual([]);
  expect(normalize(CURRENT()).config.glow).toEqual(DEFAULTS.glow);
  expect(RUNES.every((r) => normalize(CURRENT()).config.enabled[r])).toBe(true);
});

test("every rune starts on but the minimap, which re-reads the transcript every 3s, and its section sits at the top level", () => {
  for (const r of RUNES) expect(DEFAULTS.enabled[r]).toBe(r !== "minimap");
  expect(TEMPLATE(DEFAULTS.enabled)).toContain("\nminimap:\n  enabled: false");
});

test("the minimap's look is read from its own section, each invalid field falling back alone", () => {
  const { config, problems } = normalize({
    minimap: { enabled: true, bar_rows: 4, gap: 0, marker_color: "#112233" },
  });
  expect(config.minimap).toEqual({
    bar_rows: 4,
    gap: 2,
    marker_color: "#112233",
  });
  expect(config.enabled.minimap).toBe(true);
  expect(problems.join("\n")).toContain("minimap.gap");
  expect(normalize(null).config.minimap).toEqual({
    bar_rows: 3,
    gap: 2,
    marker_color: "#ff8c00",
  });
});

test("TEMPLATE lists the minimap's fields commented, so a changed default reaches every file", () => {
  const text = TEMPLATE(DEFAULTS.enabled);
  expect(text).toContain("\n  # bar_rows: 3");
  expect(text).toContain("\n  # gap: 2");
  expect(text).toContain('\n  # marker_color: "#ff8c00"');
});

test("bash.jev is on by default, is read as a switch, and an invalid value falls back alone", () => {
  expect(DEFAULTS.bash.jev).toBe(true);
  expect(
    normalize({ transcript: { bash: { jev: false } } }).config.bash.jev,
  ).toBe(false);
  const { config, problems } = normalize({
    transcript: { bash: { jev: "off", fold_lines: 4 } },
  });
  expect(config.bash.jev).toBe(true);
  expect(config.bash.fold_lines).toBe(4);
  expect(problems.join("\n")).toContain("transcript.bash.jev");
  expect(TEMPLATE(DEFAULTS.enabled)).toContain("\n    # jev: true");
});

test("TEMPLATE writes a switch for every rune, so setSwitch edits a line rather than adding a section", () => {
  const t = TEMPLATE(DEFAULTS.enabled);
  for (const r of RUNES) {
    const out = setSwitch(t, r, !DEFAULTS.enabled[r]);
    expect(out).not.toBe(t);
    expect(out.split("\n")).toHaveLength(t.split("\n").length);
  }
});

test("setSwitch restores a removed top-level section to its place in the template", () => {
  const t = TEMPLATE(DEFAULTS.enabled).split("\n");
  const keys = (lines: string[]) => lines.filter((l) => /^\w+:/.test(l));
  for (const top of keys(t)) {
    const from = t.indexOf(top);
    const next = t.findIndex((l, i) => i > from && /^\w+:/.test(l));
    const without = [
      ...t.slice(0, from),
      ...(next === -1 ? [""] : t.slice(next)),
    ];
    const out = setSwitch(
      without.join("\n"),
      top.slice(0, -1) as never,
      true,
    ).split("\n");
    expect(keys(out)).toEqual(keys(t));
  }
});

test("a block ends before a trailing blank or a comment no deeper than its header, and keeps a deeper one", () => {
  expect(
    setSwitch(
      "transcript:\n  prompt:\n    enabled: true\n\n# next\nminimap:\n",
      "peer",
      false,
    ),
  ).toBe(
    "transcript:\n  prompt:\n    enabled: true\n  peer:\n    enabled: false\n\n# next\nminimap:\n",
  );
  expect(
    setSwitch(
      "transcript:\n  prompt:\n    enabled: true\n  # note\n\nminimap:\n",
      "peer",
      false,
    ),
  ).toBe(
    "transcript:\n  prompt:\n    enabled: true\n  # note\n  peer:\n    enabled: false\n\nminimap:\n",
  );
});

test("explain is on by default and its switch sits at the top level after teacher", () => {
  expect(DEFAULTS.enabled.explain).toBe(true);
  const t = TEMPLATE(DEFAULTS.enabled);
  expect(t).toContain("\nexplain:\n  enabled: true");
  expect(t.indexOf("\nexplain:")).toBeGreaterThan(t.indexOf("\nteacher:"));
});

test("explain.theme defaults to auto, takes random or a theme name, and an invalid one falls back alone", () => {
  expect(DEFAULTS.explain.theme).toBe("auto");
  expect(normalize({ explain: { theme: "random" } }).config.explain.theme).toBe(
    "random",
  );
  expect(
    normalize({ explain: { theme: "blueprint" } }).config.explain.theme,
  ).toBe("blueprint");
  const { config, problems } = normalize({
    explain: { enabled: false, theme: "neon" },
  });
  expect(config.explain.theme).toBe("auto");
  expect(config.enabled.explain).toBe(false);
  expect(problems).toEqual([
    'explain.theme: "neon" (auto | random | picture-book | blueprint | lab-notebook | editorial | card-table | guide-map)',
  ]);
  expect(TEMPLATE(DEFAULTS.enabled)).toContain(
    "\n  # theme: auto   # auto | random | picture-book | blueprint | lab-notebook | editorial | card-table | guide-map\n  # auto asks TypeSafe's Jev",
  );
});

test("the explain template line names the button", () => {
  expect(TEMPLATE(DEFAULTS.enabled)).toContain(
    "# the [Explain plz!] button under Clawd",
  );
});

test("/runes explain off reads back as off", () => {
  const before = TEMPLATE(DEFAULTS.enabled).split("\n");
  const after = setSwitch(TEMPLATE(DEFAULTS.enabled), "explain", false).split(
    "\n",
  );
  expect(after).toHaveLength(before.length);
  const changed = after.filter((l, i) => l !== before[i]);
  expect(changed).toHaveLength(1);
  expect(changed[0]).toMatch(/^  enabled: false #/);
  expect(after[after.indexOf(changed[0]!) - 1]).toBe("explain:");
  const enabled = Object.fromEntries(
    RUNES.map((r) => [r, r !== "explain" && DEFAULTS.enabled[r]]),
  );
  expect(TEMPLATE(enabled as typeof DEFAULTS.enabled).split("\n")).toEqual(
    after,
  );
});

test("bubble bars default to Block Elements glyphs, read from transcript.bubble, an invalid one falling back alone", () => {
  expect(DEFAULTS.bubble).toEqual({
    bar_left: "\u{2590}",
    bar_right: "\u{258B}",
  });
  const { config, problems } = normalize({
    transcript: { bubble: { bar_left: "\u{1FB89}", bar_right: "" } },
  });
  expect(config.bubble).toEqual({
    bar_left: "\u{1FB89}",
    bar_right: "\u{258B}",
  });
  expect(problems.join("\n")).toContain("transcript.bubble.bar_right");
  const text = TEMPLATE(DEFAULTS.enabled);
  expect(text).toContain('# bar_left: "\u{2590}"');
  expect(text).toContain('# bar_right: "\u{258B}"');
});

test("upgrade adds the bubble block to a file written before it, with no switch", () => {
  const full = TEMPLATE(DEFAULTS.enabled);
  const lines = full.split("\n");
  const at = lines.findIndex((l) => l === "  bubble:");
  const end = lines.findIndex((l, i) => i > at && l === "  glow:");
  const old = [...lines.slice(0, at), ...lines.slice(end)].join("\n");
  expect(upgrade(old, CURRENT())).toBe(full);
});
