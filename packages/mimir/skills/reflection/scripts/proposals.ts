export type Group = "keep" | "delete" | "drop" | "missed";
export type Action =
  "append" | "create" | "edit" | "delete-line" | "delete-file";
export type Write = {
  path: string;
  action: Action;
  text: string;
  replaces?: string;
};

export type Item = {
  id: string;
  group: Group;
  summary: string;
  quote: string;
  kind?: "mechanical" | "judgement";
  reason?: string;
  writes: Write[];
  pairWith?: string;
  decidable: boolean;
  editable: boolean;
  initial: "undecided" | "rejected" | "none";
};

export type Proposals = {
  mode: "session" | "audit";
  source: string;
  repo: string;
  language: string;
  items: Item[];
};

export type FinalWrite = Write & { edited: boolean };
export type Decisions =
  | { mode: "chat" }
  | {
      mode: "review";
      approved: { id: string; writes: FinalWrite[] }[];
      rejected: string[];
    };

export type WriteResult =
  { ok: true; file: string } | { ok: false; error: string };
export type Results = { items: { id: string; writes: WriteResult[] }[] };

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const GROUPS: Group[] = ["keep", "delete", "drop", "missed"];
const ACTIONS: Action[] = [
  "append",
  "create",
  "edit",
  "delete-line",
  "delete-file",
];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

