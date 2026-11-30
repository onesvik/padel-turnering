import { outcome } from "./scoring";
import type { Id, Match } from "./types";

export type Rng = () => number;

/** Deterministic RNG for tests (mulberry32). */
export function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const pairKey = (x: Id, y: Id) => (x < y ? `${x}|${y}` : `${y}|${x}`);

class Counter {
  private counts = new Map<string, number>();
  add(x: Id, y: Id) {
    const k = pairKey(x, y);
    this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
  }
  get(x: Id, y: Id) {
    return this.counts.get(pairKey(x, y)) ?? 0;
  }
}

export interface Pairing {
  a: [Id, Id];
  b: [Id, Id];
}

/**
 * Who sits out: those who have played the most matches (so late joiners get in),
 * then those with the fewest byes so far, then random.
 */
export function pickByes(
  ids: readonly Id[],
  count: number,
  played: ReadonlyMap<Id, number>,
  byes: ReadonlyMap<Id, number>,
  rng: Rng,
): Id[] {
  if (count <= 0) return [];
  return shuffle(ids, rng)
    .sort((x, y) => (played.get(y) ?? 0) - (played.get(x) ?? 0) || (byes.get(x) ?? 0) - (byes.get(y) ?? 0))
    .slice(0, count);
}

/**
 * Americano: split players into groups of four (p0+p1 vs p2+p3) so that partners
 * repeat as rarely as possible, and opponents second to that. Random restarts plus
 * hill climbing over swaps; plenty for club-sized fields.
 */
export function americanoPairings(players: readonly Id[], history: readonly Match[], rng: Rng): Pairing[] {
  const partners = new Counter();
  const opponents = new Counter();
  for (const m of history) {
    if (m.result?.walkover) continue;
    partners.add(m.a[0], m.a[1]);
    partners.add(m.b[0], m.b[1]);
    for (const x of m.a) for (const y of m.b) opponents.add(x, y);
  }
  const groups = Math.floor(players.length / 4);
  const groupCost = (arr: Id[], g: number) => {
    const [p0, p1, p2, p3] = arr.slice(g * 4, g * 4 + 4) as [Id, Id, Id, Id];
    const partnerCost = partners.get(p0, p1) + partners.get(p2, p3);
    const opponentCost = opponents.get(p0, p2) + opponents.get(p0, p3) + opponents.get(p1, p2) + opponents.get(p1, p3);
    return partnerCost * 10 + opponentCost * 2;
  };
  const totalCost = (arr: Id[]) => {
    let c = 0;
    for (let g = 0; g < groups; g++) c += groupCost(arr, g);
    return c;
  };

  let best: Id[] = [];
  let bestCost = Infinity;
  const size = groups * 4;
  for (let restart = 0; restart < 30 && bestCost > 0; restart++) {
    const arr = shuffle(players, rng).slice(0, size);
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < size; i++) {
        for (let j = i + 1; j < size; j++) {
          const gi = Math.floor(i / 4);
          const gj = Math.floor(j / 4);
          const before = groupCost(arr, gi) + (gi === gj ? 0 : groupCost(arr, gj));
          [arr[i], arr[j]] = [arr[j] as Id, arr[i] as Id];
          const after = groupCost(arr, gi) + (gi === gj ? 0 : groupCost(arr, gj));
          if (after < before) improved = true;
          else [arr[i], arr[j]] = [arr[j] as Id, arr[i] as Id];
        }
      }
    }
    const cost = totalCost(arr);
    if (cost < bestCost) {
      bestCost = cost;
      best = arr;
    }
  }
  return chunk4(best).map(([p0, p1, p2, p3]) => ({ a: [p0, p1], b: [p2, p3] }));
}

/** Mexicano: by current ranking, groups of four play 1st+4th vs 2nd+3rd. */
export function mexicanoPairings(ranked: readonly Id[]): Pairing[] {
  return chunk4(ranked).map(([r1, r2, r3, r4]) => ({ a: [r1, r4], b: [r2, r3] }));
}

