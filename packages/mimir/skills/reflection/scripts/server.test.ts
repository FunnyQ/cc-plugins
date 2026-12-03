import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  resultsPath,
  startServer,
  waitForDecisions,
  waitForResultsSeen,
} from "./server";

const dir = mkdtempSync(join(tmpdir(), "mimir-review-"));
const proposals = {
  mode: "session",
  source: "s1",
  repo: "/r",
  language: "en",
  items: [
    {
      id: "k1",
      group: "keep",
      summary: "s",
      quote: "q",
      writes: [{ path: "CLAUDE.md", action: "append", text: "t" }],
    },
  ],
};
writeFileSync(join(dir, "proposals.json"), JSON.stringify(proposals));
let server: ReturnType<typeof startServer>;
let base: string;
beforeAll(() => {
  server = startServer({ dir });
  base = `http://127.0.0.1:${server.port}/${server.nonce}/`;
});
afterAll(() => {
  server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + "apply", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const approve = { mode: "review", items: [{ id: "k1", decision: "approve" }] };

test("waitForDecisions reports a page that never loaded", async () => {
  expect(await waitForDecisions(dir, 1000, 50)).toEqual({ kind: "unloaded" });
});

test("serves the page under a strict CSP and records the load", async () => {
  const res = await fetch(base);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-security-policy")).toContain(
    "default-src 'self'",
  );
  expect(res.headers.get("access-control-allow-origin")).toBeNull();
  expect(existsSync(join(dir, "loaded"))).toBe(true);
});

test("serves parsed proposals", async () => {
  const body = await (await fetch(base + "proposals.json")).json();
  expect(body.items[0]).toMatchObject({
    id: "k1",
    decidable: true,
    initial: "undecided",
  });
});

test("serves the strings module as JavaScript", async () => {
  const res = await fetch(base + "lib/strings.js");
  expect(res.headers.get("content-type")).toContain("javascript");
  expect(await res.text()).toContain("zh-TW");
});

test("refuses a cross-origin or non-JSON apply, and invalid decisions", async () => {
  expect((await post(approve, { origin: "http://evil.test" })).status).toBe(
    403,
  );
  const plain = await fetch(base + "apply", {
    method: "POST",
    body: JSON.stringify(approve),
  });
  expect(plain.status).toBe(415);
  const lookalike = await fetch(base + "apply", {
    method: "POST",
    headers: { "content-type": "application/jsonx" },
    body: JSON.stringify(approve),
  });
  expect(lookalike.status).toBe(415);
  const rebound = await post(approve, {
    host: `evil.test:${server.port}`,
    origin: `http://evil.test:${server.port}`,
  });
  expect(rebound.status).toBe(404);
  const bad = await post({ mode: "review", items: [] });
  expect(bad.status).toBe(400);
  expect((await bad.json()).error).toContain("undecided");
});

test("the delivered decisions are absent until an Apply lands", async () => {
  expect((await fetch(base + "decisions")).status).toBe(204);
});

test("an Apply is delivered once, even when nobody was waiting", async () => {
  const res = await post(approve, {
    origin: `http://127.0.0.1:${server.port}`,
  });
  expect(await res.json()).toMatchObject({ seq: 1 });
  const got = await waitForDecisions(dir, 1000, 1000);
  expect(got).toEqual({
    kind: "decisions",
    value: {
      mode: "review",
      approved: [
        {
          id: "k1",
          writes: [
            { path: "CLAUDE.md", action: "append", text: "t", edited: false },
          ],
        },
      ],
      rejected: [],
    },
  });
  expect(await waitForDecisions(dir, 300, 1000)).toEqual({ kind: "timeout" });
});

test("the first Apply wins; a different second one is refused", async () => {
  expect(await (await post(approve)).json()).toMatchObject({ seq: 1 });
  const other = await post({ mode: "chat" });
  expect(other.status).toBe(409);
});

test("a reloaded page can read back what was applied", async () => {
  const body = await (await fetch(base + "decisions")).json();
  expect(body.approved[0].id).toBe("k1");
});

test("results are absent until reported, then marked seen when fetched", async () => {
  expect((await fetch(base + "results")).status).toBe(204);
  writeFileSync(join(dir, "results.json"), JSON.stringify({ items: [] }));
  expect((await fetch(base + "results")).status).toBe(204);
  writeFileSync(resultsPath(dir), JSON.stringify({ items: [] }));
  const seen = waitForResultsSeen(dir, 2000);
  expect((await fetch(base + "results")).status).toBe(200);
  expect(await seen).toBe(true);
});

test("nothing is served outside the nonce or the assets folder", async () => {
  expect((await fetch(`http://127.0.0.1:${server.port}/`)).status).toBe(404);
  expect((await fetch(base + "..%2F..%2Fproposals.ts")).status).toBe(404);
});
