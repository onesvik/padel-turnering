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
