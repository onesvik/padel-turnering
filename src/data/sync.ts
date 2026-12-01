import { useSyncExternalStore } from "react";
import type { Id } from "../domain/types";
import { db, type SyncKind } from "./db";

/**
 * Club sync (see worker/index.ts). Saves land in browser storage first and are queued in
 * the outbox; a moment later they're sent, and anything newer from other devices comes back.
 * Without a club code none of this runs and the app is local only.
 */
const codeKey = "club-code";
const cursorKey = "sync-cursor";
const pollMs = 4000;
const pushDelayMs = 1200;
const batchSize = 100;

export type SyncState =
  | { status: "off" }
  | { status: "syncing" | "ok" | "offline"; at?: number }
  | { status: "error"; message: string; at?: number };

let state: SyncState = { status: "off" };
const listeners = new Set<() => void>();
const setState = (next: SyncState) => {
  state = next;
  listeners.forEach((l) => l());
};

export const useSyncState = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

const tables = {
  players: db.players,
  tournaments: db.tournaments,
  groups: db.groups,
  templates: db.templates,
} as const;
const kinds = Object.keys(tables) as SyncKind[];

interface Change {
  kind: SyncKind;
  id: Id;
  data: string | null;
}

let running = false;
let again = false;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let pollTimer: ReturnType<typeof setInterval> | undefined;

/** Marks a record as changed here (or deleted) so it gets sent. */
export async function enqueue(kind: SyncKind, id: Id) {
  await db.outbox.put({ key: `${kind}:${id}`, kind, id, at: Date.now() });
  schedulePush();
}

export async function enqueueMany(kind: SyncKind, ids: Id[]) {
  const at = Date.now();
  await db.outbox.bulkPut(ids.map((id) => ({ key: `${kind}:${id}`, kind, id, at })));
  schedulePush();
}

function schedulePush() {
  if (state.status === "off") return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), pushDelayMs);
}

export const getClubCode = async () => (await db.settings.get(codeKey))?.value as string | undefined;

async function request(code: string, since: number, changes: Change[]) {
  const res = await fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Club-Code": code },
    body: JSON.stringify({ since, changes }),
  });
  if (res.status === 401) throw new Error("Wrong club code");
  if (!res.ok || !res.headers.get("content-type")?.includes("json")) {
    throw new Error(res.status === 404 ? "No sync server here" : `Sync failed (${res.status})`);
  }
  return (await res.json()) as { cursor: number; more: boolean; changes: Change[] };
}

/** Sends what's queued, then fetches what's new. Safe to call often. */
export async function syncNow() {
  const code = await getClubCode();
  if (!code) return setState({ status: "off" });
  if (running) {
    again = true;
    return;
  }
  running = true;
  clearTimeout(pushTimer);
  if (state.status !== "ok") setState({ status: "syncing", at: "at" in state ? state.at : undefined });
  try {
    do {
      again = false;
      let cursor = ((await db.settings.get(cursorKey))?.value as number | undefined) ?? 0;
      let more = true;
      let first = true;
      while (more) {
        const queued = first ? await db.outbox.limit(batchSize).toArray() : [];
        const changes: Change[] = [];
        for (const q of queued) {
          const row = await (tables[q.kind] as typeof db.players).get(q.id);
          changes.push({ kind: q.kind, id: q.id, data: row ? JSON.stringify(row) : null });
        }
        const reply = await request(code, cursor, changes);
        // Drop queue entries only if they weren't edited again while the request was out.
        await db.transaction("rw", db.outbox, async () => {
          for (const q of queued) {
            if ((await db.outbox.get(q.key))?.at === q.at) await db.outbox.delete(q.key);
          }
        });
        await apply(reply.changes);
        cursor = reply.cursor;
        await db.settings.put({ key: cursorKey, value: cursor });
        more = reply.more;
        first = false;
        if (queued.length === batchSize) again = true;
      }
    } while (again);
    setState({ status: "ok", at: Date.now() });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed";
    const offline = e instanceof TypeError || !navigator.onLine;
    setState(offline ? { status: "offline", at: "at" in state ? state.at : undefined } : { status: "error", message });
  } finally {
    running = false;
  }
}

/** Applies changes from the server, except for records with unsent local edits. */
async function apply(changes: Change[]) {
  if (changes.length === 0) return;
  await db.transaction("rw", [db.players, db.tournaments, db.groups, db.templates, db.outbox, db.history], async () => {
    for (const c of changes) {
      if (!kinds.includes(c.kind) || (await db.outbox.get(`${c.kind}:${c.id}`))) continue;
      const table = tables[c.kind] as typeof db.players;
      if (c.data === null) {
        await table.delete(c.id);
        if (c.kind === "tournaments") await db.history.where("tournamentId").equals(c.id).delete();
      } else {
        await table.put(JSON.parse(c.data));
      }
    }
  });
}

/** Starts syncing in the background if a club code is saved. Call once at startup. */
export async function startSync() {
  clearInterval(pollTimer);
  if (!(await getClubCode())) return setState({ status: "off" });
  void syncNow();
  pollTimer = setInterval(() => {
    if (!document.hidden) void syncNow();
  }, pollMs);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void syncNow());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void syncNow();
  });
}

/** Connects with a code: checks it, uploads everything on this device, and pulls the club's data. */
export async function connect(code: string) {
  const trimmed = code.trim();
  if (!trimmed) throw new Error("Enter the club code");
  await request(trimmed, Number.MAX_SAFE_INTEGER, []);
  await db.settings.bulkPut([
    { key: codeKey, value: trimmed },
    { key: cursorKey, value: 0 },
  ]);
  for (const kind of kinds) await enqueueMany(kind, await (tables[kind] as typeof db.players).toCollection().primaryKeys());
  await startSync();
}

/** Stops syncing; the data stays on this device. */
export async function disconnect() {
  clearInterval(pollTimer);
  clearTimeout(pushTimer);
  await db.settings.bulkDelete([codeKey, cursorKey]);
  await db.outbox.clear();
  setState({ status: "off" });
}
