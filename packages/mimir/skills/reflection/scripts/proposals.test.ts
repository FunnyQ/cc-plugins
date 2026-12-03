import { expect, test } from "bun:test";
import { parseDecisions, parseProposals, parseResults } from "./proposals";

const keep = {
  id: "k1",
  group: "keep",
  summary: "Push only after the handback",
  quote: "git push ran before the commits existed",
  kind: "mechanical",
  writes: [
    { path: ".reflection/notes/agent-spawns.md", action: "create", text: "A" },
    { path: "CLAUDE.md", action: "append", text: "B" },
  ],
};
const del = {
  id: "d1",
  group: "delete",
  summary: "Stale line",
  quote: "Run cockpit atlas statusline",
  reason: "stale",
  writes: [{ path: "CLAUDE.md", action: "delete-line", text: "Run it." }],
};
const drop = {
  id: "x1",
  group: "drop",
  summary: "Flaky runner",
  quote: "q",
  reason: "gate 2",
  writes: [],
};
const base = (items: unknown[], extra = {}) => ({
  mode: "session",
  source: "3f9a21c0",
  repo: "/r",
  language: "zh-TW",
  items,
  ...extra,
});
const ok = (raw: unknown) => {
  const r = parseProposals(raw);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const err = (raw: unknown) => {
  const r = parseProposals(raw);
  if (r.ok) throw new Error("expected an error");
  return r.error;
};

test("fills decidable, editable and the starting state per group", () => {
  const p = ok(
    base([keep, del, drop, { ...drop, id: "x2", writes: keep.writes }]),
  );
  const by = Object.fromEntries(p.items.map((i) => [i.id, i]));
  expect([by.k1.decidable, by.k1.editable, by.k1.initial]).toEqual([
    true,
    true,
    "undecided",
  ]);
  expect([by.d1.decidable, by.d1.editable, by.d1.initial]).toEqual([
    true,
    false,
    "undecided",
  ]);
  expect([by.x1.decidable, by.x1.initial]).toEqual([false, "none"]);
  expect([by.x2.decidable, by.x2.editable, by.x2.initial]).toEqual([
    true,
    true,
    "rejected",
  ]);
});

test("a missed item is decidable only with a write", () => {
  const m = {
    id: "m1",
    group: "missed",
    summary: "s",
    quote: "q",
    reason: "r",
    writes: [],
  };
  const p = ok(
    base([
      m,
      { ...m, id: "m2", writes: [{ path: "a", action: "append", text: "t" }] },
    ]),
  );
  expect(p.items.map((i) => i.decidable)).toEqual([false, true]);
});

test("refuses duplicate ids, keep without writes, and audit items outside Delete", () => {
  expect(err(base([keep, keep]))).toContain("duplicate id");
  expect(err(base([{ ...keep, writes: [] }]))).toContain(
    "needs at least one write",
  );
  expect(err(base([keep], { mode: "audit" }))).toContain("audit");
  expect(
    err(base([{ ...keep, writes: [{ path: "a", action: "move", text: "" }] }])),
  ).toContain("action");
  expect(err(base([keep], { language: "" }))).toContain("language");
});

test("a whole-file deletion carries no text", () => {
  const p = ok(
    base(
      [
        {
          ...del,
          writes: [
            { path: "scripts/check-links.ts", action: "delete-file", text: "" },
          ],
        },
      ],
      { mode: "audit" },
    ),
  );
  expect(p.items[0].writes[0].action).toBe("delete-file");
});

test("a pair must point both ways", () => {
  expect(
    ok(
      base([
        { ...keep, pairWith: "d1" },
        { ...del, pairWith: "k1" },
      ]),
    ).items[0].pairWith,
  ).toBe("d1");
  expect(err(base([{ ...keep, pairWith: "d1" }, del]))).toContain("pair");
  expect(err(base([{ ...keep, pairWith: "nope" }]))).toContain("pair");
});

const props = ok(
  base([
    keep,
    { ...del, pairWith: "k2" },
    { ...keep, id: "k2", pairWith: "d1" },
    drop,
  ]),
);
const dec = (raw: unknown) => parseDecisions(raw, props);

test("returns approved items with their final writes", () => {
  const r = dec({
    mode: "review",
    items: [
      { id: "k1", decision: "approve", writes: [{ index: 1, text: "B2" }] },
      { id: "d1", decision: "reject" },
      { id: "k2", decision: "reject" },
    ],
  });
  if (!r.ok) throw new Error(r.error);
  expect(r.value).toEqual({
    mode: "review",
    approved: [
      {
        id: "k1",
        writes: [
          {
            path: ".reflection/notes/agent-spawns.md",
            action: "create",
            text: "A",
            edited: false,
          },
          { path: "CLAUDE.md", action: "append", text: "B2", edited: true },
        ],
      },
    ],
    rejected: ["d1", "k2"],
  });
});

test("chat mode carries nothing else", () => {
  expect(dec({ mode: "chat" })).toEqual({ ok: true, value: { mode: "chat" } });
});

test("refuses undecided, unknown, split pairs and edits on a deletion", () => {
  const msg = (raw: unknown) => {
    const r = dec(raw);
    if (r.ok) throw new Error("expected an error");
    return r.error;
  };
  const all = [
    { id: "k1", decision: "approve" },
    { id: "d1", decision: "approve" },
    { id: "k2", decision: "approve" },
  ];
  expect(msg({ mode: "review", items: all.slice(0, 2) })).toContain(
    "undecided",
  );
  expect(
    msg({ mode: "review", items: [...all, { id: "zz", decision: "approve" }] }),
  ).toContain("unknown");
  expect(
    msg({ mode: "review", items: [...all, { id: "x1", decision: "approve" }] }),
  ).toContain("not decidable");
  expect(
    msg({
      mode: "review",
      items: [all[0], all[1], { id: "k2", decision: "reject" }],
    }),
  ).toContain("pair");
  expect(
    msg({
      mode: "review",
      items: [
        all[0],
        { id: "d1", decision: "approve", writes: [{ index: 0, text: "x" }] },
        all[2],
      ],
    }),
  ).toContain("cannot be edited");
  expect(
    msg({
      mode: "review",
      items: [
        { id: "k1", decision: "approve", writes: [{ index: 5, text: "x" }] },
        all[1],
        all[2],
      ],
    }),
  ).toContain("index");
});

test("an edit names the text it replaces", () => {
  const edit = {
    path: "SKILL.md",
    action: "edit" as const,
    replaces: "old step",
    text: "new step",
  };
  expect(ok(base([{ ...keep, writes: [edit] }])).items[0].writes[0]).toEqual(
    edit,
  );
  expect(
    err(base([{ ...keep, writes: [{ ...edit, replaces: "" }] }])),
  ).toContain("replaces");
  expect(
    err(base([{ ...keep, writes: [{ ...keep.writes[0], replaces: "x" }] }])),
  ).toContain("replaces");
});

test("results must match the approved writes one for one", () => {
  const r = dec({
    mode: "review",
    items: [
      { id: "k1", decision: "approve" },
      { id: "d1", decision: "reject" },
      { id: "k2", decision: "reject" },
    ],
  });
  if (!r.ok || r.value.mode !== "review") throw new Error("setup");
  const approved = r.value.approved;
  const good = {
    items: [
      {
        id: "k1",
        writes: [
          { ok: true, file: "a" },
          { ok: false, error: "line moved" },
        ],
      },
    ],
  };
  expect(parseResults(good, approved).ok).toBe(true);
  const msg = (raw: unknown) => {
    const p = parseResults(raw, approved);
    if (p.ok) throw new Error("expected an error");
    return p.error;
  };
  expect(msg({ items: [] })).toContain("k1");
  expect(
    msg({ items: [{ id: "k1", writes: [{ ok: true, file: "a" }] }] }),
  ).toContain("2 writes");
  expect(
    msg({
      items: [{ id: "k1", writes: [{ ok: "yes" }, { ok: true, file: "a" }] }],
    }),
  ).toContain("ok");
  expect(msg({ items: [...good.items, { id: "d1", writes: [] }] })).toContain(
    "not approved",
  );
});

test("a Delete item only deletes", () => {
  expect(
    err(
      base([{ ...del, writes: [{ path: "a", action: "append", text: "t" }] }]),
    ),
  ).toContain("delete-line or delete-file");
});

test("only Keep and Drop writes are editable; a Missed write is decide-only", () => {
  const m = {
    id: "m1",
    group: "missed",
    summary: "s",
    quote: "q",
    writes: [{ path: "a", action: "append", text: "t" }],
  };
  const p = ok(base([m]));
  expect([p.items[0].decidable, p.items[0].editable]).toEqual([true, false]);
});

test("a Drop or Missed item without writes is read-only", () => {
  const { writes: _, ...bare } = drop;
  const p = ok(base([bare, { ...bare, id: "m1", group: "missed" }]));
  expect(p.items.map((i) => i.initial)).toEqual(["none", "none"]);
  expect(err(base([{ ...keep, writes: undefined }]))).toContain("writes");
});

test("results refuse a second entry for one item", () => {
  const r = dec({
    mode: "review",
    items: [
      { id: "k1", decision: "approve" },
      { id: "d1", decision: "reject" },
      { id: "k2", decision: "reject" },
    ],
  });
  if (!r.ok || r.value.mode !== "review") throw new Error("setup");
  const one = {
    id: "k1",
    writes: [
      { ok: true, file: "a" },
      { ok: true, file: "b" },
    ],
  };
  const p = parseResults({ items: [one, one] }, r.value.approved);
  expect(p.ok ? "" : p.error).toContain("twice");
});
