/**
 * Club sync: POST /api/sync with the club code in X-Club-Code. The body carries the
 * changes this device hasn't sent yet and the last seq it has seen; the answer is every
 * change in that club since then. Last save wins.
 *
 * Each club is a Secret named CLUB_CODE_<CLUB> (CLUB_CODE_CAP, CLUB_CODE_GUTTA, ...). The code
 * decides the club, and a club only ever sees its own rows. Add a club = add a secret.
 *
 * A delete keeps the record's last data (deleted = 1), so nothing a device deletes is lost
 * for good: it can be put back from D1 even when no device still has it.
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
  /** CLUB_CODE_<CLUB> secrets. */
  [key: string]: unknown;
}

const codePrefix = "CLUB_CODE_";

const kinds = ["players", "tournaments", "groups", "templates", "club"];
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

/** The club whose code this is, e.g. "cap" for CLUB_CODE_CAP. Checks every club, so timing says nothing. */
async function clubFor(code: string, env: Env) {
  let club: string | undefined;
  for (const [key, value] of Object.entries(env)) {
    const name = key.slice(codePrefix.length);
    if (!key.startsWith(codePrefix) || !/^[A-Z0-9_]+$/.test(name) || typeof value !== "string" || !value) continue;
    if ((await sameCode(code, value)) && !club) club = name.toLowerCase();
  }
  return club;
}

async function sync(request: Request, env: Env) {
  if (!Object.keys(env).some((k) => k.startsWith(codePrefix))) {
    return json({ error: "No club codes are set on the server" }, 500);
  }
  const code = request.headers.get("X-Club-Code") ?? "";
  const club = code ? await clubFor(code, env) : undefined;
  if (!club) return json({ error: "Wrong club code" }, 401);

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
      `INSERT INTO club_records (club, kind, id, data, deleted, seq)
       VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(seq), 0) + 1 FROM club_records))
       ON CONFLICT (club, kind, id) DO UPDATE SET data = COALESCE(?4, data), deleted = ?5, seq = excluded.seq`,
    );
    await env.DB.batch(changes.map((c) => upsert.bind(club, c.kind, c.id, c.data, c.data === null ? 1 : 0)));
  }

  const { results } = await env.DB.prepare(
    "SELECT kind, id, CASE WHEN deleted THEN NULL ELSE data END AS data, seq FROM club_records WHERE club = ?1 AND seq > ?2 ORDER BY seq LIMIT 500",
  )
    .bind(club, since)
    .all<{ kind: string; id: string; data: string | null; seq: number }>();
  const last = results.at(-1);
  return json({
    club,
    cursor: last ? last.seq : since,
    more: results.length === 500,
    changes: results.map((r) => ({ kind: r.kind, id: r.id, data: r.data })),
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
