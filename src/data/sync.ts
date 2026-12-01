import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";
import type { Id } from "../domain/types";
import { db, moveToTrash, type SyncKind } from "./db";

/**
 * Club sync (see worker/index.ts). Saves land in browser storage first and are queued in
 * the outbox; a moment later they're sent, and anything newer from other devices comes back.
 * Without a club code none of this runs and the app is local only.
 */
const codeKey = "club-code";
const cursorKey = "sync-cursor";
/** The club this device's data belongs to. Kept after disconnecting, so a switch can be caught. */
const clubKey = "sync-club";
/** Whether the saved code is the club's admin code. The server says so on every sync. */
const adminKey = "club-admin";
const pollMs = 4000;
const pushDelayMs = 1200;
const batchSize = 100;

export type SyncState =
  | { status: "off" }
  | { status: "syncing" | "ok" | "offline"; at?: number; club?: string }
  | { status: "error"; message: string; at?: number; club?: string };

let state: SyncState = { status: "off" };
const listeners = new Set<() => void>();
const setState = (next: SyncState) => {
  state = next;
  listeners.forEach((l) => l());
};

/** One-line messages about changes the server refused, shown briefly (see SyncNotice). */
let notice: { text: string; at: number } | undefined;
const noticeListeners = new Set<() => void>();
const notify = (text: string) => {
  notice = { text, at: Date.now() };
  noticeListeners.forEach((l) => l());
};
export const useSyncNotice = () =>
  useSyncExternalStore(
    (l) => {
      noticeListeners.add(l);
      return () => noticeListeners.delete(l);
    },
    () => notice,
  );

type Refusal = "finished" | "delete-player" | "club";
const refusalText: Record<Refusal, string> = {
  finished: "Only an admin can change a finished tournament, so it was put back.",
  "delete-player": "Only an admin can delete players, so the player was put back.",
  club: "Only an admin can change the department list, so it was put back.",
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
  club: db.club,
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

/** Set when someone chose to use the app on this device only, so the club screen doesn't ask again. */
const skipKey = "club-skipped";
export const skipClub = () => db.settings.put({ key: skipKey, value: true });

/** Whether to show the club code screen: "ask" until a code is saved or the club was skipped. */
export function useClubGate(): "loading" | "ask" | "in" {
  const rows = useLiveQuery(() => db.settings.bulkGet([codeKey, skipKey]), []);
  if (!rows) return "loading";
  return rows.some((r) => r?.value) ? "in" : "ask";
}
/** The club this device shares its data with, or undefined when it's local only. */
export function useConnectedClub() {
  const rows = useLiveQuery(() => db.settings.bulkGet([codeKey, clubKey]), []);
  const [code, club] = rows ?? [];
  return code?.value ? ((club?.value as string | undefined) ?? "") : undefined;
}

/** The club's display name ("Capgemini"), or undefined when this device is local only. */
export function useClubName() {
  const club = useConnectedClub();
  return club ? clubName(club) : undefined;
}

/** True when this device may change everything: it has the admin code, or isn't in a club. */
export function useIsAdmin() {
  const rows = useLiveQuery(() => db.settings.bulkGet([codeKey, adminKey]), []);
  if (!rows) return undefined;
  const [code, admin] = rows;
  return !code?.value || admin?.value === true;
}

export const getClub = async () => (await db.settings.get(clubKey))?.value as string | undefined;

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
  return (await res.json()) as {
    club: string;
    admin: boolean;
    cursor: number;
    more: boolean;
    changes: Change[];
    refused?: { kind: SyncKind; id: Id; reason: Refusal }[];
  };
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
  const club = await getClub();
  const at = "at" in state ? state.at : undefined;
  if (state.status !== "ok") setState({ status: "syncing", at, club });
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
        if ((await db.settings.get(adminKey))?.value !== reply.admin) await db.settings.put({ key: adminKey, value: reply.admin });
        const refusal = reply.refused?.[0];
        if (refusal) notify(refusalText[refusal.reason]);
        cursor = reply.cursor;
        await db.settings.put({ key: cursorKey, value: cursor });
        more = reply.more;
        first = false;
        if (queued.length === batchSize) again = true;
      }
    } while (again);
    setState({ status: "ok", at: Date.now(), club });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed";
    const offline = e instanceof TypeError || !navigator.onLine;
    setState(offline ? { status: "offline", at, club } : { status: "error", message, at, club });
  } finally {
    running = false;
  }
}

