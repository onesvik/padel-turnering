import { outcome } from "./scoring";
import type { Id, Match, Side, Tournament } from "./types";

export interface Line {
  id: Id;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
}

export interface IndividualLine extends Line {
  average: number;
}

const emptyLine = (id: Id): Line => ({ id, played: 0, won: 0, drawn: 0, lost: 0, pointsFor: 0, pointsAgainst: 0 });

function record(line: Line, match: Match, side: Side) {
  const result = match.result;
  if (!result) return;
  const other: Side = side === "a" ? "b" : "a";
  const o = outcome(result);
  line.played++;
  if (o === "draw") line.drawn++;
  else if (o === side) line.won++;
  else line.lost++;
  if (!result.walkover) {
    line.pointsFor += result[side];
    line.pointsAgainst += result[other];
  }
}

/** Americano/Mexicano: ranked by average points per match, so late joiners aren't punished. */
export function individualStandings(t: Tournament): IndividualLine[] {
  const lines = new Map<Id, Line>(t.participants.map((p) => [p.id, emptyLine(p.id)]));
  for (const m of t.matches) {
    for (const side of ["a", "b"] as const) {
      for (const pid of m[side]) {
        const line = lines.get(pid);
        if (line) record(line, m, side);
      }
    }
  }
  return [...lines.values()]
    .filter((l) => l.played > 0 || t.participants.find((p) => p.id === l.id)?.active)
    .map((l) => ({ ...l, average: l.played ? l.pointsFor / l.played : 0 }))
    .sort(
      (x, y) =>
        y.average - x.average ||
        y.pointsFor - y.pointsAgainst - (x.pointsFor - x.pointsAgainst) ||
        y.won - x.won ||
        y.pointsFor - x.pointsFor,
    );
}

/**
 * Fixed teams and group stage, per match played so teams that played fewer matches aren't
 * behind: points (win 2, draw 1), then difference, then scored, then head-to-head, and
 * finally the lot drawn at the start. With equal matches played this is the same order as
 * totals. Withdrawn teams last.
 */
export function teamStandings(t: Tournament, group?: number): Line[] {
  const teams = t.teams.filter((team) => group === undefined || team.group === group);
  const lines = new Map<Id, Line>(teams.map((team) => [team.id, emptyLine(team.id)]));
  const matches = t.matches.filter((m) => m.stage !== "knockout" && m.result);
  for (const m of matches) {
    const a = m.teamA && lines.get(m.teamA);
    const b = m.teamB && lines.get(m.teamB);
    if (a) record(a, m, "a");
    if (b) record(b, m, "b");
  }
  const headToHead = (x: Id, y: Id) => {
    let score = 0;
    for (const m of matches) {
      if (!m.result) continue;
      const o = outcome(m.result);
      if (m.teamA === x && m.teamB === y) score += o === "a" ? 1 : o === "b" ? -1 : 0;
      if (m.teamA === y && m.teamB === x) score += o === "b" ? 1 : o === "a" ? -1 : 0;
    }
    return score;
  };
  const withdrawn = (id: Id) => (t.teams.find((tm) => tm.id === id)?.withdrawn ? 1 : 0);
  const lot = (id: Id) => t.teams.find((tm) => tm.id === id)?.lot ?? 0;
  return [...lines.values()].sort(
    (x, y) =>
      withdrawn(x.id) - withdrawn(y.id) ||
      pointsPerMatch(y) - pointsPerMatch(x) ||
      perMatch(y.pointsFor - y.pointsAgainst, y) - perMatch(x.pointsFor - x.pointsAgainst, x) ||
      perMatch(y.pointsFor, y) - perMatch(x.pointsFor, x) ||
      headToHead(y.id, x.id) ||
      lot(x.id) - lot(y.id),
  );
}

const perMatch = (n: number, l: Line) => (l.played ? n / l.played : 0);

/** Table points (win 2, draw 1) per match played. */
export const pointsPerMatch = (l: Line) => perMatch(l.won * 2 + l.drawn, l);
