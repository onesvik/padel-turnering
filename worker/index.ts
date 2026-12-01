/**
 * Club sync: POST /api/sync with the club code in X-Club-Code. The body carries the
 * changes this device hasn't sent yet and the last seq it has seen; the answer is every
 * change since then. Last save wins.
 */
// Just the parts of the Workers runtime used here, so no extra type package is needed.
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results: T[] }>;
}
interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
}
interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  CLUB_CODE: string;
}

const kinds = ["players", "tournaments", "groups", "templates"];
const maxChanges = 200;
const maxBytes = 1_500_000;

interface Change {
  kind: string;
  id: string;
  /** JSON of the record, or null when it was deleted. */
  data: string | null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Compares without leaking where the first difference is. */
async function sameCode(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const xs = new Uint8Array(x as ArrayBuffer);
  const ys = new Uint8Array(y as ArrayBuffer);
  let diff = 0;
  for (let i = 0; i < xs.length; i++) diff |= (xs[i] ?? 0) ^ (ys[i] ?? 0);
  return diff === 0;
}

async function sync(request: Request, env: Env) {
  if (!env.CLUB_CODE) return json({ error: "Club code is not set on the server" }, 500);
  const code = request.headers.get("X-Club-Code") ?? "";
  if (!(await sameCode(code, env.CLUB_CODE))) return json({ error: "Wrong club code" }, 401);

  const text = await request.text();
  if (text.length > maxBytes) return json({ error: "Too much data in one request" }, 413);
  let body: { since?: number; changes?: Change[] };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const since = Number.isFinite(body.since) ? Number(body.since) : 0;
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length > maxChanges) return json({ error: "Too many changes in one request" }, 413);
  if (changes.some((c) => !kinds.includes(c.kind) || typeof c.id !== "string" || !c.id || c.id.length > 100)) {
    return json({ error: "Bad change" }, 400);
  }

  if (changes.length > 0) {
    const upsert = env.DB.prepare(
      `INSERT INTO records (kind, id, data, deleted, seq)
       VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(seq), 0) + 1 FROM records))
       ON CONFLICT (kind, id) DO UPDATE SET data = ?3, deleted = ?4, seq = excluded.seq`,
    );
    await env.DB.batch(changes.map((c) => upsert.bind(c.kind, c.id, c.data, c.data === null ? 1 : 0)));
  }

  const { results } = await env.DB.prepare(
    "SELECT kind, id, data, deleted, seq FROM records WHERE seq > ?1 ORDER BY seq LIMIT 500",
  )
    .bind(since)
    .all<{ kind: string; id: string; data: string | null; deleted: number; seq: number }>();
  const last = results.at(-1);
  return json({
    cursor: last ? last.seq : since,
    more: results.length === 500,
    changes: results.map((r) => ({ kind: r.kind, id: r.id, data: r.deleted ? null : r.data })),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/sync") {
      if (request.method !== "POST") return json({ error: "Use POST" }, 405);
      try {
        return await sync(request, env);
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : "Sync failed" }, 500);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return env.ASSETS.fetch(request);
  },
};
