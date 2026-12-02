import {
  americanoPairings,
  bracketEntrants,
  bracketRounds,
  buildBracket,
  mexicanoPairings,
  pickByes,
  type Rng,
  roundRobinRound,
  shuffle,
} from "./schedule";
import { outcome } from "./scoring";
import { individualStandings, type Line, teamStandings } from "./standings";
import {
  type Format,
  type Id,
  isTeamFormat,
  type Match,
  type Participant,
  type Playoff,
  type Result,
  type Round,
  type Scoring,
  type Stage,
  type Team,
  type Tournament,
} from "./types";

/**
 * Random id. crypto.randomUUID only exists on https and localhost, so opening the app from
 * another machine over plain http (http://192.168.x.x:4173) falls back to getRandomValues.
 */
export const newId = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export interface NewTournament {
  name: string;
  date: string;
  format: Format;
  scoring: Scoring;
  courts: string[];
  /** In team formats, consecutive entries form a team (0+1, 2+3, …). */
  players: { playerId?: Id; name: string }[];
  groupCount?: number;
  /** groups format: the group of each team, in team order. Dealt out evenly when left out. */
  groups?: number[];
  advancePerGroup?: number;
  playoffB?: boolean;
  thirdPlace?: boolean;
  noPlayoffs?: boolean;
  booking?: { from: string; until: string; roundMinutes: number };
}

export function createTournament(input: NewTournament, rng: Rng = Math.random): Tournament {
  const participants: Participant[] = input.players.map((p) => ({ ...p, id: newId(), active: true }));
  const teams: Team[] = [];
  if (isTeamFormat(input.format)) {
    for (let i = 0; i + 1 < participants.length; i += 2) {
      teams.push({ id: newId(), memberIds: [participants[i]!.id, participants[i + 1]!.id], withdrawn: false, lot: rng() });
    }
    if (input.format === "groups") {
      const groupCount = input.groupCount ?? 1;
      teams.forEach((team, i) => {
        const row = Math.floor(i / groupCount);
        const col = i % groupCount;
        const chosen = input.groups?.[i];
        team.group = chosen !== undefined && chosen < groupCount ? chosen : row % 2 === 0 ? col : groupCount - 1 - col;
      });
    }
  }
  const t: Tournament = {
    id: newId(),
    name: input.name,
    date: input.date,
    format: input.format,
    scoring: input.scoring,
    courts: input.courts,
    participants,
    teams,
    rounds: [],
    matches: [],
    groupCount: input.format === "groups" ? (input.groupCount ?? 1) : undefined,
    advancePerGroup: input.format === "groups" ? (input.advancePerGroup ?? 2) : undefined,
    playoffB: input.format === "groups" ? input.playoffB : undefined,
    thirdPlace: input.format === "groups" ? input.thirdPlace : undefined,
    noPlayoffs: input.format === "groups" && input.noPlayoffs ? true : undefined,
    booking: input.booking,
    status: "active",
    createdAt: Date.now(),
  };
  return nextRound(t, rng);
}

// ---------- queries ----------

export const currentRound = (t: Tournament): Round | undefined => t.rounds.at(-1);

export const roundMatches = (t: Tournament, round: number) => t.matches.filter((m) => m.round === round);

export function isRoundComplete(t: Tournament, round: number) {
  return roundMatches(t, round).every((m) => m.result);
}

export const participant = (t: Tournament, id: Id) => t.participants.find((p) => p.id === id);
export const team = (t: Tournament, id: Id | undefined) => t.teams.find((tm) => tm.id === id);

export function teamName(t: Tournament, id: Id | undefined): string {
  const tm = team(t, id);
  if (!tm) return "—";
  return tm.name || tm.memberIds.map((pid) => participant(t, pid)?.name ?? "?").join(" & ");
}

const activeTeams = (t: Tournament) => t.teams.filter((tm) => !tm.withdrawn);

const hasMet = (t: Tournament, x: Id, y: Id) =>
  t.matches.some(
    (m) => m.stage !== "knockout" && ((m.teamA === x && m.teamB === y) || (m.teamA === y && m.teamB === x)),
  );

