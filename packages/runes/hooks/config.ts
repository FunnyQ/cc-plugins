export const RUNES = [
  "clawd",
  "transcript",
  "prompt",
  "reply",
  "bash",
  "read",
  "edit",
  "write",
  "agent",
  "skill",
  "peer",
  "fold",
  "minimap",
  "teacher",
  "explain",
] as const;
export type Rune = (typeof RUNES)[number];
export type Side = "left" | "right";
export const THEMES = [
  "picture-book",
  "blueprint",
  "lab-notebook",
  "editorial",
  "card-table",
  "guide-map",
] as const;
const THEME_SETTINGS = ["auto", "random", ...THEMES] as const;
export type Theme = (typeof THEMES)[number];

type Config = {
  enabled: Record<Rune, boolean>;
  prompt: { color: string; icon: string; side: Side; fold_lines: number };
  reply: { color: string; icon: string; side: Side; editor: string };
  bash: {
    color: string;
    error_color: string;
    icon: string;
    output_icon: string;
    side: Side;
    fold_lines: number;
    jev: boolean;
  };
  read: { color: string; error_color: string; icon: string; side: Side };
  edit: {
    color: string;
    error_color: string;
    icon: string;
    side: Side;
    fold_lines: number;
  };
  write: {
    color: string;
    error_color: string;
    icon: string;
    replace_icon: string;
    side: Side;
    fold_lines: number;
  };
  agent: { color: string; error_color: string; icon: string; side: Side };
  skill: { color: string; error_color: string; icon: string; side: Side };
  repl: { color: string; icon: string };
  peer: { color: string; icon: string; side: Side; fold_lines: number };
  fold: { keep: string; min_calls: number };
  bubble: { bar_left: string; bar_right: string };
  glow: { style: string };
  minimap: { bar_rows: number; gap: number; marker_color: string };
  teacher: { notice_ms: number };
  explain: { theme: (typeof THEME_SETTINGS)[number] };
};

export const DEFAULTS: Config = {
  enabled: Object.fromEntries(RUNES.map((r) => [r, r !== "minimap"])) as Record<
    Rune,
    boolean
  >,
  // nf-md icon U+F064C, needs a Nerd Font
  prompt: { color: "#1b5ea6", icon: "\u{F064C}", side: "right", fold_lines: 6 },
  // nf-cod icon U+EC82, needs a Nerd Font
  reply: { color: "#d97757", icon: "\u{EC82}", side: "left", editor: "auto" },
  // nf-oct-terminal icon U+F489, needs a Nerd Font
  bash: {
    color: "#5f8f6a",
    error_color: "#c94f4f",
    icon: "\u{F489}",
    // nf-cod icon U+EF11
    output_icon: "\u{EF11}",
    side: "left",
    fold_lines: 8,
    // needs TYPESAFE_API_KEY; without one the output is drawn as it was before Jev
    jev: true,
  },
  // nf-md-file_document U+F0219, needs a Nerd Font
  read: {
    color: "#6b8fb3",
    error_color: "#c94f4f",
    icon: "\u{F0219}",
    side: "left",
  },
  // nf-md-pencil U+F03EB, needs a Nerd Font
  edit: {
    color: "#b8954a",
    error_color: "#c94f4f",
    icon: "\u{F03EB}",
    side: "left",
    fold_lines: 12,
  },
  // nf-md-file_plus U+F0752, needs a Nerd Font
  write: {
    color: "#4f9a94",
    error_color: "#c94f4f",
    icon: "\u{F0752}",
    // nf-md-file_edit U+F11E7, for a Write over an existing file
    replace_icon: "\u{F11E7}",
    side: "left",
    fold_lines: 12,
  },
  // nf-md-robot_outline U+F167A, needs a Nerd Font; peer's filled robot draws the hand-back
  agent: {
    color: "#7f8fd1",
    error_color: "#c94f4f",
    icon: "\u{F167A}",
    side: "left",
  },
  // nf-md-arm_flex U+F0FD7, needs a Nerd Font
  skill: {
    color: "#d4a72c",
    error_color: "#c94f4f",
    icon: "\u{F0FD7}",
    side: "left",
  },
  // nf-md U+F0BC2, needs a Nerd Font; code mode's REPL title and its calls' guide in the fold
  repl: { color: "#c678dd", icon: "\u{F0BC2}" },
  // nf-md-robot U+F06A9, needs a Nerd Font
  peer: { color: "#9b7fd1", icon: "\u{F06A9}", side: "left", fold_lines: 8 },
  fold: { keep: "", min_calls: 1 },
  bubble: { bar_left: "\u{2590}", bar_right: "\u{258B}" },
  glow: { style: "dark" },
  minimap: { bar_rows: 3, gap: 2, marker_color: "#ff8c00" },
  teacher: { notice_ms: 3000 },
  explain: { theme: "auto" },
};

