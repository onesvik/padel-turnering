import { bracketEntrants, bracketRounds } from "./schedule";
import { outcome } from "./scoring";
import { individualStandings, teamStandings } from "./standings";
import { bronzeMatch, champion, playoffMatches } from "./tournament";
import { type Id, isLeague, isTeamFormat, type Match, type Side, type Tournament } from "./types";

/** Saved players by id; guests by name, so they still show up as partners. */
export type PersonKey = string;

export interface Relation {
  key: PersonKey;
  name: string;
  matches: number;
  won: number;
  lost: number;
}

export interface TournamentLine {
  tournamentId: Id;
  name: string;
  date: string;
  matches: number;
  won: number;
  pointsFor: number;
  pointsAgainst: number;
  /** 1-based finish; undefined when the format has no full ranking (knockout exits). */
  rank?: number;
  fieldSize: number;
  finished: boolean;
}

export interface PlayerStats {
  tournaments: number;
  titles: number;
  matches: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  partners: Relation[];
  opponents: Relation[];
  history: TournamentLine[];
  /** Every match, oldest first. */
  form: ("won" | "drawn" | "lost")[];
}

interface Appearance {
  t: Tournament;
  m: Match;
  side: Side;
}

function keyOf(t: Tournament, pid: Id): { key: PersonKey; name: string } {
  const p = t.participants.find((pp) => pp.id === pid);
  if (!p) return { key: `?${pid}`, name: "?" };
  return { key: p.playerId ?? `guest:${p.name.toLowerCase()}`, name: p.name };
}

function appearances(playerId: Id, tournaments: readonly Tournament[]): Appearance[] {
  const out: Appearance[] = [];
  const ordered = [...tournaments].sort((x, y) => x.date.localeCompare(y.date) || x.createdAt - y.createdAt);
  for (const t of ordered) {
    const mine = new Set(t.participants.filter((p) => p.playerId === playerId).map((p) => p.id));
    if (!mine.size) continue;
    for (const m of t.matches) {
      if (!m.result || m.result.walkover) continue;
      if (m.a.some((id) => mine.has(id))) out.push({ t, m, side: "a" });
      else if (m.b.some((id) => mine.has(id))) out.push({ t, m, side: "b" });
    }
  }
  return out;
}

function finishRank(t: Tournament, pids: Set<Id>): number | undefined {
  if (!isTeamFormat(t.format)) {
    const i = individualStandings(t).findIndex((l) => pids.has(l.id));
    return i === -1 ? undefined : i + 1;
  }
  const teamIds = new Set(
    t.matches.flatMap((m) => [
      m.a.some((id) => pids.has(id)) ? m.teamA : undefined,
      m.b.some((id) => pids.has(id)) ? m.teamB : undefined,
    ]),
  );
  t.teams.forEach((tm) => tm.memberIds.some((id) => pids.has(id)) && teamIds.add(tm.id));
  if (isLeague(t.format)) {
    const i = teamStandings(t).findIndex((l) => teamIds.has(l.id));
    return i === -1 ? undefined : i + 1;
  }
  // Places 1–4 come from the A playoff: final, then the 3rd place match.
  const winner = champion(t);
  if (!winner || !t.bracket) return undefined;
  if (teamIds.has(winner)) return 1;
  const finalists = bracketEntrants(t.bracket, playoffMatches(t, "A"), bracketRounds(t.bracket) - 1);
  if (finalists.some((id) => id && teamIds.has(id))) return 2;
  const bronze = bronzeMatch(t, "A");
  if (!bronze?.result) return undefined;
  const bronzeWinner = outcome(bronze.result) === "a" ? bronze.teamA : bronze.teamB;
  if (bronzeWinner && teamIds.has(bronzeWinner)) return 3;
  return [bronze.teamA, bronze.teamB].some((id) => id && teamIds.has(id)) ? 4 : undefined;
}

