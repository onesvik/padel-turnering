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
import { individualStandings, teamStandings } from "./standings";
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

export const newId = () => crypto.randomUUID();

export interface NewTournament {
  name: string;
  date: string;
  format: Format;
  scoring: Scoring;
  courts: string[];
  /** In team formats, consecutive entries form a team (0+1, 2+3, …). */
  players: { playerId?: Id; name: string }[];
  groupCount?: number;
  advancePerGroup?: number;
  playoffB?: boolean;
  thirdPlace?: boolean;
}

export function createTournament(input: NewTournament, rng: Rng = Math.random): Tournament {
  const participants: Participant[] = input.players.map((p) => ({ ...p, id: newId(), active: true }));
  const teams: Team[] = [];
  if (isTeamFormat(input.format)) {
    for (let i = 0; i + 1 < participants.length; i += 2) {
      teams.push({ id: newId(), memberIds: [participants[i]!.id, participants[i + 1]!.id], withdrawn: false });
    }
    if (input.format === "groups") {
      const groupCount = input.groupCount ?? 1;
      teams.forEach((team, i) => {
        const row = Math.floor(i / groupCount);
        const col = i % groupCount;
        team.group = row % 2 === 0 ? col : groupCount - 1 - col;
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
  if (!knockoutStarted(t)) return pendingPairs(t).length ? "round" : "knockout";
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

  if (!knockoutStarted(t)) {
    const stage: Stage = t.format === "groups" ? "group" : "main";
    const played = countPlayed(t, (m) => [m.teamA, m.teamB].filter((x): x is Id => !!x));
    const pairs = roundRobinRound(pendingPairs(t), played, courts, rng);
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

  // Knockout: each playoff moves to its next bracket round once the previous one is decided.
  // A and B run side by side; the 3rd place match goes alongside the final.
  const matches: Match[] = [];
  const byes: Id[] = [];
  const knockoutMatch = (x: Id, y: Id, extra: Partial<Match>) => {
    const m = { ...teamMatch(t, x, y, index, 0, "knockout"), ...extra };
    const wx = team(t, x)?.withdrawn;
    const wy = team(t, y)?.withdrawn;
    if (wx || wy) {
      m.result = { a: 0, b: 0, walkover: wx ? "b" : "a" };
      m.court = -1;
    }
    matches.push(m);
  };
  for (const playoff of playoffs(t)) {
    const bracket = bracketOf(t, playoff)!;
    const pm = playoffMatches(t, playoff);
    const bracketRound = new Set(pm.filter((m) => !m.bronze).map((m) => m.bracketRound)).size;
    if (bracketRound < bracketRounds(bracket)) {
      const entrants = bracketEntrants(bracket, pm, bracketRound);
      if (!entrants.some((e) => e === undefined)) {
        for (let slot = 0; slot * 2 < entrants.length; slot++) {
          const x = entrants[slot * 2];
          const y = entrants[slot * 2 + 1];
          if (x && y) knockoutMatch(x, y, { playoff, bracketRound, slot });
          else if (x || y) byes.push((x ?? y)!);
        }
      }
    }
    const losers = t.thirdPlace && !bronzeMatch(t, playoff) ? semiLosers(t, playoff) : undefined;
    if (losers) knockoutMatch(losers[0], losers[1], { playoff, bronze: true, bracketRound: bracketRounds(bracket) - 1 });
  }
  if (matches.length === 0) return t;
  // More matches than courts (A and B playoffs together): the rest wait off court (-1) as "next up".
  let court = 0;
  for (const m of matches) if (m.court !== -1) m.court = court < courts ? court++ : -1;
  return withRound(t, "knockout", byes, matches);
}

/**
 * Top `advancePerGroup` of each group go to the A playoff, everyone else to the B playoff
 * (when on). Seeded group winners first, then runners-up, … → A1 v B2, B1 v A2.
 */
export function startKnockout(t: Tournament, rng: Rng = Math.random): Tournament {
  const groups = t.groupCount ?? 1;
  const advance = t.advancePerGroup ?? 2;
  const tables = Array.from({ length: groups }, (_, g) =>
    teamStandings(t, g).filter((l) => !team(t, l.id)?.withdrawn),
  );
  const seedsFor = (from: number, to: number) => {
    const seeds: Id[] = [];
    for (let rank = from; rank < to; rank++) {
      for (const table of tables) {
        const line = table[rank];
        if (line) seeds.push(line.id);
      }
    }
    return seeds;
  };
  const seedsA = seedsFor(0, advance);
  if (seedsA.length < 2) return t;
  const seedsB = t.playoffB ? seedsFor(advance, Math.max(...tables.map((tb) => tb.length))) : [];
  return nextRound(
    { ...t, bracket: buildBracket(seedsA), bracketB: seedsB.length >= 2 ? buildBracket(seedsB) : undefined },
    rng,
  );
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

// ---------- scores and clock ----------

export function setResult(t: Tournament, matchId: Id, result: Result | undefined): Tournament {
  return { ...t, matches: t.matches.map((m) => (m.id === matchId ? { ...m, result } : m)) };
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
  const newTeam: Team = { id: newId(), memberIds: [p1.id, p2.id], withdrawn: false, group };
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
 * A team leaves. Its unplayed matches go to the opponents as walkovers: every
 * round-robin opponent it hasn't met, or its current knockout opponent.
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

  const stage: Stage = t.format === "groups" ? "group" : "main";
  const kept = t.matches.filter((m) => m.result || !involved(m));
  const next: Tournament = { ...t, teams, matches: kept };
  const leaving = team(t, teamId)!;
  const awarded: Match[] = activeTeams(next)
    .filter((tm) => (t.format !== "groups" || tm.group === leaving.group) && !hasMet(next, teamId, tm.id))
    .map((tm) => walkover(teamMatch(t, teamId, tm.id, -1, -1, stage)));
  return { ...next, matches: [...kept, ...awarded] };
}

export const finish = (t: Tournament): Tournament => ({ ...t, status: "finished" });
export const reopen = (t: Tournament): Tournament => ({ ...t, status: "active" });
