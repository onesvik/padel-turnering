import Dexie, { type EntityTable } from "dexie";
import type { PlayerGroup, Template } from "../domain/presets";
import type { Id, Player, Tournament } from "../domain/types";

/** An earlier version of a tournament, for undo. */
export interface Snapshot {
  id?: number;
  tournamentId: Id;
  at: number;
  tournament: Tournament;
}

export interface Setting {
  key: string;
  value: unknown;
}

/** A record changed here that the club server hasn't heard about yet. */
export interface Outbox {
  key: string;
  kind: SyncKind;
  id: Id;
  at: number;
}

/** Settings that belong to the club and are shared with its devices, one record per setting. */
export type ClubSetting = { id: "departments"; departments: string[] };

export type SyncKind = "players" | "tournaments" | "groups" | "templates" | "club";

/** A deleted record, here or on another device in the club, kept so it can be put back. */
export interface Trashed {
  key: string;
  kind: SyncKind;
  id: Id;
  name: string;
  deletedAt: number;
  data: unknown;
}

/** Browser storage for now. Everything goes through ./store, so a cloud backend can replace this later. */
export const db = new Dexie("padel") as Dexie & {
  players: EntityTable<Player, "id">;
  tournaments: EntityTable<Tournament, "id">;
  settings: EntityTable<Setting, "key">;
  groups: EntityTable<PlayerGroup, "id">;
  templates: EntityTable<Template, "id">;
  history: EntityTable<Snapshot, "id">;
  outbox: EntityTable<Outbox, "key">;
  club: EntityTable<ClubSetting, "id">;
  trash: EntityTable<Trashed, "key">;
};

db.version(1).stores({
  players: "id, name",
  tournaments: "id, date, status",
  settings: "key",
});

db.version(2).stores({
  groups: "id, name",
  templates: "id, name",
});

db.version(3).stores({
  history: "++id, tournamentId",
});

db.version(4).stores({
  outbox: "key",
});

db.version(5).stores({
  club: "id",
});

db.version(6).stores({
  trash: "key, deletedAt",
});

const keepTrashed = 100;

/** Call inside a transaction that includes db.trash. Keeps the newest {@link keepTrashed}. */
export async function moveToTrash(kind: SyncKind, row: { id: Id; name?: string } | undefined) {
  if (!row) return;
  await db.trash.put({ key: `${kind}:${row.id}`, kind, id: row.id, name: row.name ?? row.id, deletedAt: Date.now(), data: row });
  const old = await db.trash.orderBy("deletedAt").reverse().offset(keepTrashed).primaryKeys();
  if (old.length) await db.trash.bulkDelete(old);
}
