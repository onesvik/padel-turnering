import { useLiveQuery } from "dexie-react-hooks";
import type { PlayerGroup, Template } from "../domain/presets";
import type { Id, Player, Tournament } from "../domain/types";
import { backupLibrarySoon, backupMilestone } from "./backup";
import { type ClubSetting, db, moveToTrash, type SyncKind, type Trashed } from "./db";
import { enqueue, enqueueMany } from "./sync";

const tables = { players: db.players, tournaments: db.tournaments, groups: db.groups, templates: db.templates, club: db.club };
type Table = typeof db.players;

/** Deletes everywhere in the club, keeping a copy in Recently deleted. */
async function remove(kind: SyncKind, id: Id) {
  const table = tables[kind] as Table;
  await db.transaction("rw", [table, db.trash, db.history], async () => {
    await moveToTrash(kind, await table.get(id));
    await table.delete(id);
    if (kind === "tournaments") await db.history.where("tournamentId").equals(id).delete();
  });
  await enqueue(kind, id);
}

export const useTrash = () => useLiveQuery(() => db.trash.orderBy("deletedAt").reverse().toArray(), []);

/** Puts a deleted record back, on every device in the club. */
export async function restoreTrashed(t: Trashed) {
  await db.transaction("rw", [tables[t.kind], db.trash], async () => {
    await (tables[t.kind] as Table).put(t.data as Player);
    await db.trash.delete(t.key);
  });
  await enqueue(t.kind, t.id);
  if (t.kind !== "tournaments") backupLibrarySoon();
}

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

export const savePlayer = withLibraryBackup(async (p: Player) => {
  await db.players.put(p);
  await enqueue("players", p.id);
});
export const deletePlayer = withLibraryBackup((id: Id) => remove("players", id));
export async function saveTournament(t: Tournament) {
  await db.tournaments.put(t);
  await enqueue("tournaments", t.id);
}

export const deleteTournament = (id: Id) => remove("tournaments", id);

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
  if (!previous || !next || next === previous) return;
  // The clock and live score taps aren't undoable, but the other devices still need them.
  await enqueue("tournaments", id);
  if (undoable) backupMilestone(previous, next);
}

/** Puts back the version before the last change. */
export async function undo(tournamentId: Id) {
  await db.transaction("rw", db.tournaments, db.history, async () => {
    const last = await db.history.where("tournamentId").equals(tournamentId).last();
    if (!last?.id) return;
    await db.tournaments.put(last.tournament);
    await db.history.delete(last.id);
  });
  await enqueue("tournaments", tournamentId);
}

export const useUndoCount = (tournamentId: Id | undefined) =>
  useLiveQuery(() => (tournamentId ? db.history.where("tournamentId").equals(tournamentId).count() : 0), [tournamentId]);

const byName = <T extends { name: string }>(xs: T[]) => xs.sort((a, b) => a.name.localeCompare(b.name));
export const useGroups = () => useLiveQuery(() => db.groups.toArray().then(byName), []);
export const useGroup = (id: Id | undefined) => useLiveQuery(() => (id ? db.groups.get(id) : undefined), [id]);
export const useTemplates = () => useLiveQuery(() => db.templates.toArray().then(byName), []);
export const saveGroup = withLibraryBackup(async (g: PlayerGroup) => {
  await db.groups.put(g);
  await enqueue("groups", g.id);
});
export const deleteGroup = withLibraryBackup((id: Id) => remove("groups", id));
export const saveTemplate = withLibraryBackup(async (t: Template) => {
  await db.templates.put(t);
  await enqueue("templates", t.id);
});
export const deleteTemplate = withLibraryBackup((id: Id) => remove("templates", id));

/** The club's own list of departments, or empty when the club hasn't made one (players then type freely). */
export const useDepartmentList = () =>
  useLiveQuery(() => db.club.get("departments").then((r) => r?.departments ?? []), []);

/** Saves the list trimmed, without blanks or the same name twice (ignoring case), sorted. */
export async function saveDepartmentList(names: string[]) {
  const seen = new Map<string, string>();
  for (const n of names.map((x) => x.trim()).filter(Boolean)) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  await db.club.put({ id: "departments", departments: [...seen.values()].sort((a, b) => a.localeCompare(b)) });
  await enqueue("club", "departments");
}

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
  club?: ClubSetting[];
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
    club: await db.club.toArray(),
  };
  return new Blob([JSON.stringify(backup)], { type: "application/json" });
}

/** Merges a backup in; records with the same id are replaced. */
export async function importBackup(file: File): Promise<{ players: number; tournaments: number }> {
  const data = JSON.parse(await file.text()) as Partial<Backup>;
  if (data.app !== "padel" || !Array.isArray(data.players) || !Array.isArray(data.tournaments)) {
    throw new Error("This isn't a padELO backup file");
  }
  await db.transaction("rw", [db.players, db.tournaments, db.groups, db.templates, db.club], async () => {
    await db.players.bulkPut(data.players ?? []);
    await db.tournaments.bulkPut(data.tournaments ?? []);
    await db.groups.bulkPut(data.groups ?? []);
    await db.templates.bulkPut(data.templates ?? []);
    await db.club.bulkPut(data.club ?? []);
  });
  await Promise.all([
    enqueueMany("players", data.players.map((x) => x.id)),
    enqueueMany("tournaments", data.tournaments.map((x) => x.id)),
    enqueueMany("groups", (data.groups ?? []).map((x) => x.id)),
    enqueueMany("templates", (data.templates ?? []).map((x) => x.id)),
    enqueueMany("club", (data.club ?? []).map((x) => x.id)),
  ]);
  return { players: data.players.length, tournaments: data.tournaments.length };
}