/** Round-robin pairs still to play (fixed teams, or within each group). */
export function pendingPairs(t: Tournament): [Id, Id][] {
  const teams = activeTeams(t);
  const out: [Id, Id][] = [];
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const x = teams[i]!;
      const y = teams[j]!;
      if (t.format === "groups" && x.group !== y.group) continue;
      if (!hasMet(t, x.id, y.id)) out.push([x.id, y.id]);
    }
  }
  return out;
}

/**
 * Planned order of round-robin matches (circle method per group, groups interleaved), so that
 * wherever the organizer stops the group stage, everyone has played about as many matches.
 */
export function fixtureOrder(t: Tournament): Map<string, number> {
  const order = new Map<string, number>();
  const groups = t.format === "groups" ? (t.groupCount ?? 1) : 1;
  for (let g = 0; g < groups; g++) {
    const ids: (Id | null)[] = activeTeams(t)
      .filter((tm) => t.format !== "groups" || tm.group === g)
      .map((tm) => tm.id);
    if (ids.length % 2) ids.push(null);
    const n = ids.length;
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const x = ids[i];
        const y = ids[n - 1 - i];
        if (x && y) order.set(pairKey(x, y), r * 10_000 + i * 100 + g);
      }
      ids.splice(1, 0, ids.pop() ?? null);
    }
  }
  return order;
}

export const pairKey = (x: Id, y: Id) => (x < y ? `${x}|${y}` : `${y}|${x}`);

export const knockoutStarted = (t: Tournament) => t.bracket !== undefined;

export type NextStep = "round" | "wait" | "knockout" | "done";

/** What the organizer can do next. */
export function nextStep(t: Tournament): NextStep {
  if (t.status === "finished") return "done";
  const cur = currentRound(t);
  if (cur && !isRoundComplete(t, cur.index)) return "wait";
  if (t.format === "americano" || t.format === "mexicano") {
    return t.participants.filter((p) => p.active).length >= 4 ? "round" : "done";
  }
  if (t.format === "teams") return pendingPairs(t).length ? "round" : "done";
  if (t.format === "teamMexicano") return activeTeams(t).length >= 2 ? "round" : "done";
  if (!knockoutStarted(t)) return pendingPairs(t).length ? "round" : t.noPlayoffs ? "done" : "knockout";
  return playoffs(t).every((p) => playoffDone(t, p)) ? "done" : "round";
}

// ---------- playoffs ----------

export const playoffs = (t: Tournament): Playoff[] => (t.bracketB ? ["A", "B"] : t.bracket ? ["A"] : []);
export const bracketOf = (t: Tournament, p: Playoff) => (p === "A" ? t.bracket : t.bracketB);
export const playoffMatches = (t: Tournament, p: Playoff) =>
  t.matches.filter((m) => m.stage === "knockout" && (m.playoff ?? "A") === p);

/** Winner of a playoff's final, once it's decided. */
export function playoffWinner(t: Tournament, p: Playoff): Id | undefined {
  const b = bracketOf(t, p);
  if (!b) return undefined;
  const final = bracketEntrants(b, playoffMatches(t, p), bracketRounds(b));
  return final.length === 1 ? (final[0] ?? undefined) : undefined;
}

/** Winner of the A playoff. */
export const champion = (t: Tournament) => playoffWinner(t, "A");

/** Who won: the playoff champions, the top team, or the top player; empty if nobody has played. */
export function winners(t: Tournament): Participant[] {
  const members = (teamId: Id | undefined) => (team(t, teamId)?.memberIds ?? []).flatMap((id) => participant(t, id) ?? []);
  if (t.format === "groups") return members(champion(t));
  if (isTeamFormat(t.format)) {
    const top = teamStandings(t)[0];
    return top?.played ? members(top.id) : [];
  }
  const top = individualStandings(t)[0];
  return top?.played ? [participant(t, top.id)].flatMap((p) => p ?? []) : [];
}