class Invalid extends Error {}
const fail = (message: string): never => {
  throw new Invalid(message);
};
const attempt = <T>(build: () => T): Parsed<T> => {
  try {
    return { ok: true, value: build() };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
};

function parseWrite(raw: unknown, where: string): Write {
  if (!isObject(raw)) fail(`${where}: a write must be an object`);
  const w = raw as Record<string, unknown>;
  if (!isText(w.path)) fail(`${where}: a write needs a path`);
  if (!ACTIONS.includes(w.action as Action))
    fail(`${where}: action must be one of ${ACTIONS.join(", ")}`);
  if (typeof w.text !== "string") fail(`${where}: a write needs text`);
  if (w.action === "edit" && !isText(w.replaces))
    fail(`${where}: an edit names the text it replaces in "replaces"`);
  if (w.action !== "edit" && w.replaces !== undefined)
    fail(`${where}: only an edit carries "replaces"`);
  return {
    path: w.path as string,
    action: w.action as Action,
    text: w.text as string,
    ...(w.action === "edit" ? { replaces: w.replaces as string } : {}),
  };
}

function parseItem(raw: unknown, index: number): Item {
  if (!isObject(raw)) fail(`item ${index}: must be an object`);
  const r = raw as Record<string, unknown>;
  if (!isText(r.id)) fail(`item ${index}: needs an id`);
  const where = `item ${r.id}`;
  if (!GROUPS.includes(r.group as Group))
    fail(`${where}: group must be one of ${GROUPS.join(", ")}`);
  if (!isText(r.summary)) fail(`${where}: needs a summary`);
  if (typeof r.quote !== "string") fail(`${where}: needs a quote`);
  if (r.kind !== undefined && r.kind !== "mechanical" && r.kind !== "judgement")
    fail(`${where}: kind must be mechanical or judgement`);
  if (r.reason !== undefined && typeof r.reason !== "string")
    fail(`${where}: reason must be text`);
  if (r.pairWith !== undefined && !isText(r.pairWith))
    fail(`${where}: pairWith must be an item id`);
  const group = r.group as Group;
  const rawWrites =
    r.writes === undefined && (group === "drop" || group === "missed")
      ? []
      : r.writes;
  if (!Array.isArray(rawWrites)) fail(`${where}: writes must be a list`);
  const writes = (rawWrites as unknown[]).map((w) => parseWrite(w, where));
  if (
    group === "delete" &&
    writes.some((w) => w.action !== "delete-line" && w.action !== "delete-file")
  )
    fail(`${where}: a delete item writes only delete-line or delete-file`);
  if ((group === "keep" || group === "delete") && writes.length === 0)
    fail(`${where}: a ${group} item needs at least one write`);
  const decidable = writes.length > 0;
  return {
    id: r.id as string,
    group,
    summary: r.summary as string,
    quote: r.quote as string,
    ...(r.kind === undefined ? {} : { kind: r.kind as Item["kind"] }),
    ...(r.reason === undefined ? {} : { reason: r.reason as string }),
    writes,
    ...(r.pairWith === undefined ? {} : { pairWith: r.pairWith as string }),
    decidable,
    editable: decidable && (group === "keep" || group === "drop"),
    initial: !decidable ? "none" : group === "drop" ? "rejected" : "undecided",
  };
}

export const parseProposals = (raw: unknown): Parsed<Proposals> =>
  attempt(() => {
    if (!isObject(raw)) fail("proposals must be a JSON object");
    const r = raw as Record<string, unknown>;
    if (r.mode !== "session" && r.mode !== "audit")
      fail("mode must be session or audit");
    if (!isText(r.source)) fail("source must name the session or audit");
    if (!isText(r.repo)) fail("repo must be the repo path");
    if (!isText(r.language)) fail("language must be the configured language");
    if (!Array.isArray(r.items)) fail("items must be a list");
    const items = (r.items as unknown[]).map(parseItem);
    const byId = new Map<string, Item>();
    for (const item of items) {
      if (byId.has(item.id)) fail(`duplicate id: ${item.id}`);
      byId.set(item.id, item);
    }
    if (r.mode === "audit") {
      const stray = items.find((i) => i.group !== "delete");
      if (stray)
        fail(`audit proposes deletions only: ${stray.id} is ${stray.group}`);
    }
    for (const item of items) {
      if (item.pairWith === undefined) continue;
      const other = byId.get(item.pairWith);
      if (
        !other ||
        other.pairWith !== item.id ||
        !other.decidable ||
        !item.decidable
      )
        fail(
          `item ${item.id}: its pair ${item.pairWith} must be decidable and point back`,
        );
    }
    return {
      mode: r.mode as Proposals["mode"],
      source: r.source as string,
      repo: r.repo as string,
      language: r.language as string,
      items,
    };
  });

export const parseDecisions = (
  raw: unknown,
  proposals: Proposals,
): Parsed<Decisions> =>
  attempt(() => {
    if (!isObject(raw)) fail("decisions must be a JSON object");
    const r = raw as Record<string, unknown>;
    if (r.mode === "chat") return { mode: "chat" } as const;
    if (r.mode !== "review") fail("mode must be review or chat");
    if (!Array.isArray(r.items)) fail("items must be a list");
    const byId = new Map(proposals.items.map((i) => [i.id, i]));
    const decided = new Map<string, "approve" | "reject">();
    const approved: { id: string; writes: FinalWrite[] }[] = [];
    for (const raw of r.items as unknown[]) {
      if (!isObject(raw)) fail("each decision must be an object");
      const d = raw as Record<string, unknown>;
      const item = byId.get(d.id as string);
      if (!item) fail(`unknown item: ${String(d.id)}`);
      if (!item!.decidable) fail(`item ${item!.id} is not decidable`);
      if (decided.has(item!.id)) fail(`item ${item!.id} is decided twice`);
      if (d.decision !== "approve" && d.decision !== "reject")
        fail(`item ${item!.id}: decision must be approve or reject`);
      decided.set(item!.id, d.decision as "approve" | "reject");
      const edits = d.writes === undefined ? [] : d.writes;
      if (!Array.isArray(edits))
        fail(`item ${item!.id}: writes must be a list`);
      if ((edits as unknown[]).length > 0 && !item!.editable)
        fail(`item ${item!.id}: a ${item!.group} item cannot be edited`);
      const writes: FinalWrite[] = item!.writes.map((w) => ({
        ...w,
        edited: false,
      }));
      for (const raw of edits as unknown[]) {
        if (!isObject(raw)) fail(`item ${item!.id}: an edit must be an object`);
        const e = raw as Record<string, unknown>;
        const index = e.index as number;
        if (!Number.isInteger(index) || index < 0 || index >= writes.length)
          fail(`item ${item!.id}: no write at index ${String(e.index)}`);
        if (e.path !== undefined && !isText(e.path))
          fail(`item ${item!.id}: an edited path cannot be empty`);
        if (e.text !== undefined && typeof e.text !== "string")
          fail(`item ${item!.id}: edited text must be text`);
        const w = writes[index];
        const path = (e.path as string | undefined) ?? w.path;
        const text = (e.text as string | undefined) ?? w.text;
        const original = item!.writes[index];
        writes[index] = {
          ...w,
          path,
          text,
          edited: path !== original.path || text !== original.text,
        };
      }
      if (d.decision === "approve") approved.push({ id: item!.id, writes });
    }
    for (const item of proposals.items)
      if (item.decidable && !decided.has(item.id))
        fail(`item ${item.id} is undecided`);
    for (const item of proposals.items)
      if (
        item.pairWith !== undefined &&
        decided.get(item.id) !== decided.get(item.pairWith)
      )
        fail(
          `items ${item.id} and ${item.pairWith} are a pair and need one decision`,
        );
    const rejected = [...decided]
      .filter(([, d]) => d === "reject")
      .map(([id]) => id);
    return { mode: "review", approved, rejected } as const;
  });

export const parseResults = (
  raw: unknown,
  approved: { id: string; writes: FinalWrite[] }[],
): Parsed<Results> =>
  attempt(() => {
    if (
      !isObject(raw) ||
      !Array.isArray((raw as Record<string, unknown>).items)
    )
      fail("results need an items list");
    const expected = new Map(approved.map((a) => [a.id, a.writes.length]));
    const reported = new Set<string>();
    const items = ((raw as Record<string, unknown>).items as unknown[]).map(
      (raw) => {
        if (!isObject(raw)) fail("each result must be an object");
        const r = raw as Record<string, unknown>;
        if (reported.has(r.id as string))
          fail(`item ${r.id} is reported twice`);
        const count = expected.get(r.id as string);
        if (count === undefined) fail(`item ${String(r.id)} was not approved`);
        reported.add(r.id as string);
        if (!Array.isArray(r.writes) || r.writes.length !== count)
          fail(
            `item ${r.id}: report one result for each of its ${count} writes`,
          );
        const writes = (r.writes as unknown[]).map((raw): WriteResult => {
          const w = (isObject(raw) ? raw : {}) as Record<string, unknown>;
          if (w.ok === true && isText(w.file))
            return { ok: true, file: w.file as string };
          if (w.ok === false && isText(w.error))
            return { ok: false, error: w.error as string };
          return fail(
            `item ${r.id}: each write result is {ok: true, file} or {ok: false, error}`,
          );
        });
        return { id: r.id as string, writes };
      },
    );
    const missing = approved.filter((a) => !items.some((i) => i.id === a.id));
    if (missing.length)
      fail(
        `no result for approved item ${missing.map((m) => m.id).join(", ")}`,
      );
    return { items };
  });