export const configPath = (home: string) =>
  `${home}/.config/q-lab/cc-plugins/runes/config.yaml`;

export const config: Config = { ...DEFAULTS };

const PRIVACY =
  "# auto asks TypeSafe's Jev to pick one from the page's (secret-masked) title and section headings, never its prose; needs TYPESAFE_API_KEY, and without one the explaining fork picks";

export const TEMPLATE = (
  enabled: Config["enabled"],
) => `# runes — edits apply at the next session start, or right away after any /runes
# a commented field uses its default; uncomment it to change it
clawd:
  enabled: ${enabled.clawd}
transcript:
  enabled: ${enabled.transcript}    # the bubbles below need it
  prompt:
    enabled: ${enabled.prompt}    # the person's bubble
    # color: "${DEFAULTS.prompt.color}"
    # icon: "\\U000F064C"   # Nerd Font glyph
    # side: ${DEFAULTS.prompt.side}          # left | right
    # fold_lines: ${DEFAULTS.prompt.fold_lines}
  reply:
    enabled: ${enabled.reply}    # Claude's bubble
    # color: "${DEFAULTS.reply.color}"
    # icon: "\\uEC82"       # Nerd Font glyph
    # side: ${DEFAULTS.reply.side}
    # editor: ${DEFAULTS.reply.editor}          # opens the raw button's reply inside Herdr, herdr-app or rex: auto tries nvim -R, vim -R, then $EDITOR; any other command runs as written, e.g. "nano -v"
  bash:
    enabled: ${enabled.bash}    # Bash calls and their output
    # color: "${DEFAULTS.bash.color}"
    # error_color: "${DEFAULTS.bash.error_color}"
    # icon: "\\uF489"       # Nerd Font glyph
    # output_icon: "\\uEF11"   # Nerd Font glyph
    # side: ${DEFAULTS.bash.side}
    # fold_lines: ${DEFAULTS.bash.fold_lines}
    # jev: ${DEFAULTS.bash.jev}            # ask TypeSafe's Jev whether output the sniffer cannot place goes through glow; needs TYPESAFE_API_KEY, and sends the (secret-masked) command and the head of its output unless the command looks risky
  read:
    enabled: ${enabled.read}    # Read calls
    # color: "${DEFAULTS.read.color}"
    # error_color: "${DEFAULTS.read.error_color}"
    # icon: "\\U000F0219"   # Nerd Font glyph
    # side: ${DEFAULTS.read.side}
  edit:
    enabled: ${enabled.edit}    # Edit and Write calls, as a diff
    # color: "${DEFAULTS.edit.color}"
    # error_color: "${DEFAULTS.edit.error_color}"
    # icon: "\\U000F03EB"   # Nerd Font glyph
    # side: ${DEFAULTS.edit.side}
    # fold_lines: ${DEFAULTS.edit.fold_lines}
  write:
    enabled: ${enabled.write}    # Write calls: a new file's head, a replaced one as a diff; both fold past fold_lines
    # color: "${DEFAULTS.write.color}"
    # error_color: "${DEFAULTS.write.error_color}"
    # icon: "\\U000F0752"   # Nerd Font glyph, a new file
    # replace_icon: "\\U000F11E7"   # Nerd Font glyph, a replaced file
    # side: ${DEFAULTS.write.side}
    # fold_lines: ${DEFAULTS.write.fold_lines}
  agent:
    enabled: ${enabled.agent}    # Agent calls: the task, its totals, and its prompt and report folded
    # color: "${DEFAULTS.agent.color}"
    # error_color: "${DEFAULTS.agent.error_color}"
    # icon: "\\U000F167A"   # Nerd Font glyph
    # side: ${DEFAULTS.agent.side}
  skill:
    enabled: ${enabled.skill}    # Skill calls: the skill, its args, and a forked run's result folded
    # color: "${DEFAULTS.skill.color}"
    # error_color: "${DEFAULTS.skill.error_color}"
    # icon: "\\U000F0FD7"   # Nerd Font glyph
    # side: ${DEFAULTS.skill.side}
  repl:
    # code mode's REPL title in the fold, and the guide its calls hang off
    # color: "${DEFAULTS.repl.color}"
    # icon: "\\U000F0BC2"   # Nerd Font glyph
  peer:
    enabled: ${enabled.peer}    # subagents' and other sessions' messages
    # color: "${DEFAULTS.peer.color}"
    # icon: "\\U000F06A9"   # Nerd Font glyph
    # side: ${DEFAULTS.peer.side}
    # fold_lines: ${DEFAULTS.peer.fold_lines}
  fold:
    enabled: ${enabled.fold}    # a run of finished calls between two replies folds to one summary row; press it to unfold
    # keep: "${DEFAULTS.fold.keep}"    # tools left drawn, comma-separated; "" folds every tool
    # min_calls: ${DEFAULTS.fold.min_calls}         # a finished run with fewer foldable calls is drawn as its cards
  bubble:
    # bar_left: "${DEFAULTS.bubble.bar_left}"     # a left bubble's bar, right-aligned to touch its frame; "\\U0001FB89" is thinner where your font has it
    # bar_right: "${DEFAULTS.bubble.bar_right}"    # a right bubble's bar
  glow:
    # style: ${DEFAULTS.glow.style}          # glow -s: dark | light | a style file path
minimap:
  enabled: ${enabled.minimap}    # the whole transcript as coloured bars left of Clawd; click the line under a bar to jump there
  # bar_rows: ${DEFAULTS.minimap.bar_rows}          # how many blocks tall the bars are
  # gap: ${DEFAULTS.minimap.gap}               # columns kept clear between the map and Clawd
  # marker_color: "${DEFAULTS.minimap.marker_color}"   # the mark for where you are
teacher:
  enabled: ${enabled.teacher}    # the English teacher: a better phrasing under an English prompt that could read better; needs TYPESAFE_API_KEY, sends each (secret-masked) English-looking prompt to TypeSafe's Jev, and asks sonnet for the rewrite
  # with it on and TYPESAFE_API_KEY set, every asked prompt is logged (secret-masked) to ~/.local/share/q-lab/runes/teacher/lessons.db, kept until you trash the file
  # notice_ms: ${DEFAULTS.teacher.notice_ms}      # how long the band's notice of the latest lesson stays, in milliseconds; 0 keeps it until the next prompt
explain:
  enabled: ${enabled.explain} # the [Explain plz!] button under Clawd; a press forks this session to explain it, ELI5
  # theme: ${DEFAULTS.explain.theme}   # ${THEME_SETTINGS.join(" | ")}
  ${PRIVACY}
`;

