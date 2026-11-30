import { useLiveQuery } from "dexie-react-hooks";
import type { PlayerGroup, Template } from "../domain/presets";
import type { Id, Player, Tournament } from "../domain/types";
import { backupLibrarySoon, backupMilestone } from "./backup";
import { db } from "./db";

export const usePlayers = () =>
  useLiveQuery(() => db.players.toArray().then((ps) => ps.sort((a, b) => a.name.localeCompare(b.name))), []);

export const usePlayer = (id: Id | undefined) => useLiveQuery(() => (id ? db.players.get(id) : undefined), [id]);

export const useTournaments = () =>
  useLiveQuery(
    () =>
      db.tournaments
        .toArray()
        .then((ts) => ts.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)),
    [],
  );

export const useTournament = (id: Id | undefined) =>
  useLiveQuery(() => (id ? db.tournaments.get(id) : undefined), [id]);

// Library changes are also copied to the Mac's backup folder.
const withLibraryBackup = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A) => {
  const r = await fn(...args);
  backupLibrarySoon();
  return r;
};

export const savePlayer = withLibraryBackup((p: Player) => db.players.put(p));
export const deletePlayer = withLibraryBackup((id: Id) => db.players.delete(id));
export const saveTournament = (t: Tournament) => db.tournaments.put(t);

export async function deleteTournament(id: Id) {
  await db.history.where("tournamentId").equals(id).delete();
  await db.tournaments.delete(id);
}

const keepVersions = 100;

/**
 * Changes a tournament based on its latest saved version, so two changes in quick succession
 * (saving one court while opening another) both land instead of the second overwriting the
 * first. Undoable changes keep the version before, for Undo.
 */
export async function mutateTournament(id: Id, fn: (t: Tournament) => Tournament, undoable = true) {
  let previous: Tournament | undefined;
  let next: Tournament | undefined;
  await db.transaction("rw", db.tournaments, db.history, async () => {
    previous = await db.tournaments.get(id);
    if (!previous) return;
    next = fn(previous);
    if (next === previous) return;
    if (undoable) {
      await db.history.add({ tournamentId: id, at: Date.now(), tournament: previous });
      const ids = await db.history.where("tournamentId").equals(id).primaryKeys();
      if (ids.length > keepVersions) await db.history.bulkDelete(ids.slice(0, ids.length - keepVersions));
    }
    await db.tournaments.put(next);
  });
  if (undoable && previous && next && next !== previous) backupMilestone(previous, next);
}

/** Puts back the version before the last change. */
export async function undo(tournamentId: Id) {
  await db.transaction("rw", db.tournaments, db.history, async () => {
    const last = await db.history.where("tournamentId").equals(tournamentId).last();
    if (!last?.id) return;
    await db.tournaments.put(last.tournament);
    await db.history.delete(last.id);
  });
}

export const useUndoCount = (tournamentId: Id | undefined) =>
  useLiveQuery(() => (tournamentId ? db.history.where("tournamentId").equals(tournamentId).count() : 0), [tournamentId]);

const byName = <T extends { name: string }>(xs: T[]) => xs.sort((a, b) => a.name.localeCompare(b.name));
export const useGroups = () => useLiveQuery(() => db.groups.toArray().then(byName), []);
export const useGroup = (id: Id | undefined) => useLiveQuery(() => (id ? db.groups.get(id) : undefined), [id]);
export const useTemplates = () => useLiveQuery(() => db.templates.toArray().then(byName), []);
export const saveGroup = withLibraryBackup((g: PlayerGroup) => db.groups.put(g));
export const deleteGroup = withLibraryBackup((id: Id) => db.groups.delete(id));
export const saveTemplate = withLibraryBackup((t: Template) => db.templates.put(t));
export const deleteTemplate = withLibraryBackup((id: Id) => db.templates.delete(id));

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined;
}
export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value });

interface Backup {
  app: "padel";
  version: 1;
  exportedAt: string;
  players: Player[];
  tournaments: Tournament[];
  groups?: PlayerGroup[];
  templates?: Template[];
}

export async function exportBackup(): Promise<Blob> {
  const backup: Backup = {
    app: "padel",
    version: 1,
    exportedAt: new Date().toISOString(),
    players: await db.players.toArray(),
    tournaments: await db.tournaments.toArray(),
    groups: await db.groups.toArray(),
    templates: await db.templates.toArray(),
  };
  return new Blob([JSON.stringify(backup)], { type: "application/json" });
}

/** Merges a backup in; records with the same id are replaced. */
export async function importBackup(file: File): Promise<{ players: number; tournaments: number }> {
  const data = JSON.parse(await file.text()) as Partial<Backup>;
  if (data.app !== "padel" || !Array.isArray(data.players) || !Array.isArray(data.tournaments)) {
    throw new Error("This isn't a Padel Night backup file");
  }
  await db.transaction("rw", [db.players, db.tournaments, db.groups, db.templates], async () => {
    await db.players.bulkPut(data.players ?? []);
    await db.tournaments.bulkPut(data.tournaments ?? []);
    await db.groups.bulkPut(data.groups ?? []);
    await db.templates.bulkPut(data.templates ?? []);
  });
  return { players: data.players.length, tournaments: data.tournaments.length };
}
