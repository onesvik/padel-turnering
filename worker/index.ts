/**
 * Club sync: POST /api/sync with the club code in X-Club-Code. The body carries the
 * changes this device hasn't sent yet and the last seq it has seen; the answer is every
 * change in that club since then. Last save wins.
 *
 * Each club is a Secret named CLUB_CODE_<CLUB> (CLUB_CODE_CAP, CLUB_CODE_GUTTA, ...). The code
 * decides the club, and a club only ever sees its own rows. Add a club = add a secret.
 * CLUB_ADMIN_<CLUB> is that club's admin code: the same access, plus what rules.ts keeps
 * from members. A refused change is answered with the server's version, so the device
 * puts it back.
 *
 * A delete keeps the record's last data (deleted = 1), so nothing a device deletes is lost
 * for good: it can be put back from D1 even when no device still has it.
 */
import { type Denied, denied } from "./rules";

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
const adminPrefix = "CLUB_ADMIN_";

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

/** Whose code this is, e.g. capgemini for CLUB_CODE_CAPGEMINI. Checks every code, so timing says nothing. */
async function accessFor(code: string, env: Env) {
  let access: { club: string; admin: boolean } | undefined;
  for (const [key, value] of Object.entries(env)) {
    const prefix = [codePrefix, adminPrefix].find((p) => key.startsWith(p));
    const name = prefix && key.slice(prefix.length);
    if (!name || !/^[A-Z0-9_]+$/.test(name) || typeof value !== "string" || !value) continue;
    if ((await sameCode(code, value)) && !access) access = { club: name.toLowerCase(), admin: prefix === adminPrefix };
  }
  return access;
}

const keyOf = (c: { kind: string; id: string }) => `${c.kind}:${c.id}`;

/** Splits a member's changes into allowed and refused, by the stored version of each record. */
async function check(env: Env, club: string, changes: Change[]) {
  const { results } = await env.DB.prepare(
    `SELECT kind, id, deleted, json_extract(data, '$.status') AS status FROM club_records
     WHERE club = ?1 AND kind || ':' || id IN (SELECT value FROM json_each(?2))`,
  )
    .bind(club, JSON.stringify(changes.map(keyOf)))
    .all<{ kind: string; id: string; deleted: number; status: string | null }>();
  const stored = new Map(results.map((r) => [keyOf(r), { deleted: !!r.deleted, status: r.status ?? undefined }]));
  const allowed: Change[] = [];
  const refused: { change: Change; reason: Denied }[] = [];
  for (const c of changes) {
    const reason = denied(c.kind, c.data === null, stored.get(keyOf(c)));
    if (reason) refused.push({ change: c, reason });
    else allowed.push(c);
  }
  return { allowed, refused };
}

/** The server's current version of each record, for the device to put back. */
async function currentOf(env: Env, club: string, changes: Change[]): Promise<Change[]> {
  if (changes.length === 0) return [];
  const { results } = await env.DB.prepare(
    `SELECT kind, id, CASE WHEN deleted THEN NULL ELSE data END AS data FROM club_records
     WHERE club = ?1 AND kind || ':' || id IN (SELECT value FROM json_each(?2))`,
  )
    .bind(club, JSON.stringify(changes.map(keyOf)))
    .all<Change>();
  const found = new Map(results.map((r) => [keyOf(r), r.data]));
  return changes.map((c) => ({ kind: c.kind, id: c.id, data: found.get(keyOf(c)) ?? null }));
}

async function sync(request: Request, env: Env) {
  if (!Object.keys(env).some((k) => k.startsWith(codePrefix))) {
    return json({ error: "No club codes are set on the server" }, 500);
  }
  const code = request.headers.get("X-Club-Code") ?? "";
  const access = code ? await accessFor(code, env) : undefined;
  if (!access) return json({ error: "Wrong club code" }, 401);
  const { club, admin } = access;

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

  const { allowed, refused } = admin || changes.length === 0 ? { allowed: changes, refused: [] } : await check(env, club, changes);
  if (allowed.length > 0) {
    const upsert = env.DB.prepare(
      `INSERT INTO club_records (club, kind, id, data, deleted, seq)
       VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(seq), 0) + 1 FROM club_records))
       ON CONFLICT (club, kind, id) DO UPDATE SET data = COALESCE(?4, data), deleted = ?5, seq = excluded.seq`,
    );
    await env.DB.batch(allowed.map((c) => upsert.bind(club, c.kind, c.id, c.data, c.data === null ? 1 : 0)));
  }

  const { results } = await env.DB.prepare(
    "SELECT kind, id, CASE WHEN deleted THEN NULL ELSE data END AS data, seq FROM club_records WHERE club = ?1 AND seq > ?2 ORDER BY seq LIMIT 500",
  )
    .bind(club, since)
    .all<{ kind: string; id: string; data: string | null; seq: number }>();
  const last = results.at(-1);
  return json({
    club,
    admin,
    cursor: last ? last.seq : since,
    more: results.length === 500,
    changes: [
      ...results.map((r) => ({ kind: r.kind, id: r.id, data: r.data })),
      ...(await currentOf(env, club, refused.map((r) => r.change))),
    ],
    refused: refused.map((r) => ({ kind: r.change.kind, id: r.change.id, reason: r.reason })),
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