/** Semi-finals actually played (not byes) in a playoff. */
function semis(t: Tournament, p: Playoff): Match[] {
  const b = bracketOf(t, p);
  if (!b || bracketRounds(b) < 2) return [];
  return playoffMatches(t, p).filter((m) => !m.bronze && m.bracketRound === bracketRounds(b) - 2);
}

/** The two semi-final losers, once both semis are decided. Undefined when a semi was a bye. */
function semiLosers(t: Tournament, p: Playoff): [Id, Id] | undefined {
  const s = semis(t, p);
  if (s.length !== 2 || s.some((m) => !m.result)) return undefined;
  const loser = (m: Match) => (outcome(m.result!) === "a" ? m.teamB : m.teamA);
  const [x, y] = s.map(loser);
  return x && y ? [x, y] : undefined;
}

export const bronzeMatch = (t: Tournament, p: Playoff) => playoffMatches(t, p).find((m) => m.bronze);

function playoffDone(t: Tournament, p: Playoff) {
  if (!playoffWinner(t, p)) return false;
  if (!t.thirdPlace || semis(t, p).length < 2) return true;
  return !!bronzeMatch(t, p)?.result;
}

// ---------- round generation ----------

function countPlayed(t: Tournament, key: (m: Match) => Id[]) {
  const played = new Map<Id, number>();
  for (const m of t.matches) for (const id of key(m)) played.set(id, (played.get(id) ?? 0) + 1);
  return played;
}

function countByes(t: Tournament) {
  const byes = new Map<Id, number>();
  for (const r of t.rounds) for (const id of r.byes) byes.set(id, (byes.get(id) ?? 0) + 1);
  return byes;
}

function teamMatch(t: Tournament, x: Id, y: Id, round: number, court: number, stage: Stage): Match {
  const a = team(t, x)!;
  const b = team(t, y)!;
  return { id: newId(), round, court, a: [...a.memberIds], b: [...b.memberIds], teamA: x, teamB: y, stage };
}

function withRound(t: Tournament, stage: Stage, byes: Id[], matches: Match[]): Tournament {
  if (matches.length === 0) return t;
  const round: Round = { index: t.rounds.length, stage, byes, clock: { elapsedMs: 0 } };
  return { ...t, rounds: [...t.rounds, round], matches: [...t.matches, ...matches] };
}

