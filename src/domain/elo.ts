import { outcome } from "./scoring";
import type { Id, Match, Tournament } from "./types";

/**
 * Elo for padel doubles. Fixed rules, the same for everyone:
 * - Everyone starts at 1000. A team's rating is the average of its two players.
 * - Expected = 1 / (1 + 10^((opponents - us) / 400)); result is 1 for a win, 0.5 for a draw, 0 for a loss.
 * - Margin = difference / total of what was counted (points, or games; total games for sets), 0..1.
 * - Change = 40 × (1 + margin) × (result − expected). Both partners get it, the opponents get minus it.
 * The winner always gains, the loser always loses, a bigger margin moves more, and an upset moves
 * more than a win by the favourite. Walkovers don't count.
 *
 * Ratings aren't stored: they're replayed from every finished match, oldest first, so every
 * device gets the same numbers and a corrected result fixes everything after it.
 */
export const eloStart = 1000;
export const eloK = 40;

export const expectedScore = (us: number, them: number) => 1 / (1 + 10 ** ((them - us) / 400));

/** 0 for a level score, 1 for a whitewash. Never negative (a sets win can have fewer games). */
export function margin(winner: number, loser: number) {
  const total = winner + loser;
  return total > 0 ? Math.max(0, (winner - loser) / total) : 0;
}

/**
 * Rating change for side a (side b gets the opposite), or undefined when the match doesn't count.
 * `teamA`/`teamB` are the sides' average ratings before the match.
 */
export function eloChange(match: Pick<Match, "result">, teamA: number, teamB: number): number | undefined {
  const r = match.result;
  if (!r || r.walkover) return undefined;
  const won = outcome(r);
  const score = won === "a" ? 1 : won === "b" ? 0 : 0.5;
  const m = won === "a" ? margin(r.a, r.b) : won === "b" ? margin(r.b, r.a) : 0;
  return eloK * (1 + m) * (score - expectedScore(teamA, teamB));
}

export interface EloStep {
  tournamentId: Id;
  matchId: Id;
  date: string;
  before: number;
  after: number;
}

export interface EloRating {
  rating: number;
  matches: number;
  /** Every rated match, oldest first. */
  history: EloStep[];
}

export interface EloOptions {
  /**
   * False when this player isn't in the Elo system on that date (opted out). They then count as a
   * fixed 1000 for the others and their own rating stands still. Defaults to everyone rated.
   */
  isRated?: (playerId: Id, date: string) => boolean;
}

/** Tournaments oldest first: by date, then by when they were created. */
const chronological = (ts: readonly Tournament[]) =>
  [...ts].sort((x, y) => x.date.localeCompare(y.date) || x.createdAt - y.createdAt);

/**
 * Replays every finished match and returns each saved player's rating. Guests (no saved player)
 * count as a fixed 1000 and get no rating.
 */
export function computeElo(tournaments: readonly Tournament[], options: EloOptions = {}): Map<Id, EloRating> {
  const isRated = options.isRated ?? (() => true);
  const ratings = new Map<Id, EloRating>();
  const get = (playerId: Id) => {
    let r = ratings.get(playerId);
    if (!r) ratings.set(playerId, (r = { rating: eloStart, matches: 0, history: [] }));
    return r;
  };

  for (const t of chronological(tournaments)) {
    const playerOf = new Map(t.participants.map((p) => [p.id, p.playerId]));
    for (const m of t.matches) {
      // Who's on court and rated today; everyone else is a fixed 1000.
      const side = (ids: readonly Id[]) =>
        ids.map((pid) => {
          const playerId = playerOf.get(pid);
          return playerId && isRated(playerId, t.date) ? get(playerId) : undefined;
        });
      const a = side(m.a);
      const b = side(m.b);
      const avg = (xs: (EloRating | undefined)[]) => xs.reduce((s, x) => s + (x?.rating ?? eloStart), 0) / xs.length;
      if (a.length === 0 || b.length === 0) continue;
      const change = eloChange(m, avg(a), avg(b));
      if (change === undefined) continue;
      for (const [players, delta] of [
        [a, change],
        [b, -change],
      ] as const) {
        for (const p of players) {
          if (!p) continue;
          const before = p.rating;
          p.rating += delta;
          p.matches++;
          p.history.push({ tournamentId: t.id, matchId: m.id, date: t.date, before, after: p.rating });
        }
      }
    }
  }
  return ratings;
}