const TOP = ["clawd", "transcript", "minimap", "teacher", "explain"] as const;
const UNDER = [
  "prompt",
  "reply",
  "bash",
  "read",
  "edit",
  "write",
  "agent",
  "skill",
  "repl",
  "peer",
  "fold",
  "bubble",
  "glow",
] as const;
type Section = Rune | "glow" | "repl" | "bubble";
const pathOf = (s: Section): string[] =>
  (UNDER as readonly string[]).includes(s) ? ["transcript", s] : [s];

// bun's YAML parser runs in a child, since a mod has no Bun global; an empty file parses to null
export const PARSE = [
  "bun",
  "-e",
  "process.stdout.write(JSON.stringify(Bun.YAML.parse(await Bun.stdin.text()) ?? null))",
];

const isMap = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

type Check = (v: unknown) => boolean;
const isBool: Check = (v) => typeof v === "boolean";
const isColor: Check = (v) =>
  typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const isText: Check = (v) => typeof v === "string" && v.length > 0;
const isSide: Check = (v) => v === "left" || v === "right";
const isCount: Check = (v) => Number.isInteger(v) && (v as number) > 0;
const isWhole: Check = (v) => Number.isInteger(v) && (v as number) >= 0;
const isList: Check = (v) => typeof v === "string";
const isTheme: Check = (v) =>
  (THEME_SETTINGS as readonly unknown[]).includes(v);