/** `hidden`: saved players left out of stats; they never show up as partners or opponents. */
export function playerStats(playerId: Id, tournaments: readonly Tournament[], hidden?: ReadonlySet<Id>): PlayerStats {
  const stats: PlayerStats = {
    tournaments: 0,
    titles: 0,
    matches: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    partners: [],
    opponents: [],
    history: [],
    form: [],
  };
  const partners = new Map<PersonKey, Relation>();
  const opponents = new Map<PersonKey, Relation>();
  const bump = (map: Map<PersonKey, Relation>, t: Tournament, pid: Id, o: "won" | "lost" | "drawn") => {
    const { key, name } = keyOf(t, pid);
    if (hidden?.has(key)) return;
    const r = map.get(key) ?? { key, name, matches: 0, won: 0, lost: 0 };
    r.matches++;
    if (o === "won") r.won++;
    if (o === "lost") r.lost++;
    map.set(key, r);
  };

  const byTournament = new Map<Id, TournamentLine>();
  for (const { t, m, side } of appearances(playerId, tournaments)) {
    const result = m.result!;
    const other: Side = side === "a" ? "b" : "a";
    const res = outcome(result);
    const o = res === "draw" ? "drawn" : res === side ? "won" : "lost";
    stats.matches++;
    stats[o]++;
    stats.form.push(o);
    stats.pointsFor += result[side];
    stats.pointsAgainst += result[other];

    const mineIds = new Set(t.participants.filter((p) => p.playerId === playerId).map((p) => p.id));
    for (const pid of m[side]) if (!mineIds.has(pid)) bump(partners, t, pid, o);
    for (const pid of m[other]) bump(opponents, t, pid, o);

    const line = byTournament.get(t.id) ?? {
      tournamentId: t.id,
      name: t.name,
      date: t.date,
      matches: 0,
      won: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      fieldSize: isTeamFormat(t.format) ? t.teams.length : t.participants.length,
      rank: finishRank(t, mineIds),
      finished: t.status === "finished",
    };
    line.matches++;
    if (o === "won") line.won++;
    line.pointsFor += result[side];
    line.pointsAgainst += result[other];
    byTournament.set(t.id, line);
  }

  stats.history = [...byTournament.values()].sort((x, y) => x.date.localeCompare(y.date));
  stats.tournaments = stats.history.length;
  stats.titles = stats.history.filter((h) => h.finished && h.rank === 1).length;
  stats.partners = [...partners.values()].sort((x, y) => y.matches - x.matches);
  stats.opponents = [...opponents.values()].sort((x, y) => y.matches - x.matches);
  return stats;
}

/** Places for an already sorted list, where equal keys share a place: 1010, 1010, 1000 → 1, 1, 3. */
export function sharedPlaces<T>(sorted: readonly T[], key: (x: T) => number | string): number[] {
  const places: number[] = [];
  sorted.forEach((x, i) => places.push(i > 0 && key(x) === key(sorted[i - 1]!) ? places[i - 1]! : i + 1));
  return places;
}

export const winRate = (r: { matches: number; won: number }) => (r.matches ? r.won / r.matches : 0);

/**
 * Dynamic duo ("best": most wins over losses together) or kryptonite ("worst": most losses over
 * wins against). Undefined when nobody is ahead on that side. Ties go to the more extreme win
 * rate, then to whoever you've played the most.
 */
export function standout(relations: readonly Relation[], pick: "best" | "worst"): Relation | undefined {
  const sign = pick === "best" ? 1 : -1;
  const net = (r: Relation) => sign * (r.won - r.lost);
  return relations
    .filter((r) => net(r) > 0)
    .sort((x, y) => net(y) - net(x) || sign * (winRate(y) - winRate(x)) || y.matches - x.matches)[0];
}

export interface HeadToHead {
  against: { matches: number; aWon: number; bWon: number; drawn: number };
  together: { matches: number; won: number };
}

export function headToHead(aId: Id, bId: Id, tournaments: readonly Tournament[]): HeadToHead {
  const h: HeadToHead = { against: { matches: 0, aWon: 0, bWon: 0, drawn: 0 }, together: { matches: 0, won: 0 } };
  for (const t of tournaments) {
    const ids = (playerId: Id) => new Set(t.participants.filter((p) => p.playerId === playerId).map((p) => p.id));
    const as = ids(aId);
    const bs = ids(bId);
    if (!as.size || !bs.size) continue;
    for (const m of t.matches) {
      if (!m.result || m.result.walkover) continue;
      const sideOf = (set: Set<Id>): Side | undefined =>
        m.a.some((id) => set.has(id)) ? "a" : m.b.some((id) => set.has(id)) ? "b" : undefined;
      const sa = sideOf(as);
      const sb = sideOf(bs);
      if (!sa || !sb) continue;
      const o = outcome(m.result);
      if (sa === sb) {
        h.together.matches++;
        if (o === sa) h.together.won++;
      } else {
        h.against.matches++;
        if (o === "draw") h.against.drawn++;
        else if (o === sa) h.against.aWon++;
        else h.against.bWon++;
      }
    }
  }
  return h;
}
