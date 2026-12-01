import type { Tournament } from "../domain/types";
import { db } from "./db";
import { enqueue, enqueueMany } from "./sync";

/**
 * Copies to the Mac running the app (see server/backups.ts). Only `pnpm start`/`pnpm dev`
 * have that endpoint; anywhere else the calls fail quietly and the app works as before.
 */
export interface BackupEntry {
  file: string;
  kind: "tournament" | "library";
  tournamentId?: string;
  name: string;
  label: string;
  at: string;
}

async function post(path: string, body: unknown) {
  try {
    await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    // No backup server here; browser storage still has everything.
  }
}

export const backupTournament = (tournament: Tournament, label: string) =>
  post("/api/backups/tournament", { tournament, label });

/** Backs up a tournament when it reaches a milestone: a new round, the playoffs, or the end. */
export function backupMilestone(previous: Tournament, next: Tournament) {
  let label: string | undefined;
  if (next.status === "finished" && previous.status !== "finished") label = "finished";
  else if (next.bracket && !previous.bracket) label = "playoffs started";
  else if (next.rounds.length > previous.rounds.length) label = `round ${next.rounds.length}`;
  if (label) void backupTournament(next, label);
}

let libraryTimer: ReturnType<typeof setTimeout> | undefined;

/** Players, groups and templates, a moment after the last change (photo uploads come in bursts). */
export function backupLibrarySoon() {
  clearTimeout(libraryTimer);
  libraryTimer = setTimeout(async () => {
    const [players, groups, templates] = await Promise.all([db.players.toArray(), db.groups.toArray(), db.templates.toArray()]);
    await post("/api/backups/library", { players, groups, templates });
  }, 2000);
}

export async function listBackups(): Promise<{ dir: string; entries: BackupEntry[] } | undefined> {
  try {
    const res = await fetch("/api/backups");
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return undefined;
    return (await res.json()) as { dir: string; entries: BackupEntry[] };
  } catch {
    return undefined;
  }
}

/** Puts a backup back: a tournament replaces its current version, a library is merged in. */
export async function restoreBackup(entry: BackupEntry): Promise<string | undefined> {
  const res = await fetch(`/api/backups/file?name=${encodeURIComponent(entry.file)}`);
  if (!res.ok) throw new Error("Couldn't read that backup");
  const data = (await res.json()) as { tournament?: Tournament; players?: never[]; groups?: never[]; templates?: never[] };
  if (data.tournament) {
    await db.tournaments.put(data.tournament);
    await enqueue("tournaments", data.tournament.id);
    return data.tournament.id;
  }
  await db.transaction("rw", [db.players, db.groups, db.templates], async () => {
    await db.players.bulkPut(data.players ?? []);
    await db.groups.bulkPut(data.groups ?? []);
    await db.templates.bulkPut(data.templates ?? []);
  });
  const ids = (xs?: { id: string }[]) => (xs ?? []).map((x) => x.id);
  await Promise.all([
    enqueueMany("players", ids(data.players)),
    enqueueMany("groups", ids(data.groups)),
    enqueueMany("templates", ids(data.templates)),
  ]);
  return undefined;
}
