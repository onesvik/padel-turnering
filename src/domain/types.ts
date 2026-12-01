export type Id = string;

export interface Player {
  id: Id;
  name: string;
  nickname?: string;
  email?: string;
  /** Resized JPEG as a data URL. */
  photo?: string;
  hand?: "left" | "right";
  /** The side of the court they like to play, facing the net. */
  side?: "left" | "right";
  /** Free text, e.g. their department at work. Grouped ignoring case and spaces at the ends. */
  department?: string;
  /** The racket they play with, or "rental" when they borrow one at the court. */
  racket?: Racket | "rental";
  /**
   * When the player chose to be left out of Elo and stats. Dates are YYYY-MM-DD; `until` is
   * exclusive and missing while they're still out. Kept as periods so leaving changes nothing
   * that was played before.
   */
  leftOut?: { from: string; until?: string }[];
  createdAt: number;
}

/** Department key for filtering: "Sales " and "sales" are the same department. */
export const departmentKey = (d: string | undefined) => d?.trim().toLowerCase() || undefined;

/** Departments in use, sorted, each spelled the way it was first written. */
export function departments(players: readonly Pick<Player, "department">[]): { key: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const p of players) {
    const key = departmentKey(p.department);
    if (key && !seen.has(key)) seen.set(key, p.department!.trim());
  }
  return [...seen].map(([key, name]) => ({ key, name })).sort((x, y) => x.name.localeCompare(y.name));
}

/** True while the player is left out of Elo and stats. */
export const isLeftOut = (p: Pick<Player, "leftOut"> | undefined) => !!p?.leftOut?.some((o) => o.until === undefined);

/** Whether the player was in the Elo system on a tournament date. */
export const ratedOn = (p: Pick<Player, "leftOut"> | undefined, date: string) =>
  !p?.leftOut?.some((o) => o.from <= date && (o.until === undefined || date < o.until));

/** Starts or ends a left-out period today. */
export function setLeftOut(p: Pick<Player, "leftOut"> | undefined, out: boolean, today: string): Player["leftOut"] {
  const periods = p?.leftOut ?? [];
  if (out === isLeftOut(p)) return p?.leftOut;
  if (out) return [...periods, { from: today }];
  // Back in: close the open period, dropping it if it started today (nothing was missed).
  return periods.flatMap((o) => (o.until !== undefined ? [o] : o.from >= today ? [] : [{ ...o, until: today }]));
}

export type RacketShape = "round" | "teardrop" | "diamond";

export interface Racket {
  brand?: string;
  model?: string;
  shape?: RacketShape;
}

/** "Bullpadel Vertex 04 · diamond", "Rental racket", or undefined. */
export function racketLabel(racket: Player["racket"]): string | undefined {
  if (racket === "rental") return "Rental racket";
  if (!racket) return undefined;
  const name = [racket.brand, racket.model].filter(Boolean).join(" ");
  return [name, racket.shape].filter(Boolean).join(" · ") || undefined;
}

/**
 * - americano / mexicano: new partner every round, ranked per player.
 * - teams: fixed partners, every team meets every team ("Team Americano").
 * - teamMexicano: fixed partners, teams meet by the table each round (1 v 2, 3 v 4).
 * - groups: fixed partners, round robin in groups, then playoffs.
 */
export type Format = "americano" | "mexicano" | "teams" | "teamMexicano" | "groups";

/**
 * - points/games "total": a fixed number of points is played (e.g. 24 → 15-9).
 * - points/games "first-to": first side to reach the target wins.
 * - time: play until the round clock runs out, then enter the score.
 */
export type Scoring =
  | { kind: "points"; target: number; mode: "total" | "first-to" }
  | { kind: "games"; target: number; mode: "total" | "first-to" }
  | { kind: "sets"; bestOf: 1 | 3 | 5; gamesPerSet: number }
  | { kind: "time"; minutes: number; unit: "points" | "games" | "sets" };

/** Someone playing in one tournament. Guests have no playerId. */
export interface Participant {
  id: Id;
  playerId?: Id;
  name: string;
  active: boolean;
}

export interface Team {
  id: Id;
  memberIds: [Id, Id];
  name?: string;
  withdrawn: boolean;
  group?: number;
  /** Drawn at the start; the last tiebreaker in the tables. */
  lot?: number;
}

export type Side = "a" | "b";

export interface Result {
  /** Points or games won by each side. For sets: total games. */
  a: number;
  b: number;
  sets?: [number, number][];
  /** Set when a side won without playing. */
  walkover?: Side;
  /** Chosen by the organizer when the score is level (e.g. decided on the point in the last game). */
  winner?: Side;
}

export type Stage = "main" | "group" | "knockout";

/** Groups format: A playoff for the top of each group, B playoff for the rest. */
export type Playoff = "A" | "B";

export interface Match {
  id: Id;
  /** Index into Tournament.rounds; -1 for walkovers awarded outside a round. */
  round: number;
  /** Index into Tournament.courts; -1 when not on a court (a walkover, or waiting for a free court). */
  court: number;
  a: [Id, Id];
  b: [Id, Id];
  teamA?: Id;
  teamB?: Id;
  stage: Stage;
  /** Knockout only: bracket round (0 = first) and pair index within it. */
  bracketRound?: number;
  slot?: number;
  /** Knockout only; matches from before B playoffs existed have none and count as A. */
  playoff?: Playoff;
  /** The 3rd place match between the semi-final losers. */
  bronze?: boolean;
  result?: Result;
  /** Score being counted on court, before it's saved as the result. */
  live?: { a: number; b: number };
}

export interface Round {
  index: number;
  stage: Stage;
  /** Participant ids (individual formats) or team ids sitting out. */
  byes: Id[];
  /** Round clock for time-based scoring. */
  clock?: { startedAt?: number; elapsedMs: number };
}

export interface Tournament {
  id: Id;
  name: string;
  /** ISO date, yyyy-mm-dd. */
  date: string;
  format: Format;
  scoring: Scoring;
  courts: string[];
  participants: Participant[];
  teams: Team[];
  rounds: Round[];
  matches: Match[];
  /** groups format only. */
  groupCount?: number;
  advancePerGroup?: number;
  /** A playoff seeding (team ids, null = bye), set when the knockout starts. */
  bracket?: (Id | null)[];
  /** B playoff seeding, for the teams that didn't reach the A playoff. */
  bracketB?: (Id | null)[];
  /** groups format: send everyone not in the A playoff to a B playoff. */
  playoffB?: boolean;
  /** groups format: semi-final losers play for 3rd place. */
  thirdPlace?: boolean;
  /** groups format: just the group stage, no playoffs. */
  noPlayoffs?: boolean;
  /** Court booking, to tell when the playoffs must start. */
  booking?: { from: string; until: string; roundMinutes: number };
  status: "active" | "finished";
  createdAt: number;
}

export const isTeamFormat = (format: Format) => format !== "americano" && format !== "mexicano";
export const isIndividual = (format: Format) => !isTeamFormat(format);
/** Fixed partners ranked in one table, no playoffs. */
export const isLeague = (format: Format) => format === "teams" || format === "teamMexicano";