/** Adds the next round. Returns `t` unchanged when there's nothing to schedule. */
export function nextRound(t: Tournament, rng: Rng = Math.random): Tournament {
  const index = t.rounds.length;
  const courts = Math.max(1, t.courts.length);

  if (t.format === "americano" || t.format === "mexicano") {
    const active = t.participants.filter((p) => p.active).map((p) => p.id);
    const slots = Math.min(courts, Math.floor(active.length / 4));
    if (slots === 0) return t;
    const played = countPlayed(t, (m) => [...m.a, ...m.b]);
    const byes = pickByes(active, active.length - slots * 4, played, countByes(t), rng);
    const playing = active.filter((id) => !byes.includes(id));
    let pairings;
    if (t.format === "americano" || index === 0) {
      pairings = t.format === "americano" ? americanoPairings(playing, t.matches, rng) : mexicanoPairings(shuffle(playing, rng));
    } else {
      const rank = individualStandings(t).map((l) => l.id);
      pairings = mexicanoPairings([...playing].sort((x, y) => rank.indexOf(x) - rank.indexOf(y)));
    }
    const matches = pairings.map((p, court): Match => ({ id: newId(), round: index, court, a: p.a, b: p.b, stage: "main" }));
    return withRound(t, "main", byes, matches);
  }

  if (t.format === "teamMexicano") {
    // Teams that have played the most sit out when courts are short; the rest meet by the
    // table, 1 v 2, 3 v 4 (random in the first round).
    const ids = activeTeams(t).map((tm) => tm.id);
    const slots = Math.min(courts, Math.floor(ids.length / 2));
    if (slots === 0) return t;
    const played = countPlayed(t, (m) => [m.teamA, m.teamB].filter((x): x is Id => !!x));
    const byes = pickByes(ids, ids.length - slots * 2, played, countByes(t), rng);
    const rank = teamStandings(t).map((l) => l.id);
    const playing = ids.filter((id) => !byes.includes(id));
    const order = index === 0 ? shuffle(playing, rng) : playing.sort((x, y) => rank.indexOf(x) - rank.indexOf(y));
    const matches: Match[] = [];
    for (let i = 0; i + 1 < order.length; i += 2) matches.push(teamMatch(t, order[i]!, order[i + 1]!, index, matches.length, "main"));
    return withRound(t, "main", byes, matches);
  }

  if (!knockoutStarted(t)) {
    const stage: Stage = t.format === "groups" ? "group" : "main";
    const played = countPlayed(t, (m) => [m.teamA, m.teamB].filter((x): x is Id => !!x));
    const pairs = roundRobinRound(pendingPairs(t), played, courts, rng, fixtureOrder(t));
    const busy = new Set(pairs.flat());
    const byes = activeTeams(t)
      .filter((tm) => !busy.has(tm.id))
      .map((tm) => tm.id);
    return withRound(
      t,
      stage,
      byes,
      pairs.map(([x, y], court) => teamMatch(t, x, y, index, court, stage)),
    );
  }

  // Knockout: every match whose two teams are known is ready. Each round takes as many as
  // there are courts: earlier stages first (furthest from the final), finals before 3rd place
  // matches, and the B playoff before the A playoff, so the A final comes last.
  interface Ready {
    playoff: Playoff;
    x: Id;
    y: Id;
    bracketRound: number;
    left: number;
    slot?: number;
    bronze?: boolean;
  }
  const ready: Ready[] = [];
  for (const playoff of playoffs(t)) {
    const bracket = bracketOf(t, playoff)!;
    const pm = playoffMatches(t, playoff);
    const total = bracketRounds(bracket);
    for (let r = 0; r < total; r++) {
      const entrants = bracketEntrants(bracket, pm, r);
      for (let slot = 0; slot * 2 < entrants.length; slot++) {
        const x = entrants[slot * 2];
        const y = entrants[slot * 2 + 1];
        if (!x || !y || pm.some((m) => !m.bronze && m.bracketRound === r && m.slot === slot)) continue;
        ready.push({ playoff, x, y, bracketRound: r, left: total - r, slot });
      }
    }
    const losers = t.thirdPlace && !bronzeMatch(t, playoff) ? semiLosers(t, playoff) : undefined;
    if (losers) ready.push({ playoff, x: losers[0], y: losers[1], bracketRound: total - 1, left: 1, bronze: true });
  }
  ready.sort(
    (p, q) =>
      q.left - p.left ||
      Number(!!p.bronze) - Number(!!q.bronze) ||
      (p.playoff === q.playoff ? 0 : p.playoff === "B" ? -1 : 1) ||
      (p.slot ?? 0) - (q.slot ?? 0),
  );
  const matches: Match[] = [];
  let court = 0;
  for (const r of ready) {
    const wx = team(t, r.x)?.withdrawn;
    const wy = team(t, r.y)?.withdrawn;
    const walkover = wx || wy;
    if (!walkover && court >= courts) continue;
    const m: Match = {
      ...teamMatch(t, r.x, r.y, index, walkover ? -1 : court++, "knockout"),
      playoff: r.playoff,
      bracketRound: r.bracketRound,
      slot: r.slot,
      bronze: r.bronze,
    };
    if (walkover) m.result = { a: 0, b: 0, walkover: wx ? "b" : "a" };
    matches.push(m);
  }
  return withRound(t, "knockout", [], matches);
}

/**
 * Top `advancePerGroup` of each group go to the A playoff, everyone else to the B playoff
 * (when on). Seeds go by group position, and teams with the same position are compared across
 * groups per match played (points, difference, points scored, lot), so the best group winner
 * is seed 1 and meets the weakest qualifier. First-round pairs from the same group are
 * swapped with a team of the same position where possible.
 */
