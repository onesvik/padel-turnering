import { type EloRating, eloStart, expectedScore } from "./elo";
import { outcome } from "./scoring";
import { individualStandings, teamStandings } from "./standings";
import { champion, teamName } from "./tournament";
import { type Id, isTeamFormat, type Match, type Tournament } from "./types";

/** One match worth mentioning: the side it's about first, scores in that order. */
export interface MatchNote {
  match: Match;
  /** Names of the side the note is about (the winners, or the underdog in a near upset). */
  us: string;
  them: string;
  score: [number, number];
  draw: boolean;
}

export interface Report {
  /** Champion (groups) or top of the table; undefined before anything is played. */
  winner?: string;
  /** Top of the table; for groups, the group stage across all groups. */
  standings: { name: string; pointsFor: number; pointsAgainst: number; won: number; drawn: number; lost: number }[];
  /** How many more lines there are below the ones listed. */
  more: number;
  /** Saved players who gained the most Elo in this tournament, biggest first (gains only). */
  eloGains: { name: string; gain: number; rating: number }[];
  closest?: MatchNote;
  biggest?: MatchNote;
  /** The biggest Elo upset; `chance` is the winners' expected score before the match. */
  upset?: MatchNote & { chance: number };
  /** No upset, but the underdog that came closest; `chance` is their expected score. */
  nearUpset?: MatchNote & { chance: number };
  /** Players (individual formats) or teams that won every match, with at least two played. */
  undefeated: string[];
}

const topCount = 5;
const gainCount = 3;
/** A favourite at 55 % isn't much of an upset; below this the winners were real underdogs. */
const upsetBelow = 0.45;

const nameOf = (t: Tournament, pid: Id) => t.participants.find((p) => p.id === pid)?.name ?? "?";

function sideName(t: Tournament, m: Match, side: "a" | "b") {
  const teamId = side === "a" ? m.teamA : m.teamB;
  return teamId ? teamName(t, teamId) : m[side].map((pid) => nameOf(t, pid)).join(" og ");
}

/**
 * The winners' expected score before the match, from the Elo replay (each rated player's rating
 * before it; unrated players count 1000). Undefined when the match wasn't rated.
 */
function expectedFor(t: Tournament, m: Match, ratings: ReadonlyMap<Id, EloRating>) {
  const before = new Map<Id, number>();
  for (const p of t.participants) {
    const step = p.playerId && ratings.get(p.playerId)?.history.find((s) => s.matchId === m.id);
    if (step) before.set(p.id, step.before);
  }
  if (before.size === 0) return undefined;
  const avg = (ids: readonly Id[]) => ids.reduce((s, id) => s + (before.get(id) ?? eloStart), 0) / ids.length;
  return { a: avg(m.a), b: avg(m.b) };
}

export function tournamentReport(t: Tournament, ratings: ReadonlyMap<Id, EloRating>): Report {
  const team = isTeamFormat(t.format);
  const lines = team ? teamStandings(t) : individualStandings(t);
  const played = lines.filter((l) => l.played > 0);
  const label = (id: Id) => (team ? teamName(t, id) : nameOf(t, id));

  const winner =
    t.format === "groups" ? (champion(t) ? teamName(t, champion(t)) : undefined) : played[0] && label(played[0].id);

  const standings = played.slice(0, topCount).map((l) => ({
    name: label(l.id),
    pointsFor: l.pointsFor,
    pointsAgainst: l.pointsAgainst,
    won: l.won,
    drawn: l.drawn,
    lost: l.lost,
  }));

  const eloGains = t.participants
    .flatMap((p) => {
      const steps = p.playerId ? (ratings.get(p.playerId)?.history.filter((s) => s.tournamentId === t.id) ?? []) : [];
      const last = steps.at(-1);
      if (!last) return [];
      const gain = Math.round(last.after - steps[0]!.before);
      return gain > 0 ? [{ name: p.name, gain, rating: Math.round(last.after) }] : [];
    })
    .sort((x, y) => y.gain - x.gain)
    .slice(0, gainCount);

  const decided = t.matches.filter((m) => m.result && !m.result.walkover);
  const note = (m: Match, side: "a" | "b"): MatchNote => {
    const other = side === "a" ? "b" : "a";
    const r = m.result!;
    return { match: m, us: sideName(t, m, side), them: sideName(t, m, other), score: [r[side], r[other]], draw: outcome(r) === "draw" };
  };
  const winnerSide = (m: Match) => (outcome(m.result!) === "b" ? "b" : "a");
  const diff = (m: Match) => Math.abs(m.result!.a - m.result!.b);
  const total = (m: Match) => m.result!.a + m.result!.b;
  const share = (m: Match) => diff(m) / (total(m) || 1);

  // Closest: smallest difference, and the longer match when level.
  const closestMatch = [...decided].sort((x, y) => diff(x) - diff(y) || total(y) - total(x))[0];
  const biggestMatch = [...decided].sort((x, y) => share(y) - share(x))[0];

  let upset: Report["upset"];
  let nearUpset: Report["nearUpset"];
  for (const m of decided) {
    const e = expectedFor(t, m, ratings);
    if (!e || outcome(m.result!) === "draw") continue;
    const w = winnerSide(m);
    const l = w === "a" ? "b" : "a";
    const chance = expectedScore(e[w], e[l]);
    if (chance < upsetBelow && (!upset || chance < upset.chance)) upset = { ...note(m, w), chance };
    const underdog = 1 - chance;
    if (underdog < upsetBelow && (!nearUpset || diff(m) < diff(nearUpset.match))) nearUpset = { ...note(m, l), chance: underdog };
  }

  // Undefeated: everyone who played at least twice and never lost or drew, counting playoffs for teams.
  const undefeated: string[] = [];
  if (team) {
    for (const tm of t.teams) {
      const ms = decided.filter((m) => m.teamA === tm.id || m.teamB === tm.id);
      if (ms.length >= 2 && ms.every((m) => outcome(m.result!) === (m.teamA === tm.id ? "a" : "b"))) undefeated.push(teamName(t, tm.id));
    }
  } else {
    for (const l of played) if (l.played >= 2 && l.lost === 0 && l.drawn === 0) undefeated.push(nameOf(t, l.id));
  }

  return {
    winner,
    standings,
    more: Math.max(0, played.length - topCount),
    eloGains,
    closest: closestMatch && note(closestMatch, winnerSide(closestMatch)),
    biggest: biggestMatch && biggestMatch !== closestMatch && diff(biggestMatch) > 0 ? note(biggestMatch, winnerSide(biggestMatch)) : undefined,
    upset,
    nearUpset: upset ? undefined : nearUpset,
    undefeated,
  };
}