function chunk4(ids: readonly Id[]): [Id, Id, Id, Id][] {
  const out: [Id, Id, Id, Id][] = [];
  for (let i = 0; i + 4 <= ids.length; i += 4) out.push(ids.slice(i, i + 4) as [Id, Id, Id, Id]);
  return out;
}

/**
 * Next round of a round robin between teams, chosen from pairs that haven't met:
 * as many matches as courts allow, no team twice, teams with fewer matches first.
 */
export function roundRobinRound(
  pending: readonly [Id, Id][],
  played: ReadonlyMap<Id, number>,
  maxMatches: number,
  rng: Rng,
  /** Planned order (lower first); the first attempt follows it, later ones are random. */
  priority?: ReadonlyMap<string, number>,
): [Id, Id][] {
  let best: [Id, Id][] = [];
  let bestLoad = Infinity;
  const load = (pairs: [Id, Id][]) => pairs.reduce((s, [x, y]) => s + (played.get(x) ?? 0) + (played.get(y) ?? 0), 0);
  const rank = ([x, y]: [Id, Id]) => priority?.get(x < y ? `${x}|${y}` : `${y}|${x}`) ?? Infinity;
  for (let attempt = 0; attempt < 60; attempt++) {
    const order = (attempt === 0 && priority ? [...pending] : shuffle(pending, rng)).sort(
      (p, q) =>
        (played.get(p[0]) ?? 0) + (played.get(p[1]) ?? 0) - ((played.get(q[0]) ?? 0) + (played.get(q[1]) ?? 0)) ||
        (attempt === 0 ? rank(p) - rank(q) : 0),
    );
    const busy = new Set<Id>();
    const picked: [Id, Id][] = [];
    for (const [x, y] of order) {
      if (picked.length >= maxMatches) break;
      if (busy.has(x) || busy.has(y)) continue;
      picked.push([x, y]);
      busy.add(x);
      busy.add(y);
    }
    const l = load(picked);
    if (picked.length > best.length || (picked.length === best.length && l < bestLoad)) {
      best = picked;
      bestLoad = l;
    }
  }
  return best;
}

/** Bracket positions for seeds: 1 v 8, 4 v 5, 2 v 7, 3 v 6 … (0-based seed indices). */
export function seedOrder(size: number): number[] {
  let order = [0];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n - 1 - s]);
  }
  return order;
}

/** Seeds in order (best first) → first-round bracket; top seeds get the byes. */
export function buildBracket(seeds: readonly Id[]): (Id | null)[] {
  let size = 2;
  while (size < seeds.length) size *= 2;
  return seedOrder(size).map((i) => seeds[i] ?? null);
}

/**
 * Teams in bracket round `round`. null = empty slot (bye). undefined = still waiting
 * for the previous round's result.
 */
export function bracketEntrants(
  bracket: readonly (Id | null)[],
  matches: readonly Match[],
  round: number,
): (Id | null | undefined)[] {
  let entrants: (Id | null | undefined)[] = [...bracket];
  for (let r = 0; r < round; r++) {
    const next: (Id | null | undefined)[] = [];
    for (let slot = 0; slot * 2 < entrants.length; slot++) {
      const x = entrants[slot * 2];
      const y = entrants[slot * 2 + 1];
      if (x === undefined || y === undefined) next.push(undefined);
      else if (x === null || y === null) next.push(x ?? y);
      else {
        const m = matches.find((mm) => mm.stage === "knockout" && mm.bracketRound === r && mm.slot === slot);
        if (!m?.result) next.push(undefined);
        else {
          const o = outcome(m.result);
          next.push(o === "a" ? m.teamA : o === "b" ? m.teamB : undefined);
        }
      }
    }
    entrants = next;
  }
  return entrants;
}

export const bracketRounds = (bracket: readonly unknown[]) => Math.log2(bracket.length);

export function bracketRoundName(round: number, total: number): string {
  const left = total - round;
  if (left === 1) return "Final";
  if (left === 2) return "Semi-finals";
  if (left === 3) return "Quarter-finals";
  return `Round of ${2 ** left}`;
}