export function startKnockout(t: Tournament, rng: Rng = Math.random): Tournament {
  const groups = t.groupCount ?? 1;
  const advance = t.advancePerGroup ?? 2;
  const tables = Array.from({ length: groups }, (_, g) =>
    teamStandings(t, g).filter((l) => !team(t, l.id)?.withdrawn),
  );
  const perMatch = (n: number, played: number) => (played ? n / played : 0);
  const compare = (x: Line, y: Line) =>
    perMatch(y.won * 2 + y.drawn, y.played) - perMatch(x.won * 2 + x.drawn, x.played) ||
    perMatch(y.pointsFor - y.pointsAgainst, y.played) - perMatch(x.pointsFor - x.pointsAgainst, x.played) ||
    perMatch(y.pointsFor, y.played) - perMatch(x.pointsFor, x.played) ||
    (team(t, x.id)?.lot ?? 0) - (team(t, y.id)?.lot ?? 0);
  const tiersFor = (from: number, to: number) => {
    const tiers: Id[][] = [];
    for (let rank = from; rank < to; rank++) {
      const tier = tables.flatMap((table) => {
        const line = table[rank];
        return line ? [line] : [];
      });
      tier.sort(compare);
      if (tier.length) tiers.push(tier.map((l) => l.id));
    }
    return tiers;
  };
  const bracketFrom = (tiers: Id[][]) => {
    const seeds = tiers.flat();
    if (seeds.length < 2) return undefined;
    const bracket = buildBracket(seeds);
    const groupOf = (id: Id | null) => (id ? team(t, id)?.group : undefined);
    const tierOf = (id: Id) => tiers.findIndex((tier) => tier.includes(id));
    const clash = (i: number) => {
      const x = bracket[i - (i % 2)];
      const y = bracket[i - (i % 2) + 1];
      return !!x && !!y && groupOf(x) === groupOf(y);
    };
    for (let i = 1; i < bracket.length; i += 2) {
      if (!clash(i)) continue;
      const low = bracket[i]!;
      for (let j = 1; j < bracket.length; j += 2) {
        const other = bracket[j];
        if (j === i || !other || tierOf(other) !== tierOf(low)) continue;
        [bracket[i], bracket[j]] = [other, low];
        if (!clash(i) && !clash(j)) break;
        [bracket[i], bracket[j]] = [low, other];
      }
    }
    return bracket;
  };
  const tiersA = tiersFor(0, advance);
  const tiersB = t.playoffB ? tiersFor(advance, Math.max(...tables.map((tb) => tb.length))) : [];
  // A single team left for the B playoff has nobody to play; it joins the A playoff as the lowest seed.
  if (tiersB.flat().length === 1) tiersA.push(tiersB.flat());
  const bracket = bracketFrom(tiersA);
  if (!bracket) return t;
  const rest = tiersB.flat().length >= 2 ? bracketFrom(tiersB) : undefined;
  return nextRound({ ...t, bracket, bracketB: rest }, rng);
}

/** Throws the current round away and draws it again (only before any score is in). */
export function redrawRound(t: Tournament, rng: Rng = Math.random): Tournament {
  const cur = currentRound(t);
  if (!cur || roundMatches(t, cur.index).some((m) => m.result)) return t;
  const without: Tournament = {
    ...t,
    rounds: t.rounds.slice(0, -1),
    matches: t.matches.filter((m) => m.round !== cur.index),
  };
  return nextRound(without, rng);
}

/**
 * Swaps two participants in the current round of an individual format: between courts, between
 * sides, or with someone sitting out. Courts that already have a result stay as they are.
 */