const RULES: {
  [S in Exclude<keyof Config, "enabled">]: {
    [F in keyof Config[S]]: [Check, string];
  };
} = {
  prompt: {
    color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    fold_lines: [isCount, "a whole number above 0"],
  },
  reply: {
    color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    editor: [isText, "auto | a command"],
  },
  bash: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    output_icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    fold_lines: [isCount, "a whole number above 0"],
    jev: [isBool, "true | false"],
  },
  read: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
  },
  edit: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    fold_lines: [isCount, "a whole number above 0"],
  },
  write: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    replace_icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    fold_lines: [isCount, "a whole number above 0"],
  },
  agent: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
  },
  skill: {
    color: [isColor, "#rrggbb"],
    error_color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
  },
  repl: {
    color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
  },
  peer: {
    color: [isColor, "#rrggbb"],
    icon: [isText, "a glyph"],
    side: [isSide, "left | right"],
    fold_lines: [isCount, "a whole number above 0"],
  },
  fold: {
    keep: [isList, "tool names, comma-separated"],
    min_calls: [isCount, "a whole number above 0"],
  },
  bubble: {
    bar_left: [isText, "a glyph"],
    bar_right: [isText, "a glyph"],
  },
  glow: { style: [isText, "dark | light | a style file path"] },
  minimap: {
    bar_rows: [isCount, "a whole number above 0"],
    gap: [isCount, "a whole number above 0"],
    marker_color: [isColor, "#rrggbb"],
  },
  teacher: { notice_ms: [isWhole, "a whole number, 0 or above"] },
  explain: { theme: [isTheme, THEME_SETTINGS.join(" | ")] },
};

// where a section's fields are read from and the name a problem gives it: under transcript, or where 0.5.0 kept it,
// at the top level; a nested section, even a bare one, is the one read
const sectionOf = (
  raw: Record<string, unknown>,
  s: Section,
): [string, unknown] => {
  const path = pathOf(s);
  if (path.length === 1) return [s, raw[s]];
  const t = raw.transcript;
  return isMap(t) && s in t ? [path.join("."), t[s]] : [s, raw[s]];
};

export const normalize = (
  raw: unknown,
): { config: Config; problems: string[] } => {
  if (raw === null || raw === undefined)
    return { config: DEFAULTS, problems: [] };
  if (!isMap(raw))
    return { config: DEFAULTS, problems: ["the file is not a mapping"] };
  const problems: string[] = [];
  const out: Record<string, Record<string, unknown>> = {};
  for (const [section, fields] of Object.entries(RULES)) {
    const [name, found] = sectionOf(raw, section as Section);
    const given = isMap(found) ? found : {};
    // a section holding only comments parses to null
    if (found !== undefined && found !== null && !isMap(found))
      problems.push(`${name}: not a mapping`);
    out[section] = { ...DEFAULTS[section as keyof Config] };
    for (const [field, [check, want]] of Object.entries(
      fields as Record<string, [Check, string]>,
    )) {
      const v = given[field];
      if (v === undefined) continue;
      if (check(v)) out[section][field] = v;
      else problems.push(`${name}.${field}: ${JSON.stringify(v)} (${want})`);
    }
  }
  // the oldest files kept every switch in one top-level enabled: block; a section's own switch wins over it
  const legacy = isMap(raw.enabled) ? raw.enabled : {};
  const enabled = { ...DEFAULTS.enabled };
  for (const r of RUNES) {
    const [section, found] = sectionOf(raw, r);
    const own = isMap(found) ? found.enabled : undefined;
    const [v, name] =
      own !== undefined
        ? [own, `${section}.enabled`]
        : [legacy[r], `enabled.${r}`];
    if (v === undefined) continue;
    if (isBool(v)) enabled[r] = v as boolean;
    else problems.push(`${name}: ${JSON.stringify(v)} (true | false)`);
  }
  return { config: { ...out, enabled } as Config, problems };
};

