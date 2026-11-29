import Dexie, { type EntityTable } from "dexie";
import type { PlayerGroup, Template } from "../domain/presets";
import type { Player, Tournament } from "../domain/types";

export interface Setting {
  key: string;
  value: unknown;
}

/** Browser storage for now. Everything goes through ./store, so a cloud backend can replace this later. */
export const db = new Dexie("padel") as Dexie & {
  players: EntityTable<Player, "id">;
  tournaments: EntityTable<Tournament, "id">;
  settings: EntityTable<Setting, "key">;
  groups: EntityTable<PlayerGroup, "id">;
  templates: EntityTable<Template, "id">;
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