/** Applies changes from the server, except for records with unsent local edits. */
async function apply(changes: Change[]) {
  if (changes.length === 0) return;
  await db.transaction("rw", [...Object.values(tables), db.outbox, db.history, db.trash], async () => {
    for (const c of changes) {
      if (!kinds.includes(c.kind) || (await db.outbox.get(`${c.kind}:${c.id}`))) continue;
      const table = tables[c.kind] as typeof db.players;
      if (c.data === null) {
        await moveToTrash(c.kind, await table.get(c.id));
        await table.delete(c.id);
        if (c.kind === "tournaments") await db.history.where("tournamentId").equals(c.id).delete();
      } else {
        await table.put(JSON.parse(c.data));
        await db.trash.delete(`${c.kind}:${c.id}`);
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

/** Club and admin codes are always upper case (the secrets are set that way), whatever was typed. */
export const normalizeCode = (code: string) => code.trim().toUpperCase();

/**
 * Checks a code without connecting. `other` is set when this device's data belongs to a
 * different club: connecting then replaces what's on this device.
 */
export async function checkCode(code: string) {
  const trimmed = normalizeCode(code);
  if (!trimmed) throw new Error("Enter the club code");
  const { club, admin } = await request(trimmed, Number.MAX_SAFE_INTEGER, []);
  const current = await getClub();
  return { club, admin, other: current && current !== club ? current : undefined };
}

/** Tries to send what's queued; true if nothing is left. */
async function flush() {
  if ((await db.outbox.count()) === 0) return true;
  if (await getClubCode()) await syncNow();
  return (await db.outbox.count()) === 0;
}

/**
 * Connects with a code. Same club (or the first time): everything on this device is uploaded,
 * then the club's data comes down. Another club: this device's data is removed first (the old
 * club keeps its copy on the server), then the new club's data comes down.
 */
export async function connect(code: string) {
  const trimmed = normalizeCode(code);
  const { club, admin, other } = await checkCode(trimmed);
  if (other) {
    if (!(await flush())) {
      throw new Error(`Some changes haven't reached ${clubName(other)} yet. Go online and sync before switching.`);
    }
    clearInterval(pollTimer);
    clearTimeout(pushTimer);
    const local = [...Object.values(tables), db.history, db.outbox, db.trash];
    await db.transaction("rw", local, () => Promise.all(local.map((t) => t.clear())));
  }
  await db.settings.bulkPut([
    { key: codeKey, value: trimmed },
    { key: cursorKey, value: 0 },
    { key: clubKey, value: club },
    { key: adminKey, value: admin },
  ]);
  if (!other) {
    for (const kind of kinds) await enqueueMany(kind, await (tables[kind] as typeof db.players).toCollection().primaryKeys());
  }
  await startSync();
  return club;
}

/** Stops syncing; the data stays on this device. Sends what's queued first, if it can. */
export async function disconnect() {
  await flush().catch(() => false);
  clearInterval(pollTimer);
  clearTimeout(pushTimer);
  await db.settings.bulkDelete([codeKey, cursorKey, adminKey]);
  await db.outbox.clear();
  setState({ status: "off" });
}

/** Swaps in the club's other code (admin for member or back) without uploading everything again. */
export async function changeCode(code: string) {
  const trimmed = normalizeCode(code);
  const { club, admin } = await checkCode(trimmed);
  if (club !== (await getClub())) throw new Error(`That code is for ${clubName(club)}, not this club`);
  await db.settings.bulkPut([
    { key: codeKey, value: trimmed },
    { key: adminKey, value: admin },
  ]);
  void syncNow();
  return admin;
}

/** "cap" -> "Cap". */
export const clubName = (club: string) => club.charAt(0).toUpperCase() + club.slice(1).replace(/_/g, " ");