export function swapPlayers(t: Tournament, x: Id, y: Id): Tournament {
  const cur = currentRound(t);
  if (!cur || x === y || isTeamFormat(t.format) || cur.stage === "knockout") return t;
  const matches = roundMatches(t, cur.index);
  const locked = (id: Id) => matches.some((m) => m.result && [...m.a, ...m.b].includes(id));
  const placed = (id: Id) => cur.byes.includes(id) || matches.some((m) => [...m.a, ...m.b].includes(id));
  if (locked(x) || locked(y) || !placed(x) || !placed(y)) return t;
  const other = (id: Id) => (id === x ? y : id === y ? x : id);
  const pair = (ids: [Id, Id]) => ids.map(other) as [Id, Id];
  return {
    ...t,
    rounds: t.rounds.map((r) => (r.index === cur.index ? { ...r, byes: r.byes.map(other) } : r)),
    matches: t.matches.map((m) => {
      if (m.round !== cur.index || ![...m.a, ...m.b].some((id) => id === x || id === y)) return m;
      return { ...m, a: pair(m.a), b: pair(m.b), live: undefined };
    }),
  };
}

/**
 * Swaps two teams in the current round of a team format: between courts, between sides, or with
 * a team sitting out. Courts with a result stay as they are. In groups, both teams must be in the
 * same group, and in a round robin the swap can't make a match that has already been played.
 */
export function swapTeams(t: Tournament, x: Id, y: Id): Tournament {
  const cur = currentRound(t);
  if (!cur || x === y || !isTeamFormat(t.format) || cur.stage === "knockout") return t;
  if (t.format === "groups" && team(t, x)?.group !== team(t, y)?.group) return t;
  const matches = roundMatches(t, cur.index);
  const sides = (m: Match) => [m.teamA, m.teamB];
  const locked = (id: Id) => matches.some((m) => m.result && sides(m).includes(id));
  const placed = (id: Id) => cur.byes.includes(id) || matches.some((m) => sides(m).includes(id));
  if (locked(x) || locked(y) || !placed(x) || !placed(y)) return t;
  const other = (id: Id) => (id === x ? y : id === y ? x : id);
  const earlier: Tournament = { ...t, matches: t.matches.filter((m) => m.round !== cur.index) };
  const changed = matches.filter((m) => sides(m).some((id) => id === x || id === y));
  const roundRobin = t.format === "teams" || t.format === "groups";
  if (roundRobin && changed.some((m) => hasMet(earlier, other(m.teamA!), other(m.teamB!)))) return t;
  return {
    ...t,
    rounds: t.rounds.map((r) => (r.index === cur.index ? { ...r, byes: r.byes.map(other) } : r)),
    matches: t.matches.map((m) =>
      changed.includes(m) ? { ...teamMatch(t, other(m.teamA!), other(m.teamB!), m.round, m.court, m.stage), id: m.id } : m,
    ),
  };
}

// ---------- scores and clock ----------

export function setResult(t: Tournament, matchId: Id, result: Result | undefined): Tournament {
  return { ...t, matches: t.matches.map((m) => (m.id === matchId ? { ...m, result, live: undefined } : m)) };
}

export function setLive(t: Tournament, matchId: Id, live: { a: number; b: number } | undefined): Tournament {
  return { ...t, matches: t.matches.map((m) => (m.id === matchId ? { ...m, live } : m)) };
}

function updateRound(t: Tournament, index: number, fn: (r: Round) => Round): Tournament {
  return { ...t, rounds: t.rounds.map((r) => (r.index === index ? fn(r) : r)) };
}

export function clockElapsed(r: Round, now = Date.now()) {
  const c = r.clock ?? { elapsedMs: 0 };
  return c.elapsedMs + (c.startedAt ? now - c.startedAt : 0);
}

export const startClock = (t: Tournament, index: number, now = Date.now()) =>
  updateRound(t, index, (r) => ({ ...r, clock: { elapsedMs: r.clock?.elapsedMs ?? 0, startedAt: now } }));

export const pauseClock = (t: Tournament, index: number, now = Date.now()) =>
  updateRound(t, index, (r) => ({ ...r, clock: { elapsedMs: clockElapsed(r, now) } }));

export const resetClock = (t: Tournament, index: number) =>
  updateRound(t, index, (r) => ({ ...r, clock: { elapsedMs: 0 } }));