const indentOf = (l: string) => l.length - l.trimStart().length;
const isNote = (l: string) => !l.trim() || l.trimStart().startsWith("#");

// a key's block: its header line, where the block ends (the next key at its indent or less), and the indent its keys sit at
type Block = {
  head: number;
  end: number;
  indent: number;
  inner: number;
  isOpen: boolean;
};

const blockAt = (lines: string[], head: number): Block => {
  const indent = indentOf(lines[head]!);
  let end = head + 1;
  while (
    end < lines.length &&
    (isNote(lines[end]!) || indentOf(lines[end]!) > indent)
  )
    end++;
  while (
    end > head + 1 &&
    isNote(lines[end - 1]!) &&
    (!lines[end - 1]!.trim() || indentOf(lines[end - 1]!) <= indent)
  )
    end--;
  const child = lines.slice(head + 1, end).find((l) => !isNote(l));
  return {
    head,
    end,
    indent,
    inner: child ? indentOf(child) : indent + 2,
    isOpen: /^\s*[\w-]+:\s*(#.*)?$/.test(lines[head]!),
  };
};

const locate = (lines: string[], path: string[]): Block | undefined => {
  let from = 0;
  let to = lines.length;
  let at = 0;
  let found: Block | undefined;
  for (const key of path) {
    const head = lines.findIndex(
      (l, i) =>
        i >= from &&
        i < to &&
        indentOf(l) === at &&
        !isNote(l) &&
        new RegExp(`^\\s*${key}\\s*:`).test(l),
    );
    if (head === -1) return undefined;
    found = blockAt(lines, head);
    if (!found.isOpen && key !== path.at(-1)) return undefined;
    [from, to, at] = [head + 1, found.end, found.inner];
  }
  return found;
};

const insertBlock = (
  lines: string[],
  parent: string[],
  key: string,
  block: string[],
): string[] => {
  const order: readonly string[] = parent.length ? UNDER : TOP;
  const later = order.slice(order.indexOf(key) + 1);
  const home = parent.length ? locate(lines, parent) : undefined;
  const [from, to, inner] = home
    ? [home.head + 1, home.end, home.inner]
    : [0, lines.length, 0];
  let at = lines.findIndex(
    (l, i) =>
      i >= from &&
      i < to &&
      indentOf(l) === inner &&
      later.some((k) => new RegExp(`^\\s*${k}\\s*:`).test(l)),
  );
  if (at === -1) at = to === lines.length && lines.at(-1) === "" ? to - 1 : to;
  const pad = " ".repeat(inner);
  return [
    ...lines.slice(0, at),
    ...block.map((l) => (l ? pad + l : l)),
    ...lines.slice(at),
  ];
};

const switchAt = (lines: string[], b: Block) =>
  lines.findIndex(
    (l, i) =>
      i > b.head &&
      i < b.end &&
      indentOf(l) === b.inner &&
      /^\s*enabled\s*:/.test(l),
  );

export const setSwitch = (text: string, name: Rune, value: boolean): string => {
  let lines = text.split("\n");
  const path = pathOf(name);
  if (path.length === 2) {
    const parent = locate(lines, ["transcript"]);
    if (!parent)
      return insertBlock(lines, [], "transcript", [
        "transcript:",
        `  ${name}:`,
        `    enabled: ${value}`,
      ]).join("\n");
    if (!parent.isOpen) return text;
  }
  const b = locate(lines, path);
  if (!b)
    return insertBlock(lines, path.slice(0, -1), name, [
      `${name}:`,
      `  enabled: ${value}`,
    ]).join("\n");
  if (!b.isOpen) return text;
  const i = switchAt(lines, b);
  if (i !== -1) {
    lines[i] = lines[i]!.replace(
      /^(\s*enabled\s*:\s*)([^#]*?)(\s*#.*)?$/,
      `$1${value}$3`,
    );
    return lines.join("\n");
  }
  lines.splice(b.head + 1, 0, `${" ".repeat(b.inner)}enabled: ${value}`);
  return lines.join("\n");
};

export const isComplete = (raw: unknown): boolean => {
  if (!isMap(raw) || raw.enabled !== undefined) return false;
  if (UNDER.some((s) => raw[s] !== undefined)) return false;
  const t = raw.transcript;
  if (!isMap(t) || !("glow" in t)) return false;
  return RUNES.every((r) => {
    const found = sectionOf(raw, r)[1];
    return isMap(found) && found.enabled !== undefined;
  });
};

const templateBlock = (enabled: Config["enabled"], s: Section): string[] => {
  const lines = TEMPLATE(enabled).split("\n");
  const b = locate(lines, pathOf(s))!;
  return lines.slice(b.head, b.end).map((l) => l.slice(b.indent));
};

// moved by text, not rewritten from the parse, so a person's own values and comments survive each layout change
export const upgrade = (text: string, raw: unknown): string => {
  const given = raw === null || raw === undefined ? {} : raw;
  if (!isMap(given)) return text;
  const legacy = isMap(given.enabled) ? given.enabled : {};
  const carried = Object.fromEntries(
    RUNES.map((r) => [r, isBool(legacy[r]) ? legacy[r] : DEFAULTS.enabled[r]]),
  ) as Config["enabled"];
  let lines = text.split("\n");

  const old = locate(lines, ["enabled"]);
  if (old?.isOpen) lines.splice(old.head, old.end - old.head);

  if (!locate(lines, ["transcript"]))
    lines = insertBlock(
      lines,
      [],
      "transcript",
      templateBlock(carried, "transcript").slice(0, 2),
    );

  for (const s of UNDER) {
    const flat = locate(lines, [s]);
    if (!flat?.isOpen || locate(lines, ["transcript", s])) continue;
    const block = lines.slice(flat.head, flat.end);
    lines.splice(flat.head, flat.end - flat.head);
    lines = insertBlock(lines, ["transcript"], s, block);
  }

  for (const s of [...TOP, ...UNDER] as Section[]) {
    const path = pathOf(s);
    const b = locate(lines, path);
    if (!b) {
      const block = templateBlock(carried, s);
      lines = insertBlock(
        lines,
        path.slice(0, -1),
        s,
        s === "transcript" ? block.slice(0, 2) : block,
      );
    } else if (
      s !== "glow" &&
      s !== "repl" &&
      s !== "bubble" &&
      b.isOpen &&
      switchAt(lines, b) === -1
    ) {
      lines = setSwitch(lines.join("\n"), s, carried[s]).split("\n");
    }
  }

  const explain = locate(lines, ["explain"]);
  if (explain?.isOpen) {
    const options = THEME_SETTINGS.join(" | ");
    const at = lines.findIndex(
      (l, i) =>
        i > explain.head &&
        i < explain.end &&
        indentOf(l) === explain.inner &&
        /^\s*(#\s*)?theme\s*:/.test(l),
    );
    if (at === -1) {
      const after = switchAt(lines, explain);
      const pad = " ".repeat(explain.inner);
      lines.splice(
        after === -1 ? explain.head + 1 : after + 1,
        0,
        `${pad}# theme: ${DEFAULTS.explain.theme}   # ${options}`,
        `${pad}${PRIVACY}`,
      );
    } else {
      const privacy = lines.findIndex(
        (l, i) =>
          i > explain.head &&
          i < explain.end &&
          l.trim().startsWith("# auto asks TypeSafe's Jev"),
      );
      if (privacy === -1)
        lines.splice(at + 1, 0, `${" ".repeat(explain.inner)}${PRIVACY}`);
      lines[at] = lines[at]!.replace(
        /(#\s*)(auto\s*\|\s*)?random(\s*\|\s*[\w-]+)*\s*$/,
        `$1${options}`,
      ).replace(/^(\s*#\s*theme\s*:\s*)random\b/, "$1auto");
    }
  }
  return lines.join("\n");
};
