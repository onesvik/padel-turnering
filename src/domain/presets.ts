import type { Format, Id, Player, Scoring } from "./types";

/** A named list of saved players, e.g. "Thursday crew". */
export interface PlayerGroup {
  id: Id;
  name: string;
  playerIds: Id[];
  createdAt: number;
}

/** A saved tournament setup. In team formats, playerIds is in pairing order. */
export interface Template {
  id: Id;
  name: string;
  format: Format;
  scoring: Scoring;
  courts: string[];
  groupCount?: number;
  advancePerGroup?: number;
  playoffB?: boolean;
  thirdPlace?: boolean;
  noPlayoffs?: boolean;
  booking?: { from: string; until: string; roundMinutes: number };
  playerIds?: Id[];
  createdAt: number;
}

/** Names separated by commas, semicolons or new lines; trimmed, without duplicates. */
export function parseNames(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,;\n\r]+/)) {
    const name = raw.replace(/\s+/g, " ").trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Matches names to saved players by name or nickname, ignoring case. */
export function matchNames(names: string[], players: Player[]): { matched: Player[]; unknown: string[] } {
  const matched: Player[] = [];
  const unknown: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    const p = players.find((pl) => pl.name.toLowerCase() === key || pl.nickname?.toLowerCase() === key);
    if (p) {
      if (!matched.includes(p)) matched.push(p);
    } else unknown.push(name);
  }
  return { matched, unknown };
}