// ---------- people changes mid-tournament ----------

export function addParticipant(t: Tournament, p: { playerId?: Id; name: string }): Tournament {
  return { ...t, participants: [...t.participants, { ...p, id: newId(), active: true }] };
}

/** Individual formats: a removed player keeps their results but isn't drawn again. */
export function setActive(t: Tournament, id: Id, active: boolean): Tournament {
  return { ...t, participants: t.participants.map((p) => (p.id === id ? { ...p, active } : p)) };
}

export function renameParticipant(t: Tournament, id: Id, name: string): Tournament {
  return { ...t, participants: t.participants.map((p) => (p.id === id ? { ...p, name } : p)) };
}

export function renameTeam(t: Tournament, id: Id, name: string): Tournament {
  return { ...t, teams: t.teams.map((tm) => (tm.id === id ? { ...tm, name: name || undefined } : tm)) };
}

/** Team formats, before the knockout: a new pair joins (smallest group in groups format). */
export function addTeam(t: Tournament, players: [{ playerId?: Id; name: string }, { playerId?: Id; name: string }]) {
  const [p1, p2] = players.map((p) => ({ ...p, id: newId(), active: true })) as [Participant, Participant];
  let group: number | undefined;
  if (t.format === "groups") {
    const sizes = Array.from({ length: t.groupCount ?? 1 }, (_, g) => activeTeams(t).filter((tm) => tm.group === g).length);
    group = sizes.indexOf(Math.min(...sizes));
  }
  const newTeam: Team = { id: newId(), memberIds: [p1.id, p2.id], withdrawn: false, group, lot: Math.random() };
  return { ...t, participants: [...t.participants, p1, p2], teams: [...t.teams, newTeam] };
}

/** Swap one team member for someone else from now on; played matches keep who played. */
export function substitute(t: Tournament, teamId: Id, outId: Id, incoming: { playerId?: Id; name: string }) {
  const sub: Participant = { ...incoming, id: newId(), active: true };
  const swap = (ids: [Id, Id]): [Id, Id] => ids.map((id) => (id === outId ? sub.id : id)) as [Id, Id];
  return {
    ...t,
    participants: [...t.participants.map((p) => (p.id === outId ? { ...p, active: false } : p)), sub],
    teams: t.teams.map((tm) => (tm.id === teamId ? { ...tm, memberIds: swap(tm.memberIds) } : tm)),
    matches: t.matches.map((m) =>
      m.result ? m : { ...m, a: m.teamA === teamId ? swap(m.a) : m.a, b: m.teamB === teamId ? swap(m.b) : m.b },
    ),
  };
}

/**
 * A team leaves. In a round robin it simply isn't drawn again: its unscored matches are
 * dropped, matches already played still count, and the rest of the group carries on
 * without repeats (tables are per match, so nobody needs walkovers). In the playoffs its
 * opponent goes through on a walkover.
 */
export function withdrawTeam(t: Tournament, teamId: Id): Tournament {
  const teams = t.teams.map((tm) => (tm.id === teamId ? { ...tm, withdrawn: true } : tm));
  const involved = (m: Match) => m.teamA === teamId || m.teamB === teamId;
  const walkover = (m: Match): Match => ({
    ...m,
    result: { a: 0, b: 0, walkover: m.teamA === teamId ? "b" : "a" },
  });

  if (knockoutStarted(t)) {
    return { ...t, teams, matches: t.matches.map((m) => (involved(m) && !m.result ? walkover(m) : m)) };
  }

  return { ...t, teams, matches: t.matches.filter((m) => m.result || !involved(m)) };
}

/** Courts from the next round on; matches already drawn keep their court (or wait if it's gone). */
export const setCourts = (t: Tournament, courts: string[]): Tournament => ({ ...t, courts });

export const finish = (t: Tournament): Tournament => ({ ...t, status: "finished" });
export const reopen = (t: Tournament): Tournament => ({ ...t, status: "active" });
