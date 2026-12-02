import { describe, expect, it } from "vitest";
import { estimate, timing } from "./plan";
import { buildBracket, seeded } from "./schedule";
import { outcome, resultFromSets, validate } from "./scoring";
import { individualStandings, teamStandings } from "./standings";
import { headToHead, playerStats, sharedPlaces, standout } from "./stats";
import {
  addParticipant,
  champion,
  createTournament,
  currentRound,
  type NewTournament,
  nextRound,
  nextStep,
  pendingPairs,
  playoffWinner,
  roundMatches,
  setActive,
  setResult,
  startKnockout,
  swapPlayers,
  swapTeams,
  winners,
  withdrawTeam,
} from "./tournament";
import type { Match, Tournament } from "./types";

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, name: `P${i}` }));

const base = (over: Partial<NewTournament>): NewTournament => ({
  name: "Test",
  date: "2026-11-28",
  format: "americano",
  scoring: { kind: "points", target: 24, mode: "total" },
  courts: ["1", "2"],
  players: players(8),
  ...over,
});

/** Scores every open match in the current round; side a wins unless `bWins` says otherwise. */
function playRound(t: Tournament, bWins: (m: Match) => boolean = () => false): Tournament {
  const cur = currentRound(t);
  if (!cur) return t;
  for (const m of roundMatches(t, cur.index)) {
    if (m.result) continue;
    t = setResult(t, m.id, bWins(m) ? { a: 10, b: 14 } : { a: 14, b: 10 });
  }
  return t;
}

/** Plays rounds until the round robin is over. */
function playRoundRobin(t: Tournament, rng: () => number): Tournament {
  t = playRound(t);
  for (let i = 0; i < 30 && nextStep(t) === "round"; i++) t = playRound(nextRound(t, rng));
  return t;
}

const pairKey = (x: string, y: string) => [x, y].sort().join("|");

describe("dynamic duo and kryptonite", () => {
  const r = (key: string, won: number, lost: number) => ({ key, name: key, matches: won + lost, won, lost });
  it("go by wins over losses, not win rate", () => {
    const opponents = [r("once", 0, 1), r("often", 3, 7), r("even", 7, 7)];
    expect(standout(opponents, "worst")?.key).toBe("often");
    expect(standout([r("lucky", 1, 0), r("solid", 6, 2)], "best")?.key).toBe("solid");
  });
  it("is nobody when no one is ahead", () => {
    expect(standout([r("a", 2, 2), r("b", 3, 1)], "worst")).toBeUndefined();
  });
});

describe("winners", () => {
  it("is the top player in Americano and both partners in team formats", () => {
    const rng = seeded(4);
    const solo = playRound(createTournament(base({}), rng));
    expect(winners(solo).map((p) => p.id)).toEqual([individualStandings(solo)[0]!.id]);
    const teams = playRound(createTournament(base({ format: "teams" }), rng));
    expect(winners(teams)).toHaveLength(2);
    expect(winners(createTournament(base({}), rng))).toEqual([]);
  });
});

describe("shared places", () => {
  it("gives equal values the same place and skips the next", () => {
    expect(sharedPlaces([1010, 1010, 1000], (x) => x)).toEqual([1, 1, 3]);
    expect(sharedPlaces([5, 4, 4, 4, 3], (x) => x)).toEqual([1, 2, 2, 2, 5]);
  });
});

describe("swapping players by hand", () => {
  it("swaps across courts and with someone sitting out, but leaves scored courts alone", () => {
    const t = createTournament(base({ players: players(9) }), seeded(3));
    const [m1, m2] = roundMatches(t, 0);
    const bye = t.rounds[0]!.byes[0]!;
    const [n1, n2] = roundMatches(swapPlayers(t, m1!.a[0], m2!.b[1]), 0);
    expect(n1!.a[0]).toBe(m2!.b[1]);
    expect(n2!.b[1]).toBe(m1!.a[0]);

    const subbed = swapPlayers(t, bye, m1!.b[0]);
    expect(subbed.rounds[0]!.byes).toEqual([m1!.b[0]]);
    expect(roundMatches(subbed, 0)[0]!.b[0]).toBe(bye);

    const scored = setResult(t, m1!.id, { a: 13, b: 11 });
    expect(swapPlayers(scored, m1!.a[0], m2!.a[0])).toBe(scored);
  });
});

describe("swapping teams by hand", () => {
  const groups = (rng = seeded(31)) =>
    createTournament(base({ format: "groups", players: players(16), groupCount: 2, groups: [0, 0, 0, 0, 1, 1, 1, 1], courts: ["1", "2", "3"] }), rng);

  it("puts teams in the groups chosen at setup", () => {
    expect(groups().teams.map((tm) => tm.group)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it("swaps within a group, also with a team sitting out, but not across groups", () => {
    const t = groups();
    const group = (id: string | undefined) => t.teams.find((tm) => tm.id === id)!.group;
    const bye = t.rounds[0]!.byes[0]!;
    const m = roundMatches(t, 0).find((x) => group(x.teamA) === group(bye))!;
    const swapped = swapTeams(t, bye, m.teamA!);
    expect(swapped.rounds[0]!.byes).toContain(m.teamA);
    expect(swapped.rounds[0]!.byes).not.toContain(bye);
    const n = roundMatches(swapped, 0).find((x) => x.id === m.id)!;
    expect(n.teamA).toBe(bye);
    expect(n.a).toEqual(t.teams.find((tm) => tm.id === bye)!.memberIds);

    const across = roundMatches(t, 0).find((x) => group(x.teamA) !== group(m.teamA))!;
    expect(swapTeams(t, m.teamA!, across.teamA!)).toBe(t);
    const scored = setResult(t, m.id, { a: 13, b: 11 });
    expect(swapTeams(scored, bye, m.teamA!)).toBe(scored);
  });

  it("won't set up a round-robin match that has already been played", () => {
    const rng = seeded(32);
    let t = createTournament(base({ format: "teams", players: players(8), courts: ["1", "2"] }), rng);
    t = nextRound(playRound(t), rng);
    // 4 teams, so round 2 crosses round 1. Swapping the right two teams would replay round 1.
    const [n1, n2] = roundMatches(t, 1);
    const met = (x: string, y: string) => roundMatches(t, 0).some((m) => [m.teamA, m.teamB].includes(x) && [m.teamA, m.teamB].includes(y));
    const y = met(n1!.teamA!, n2!.teamA!) ? n2!.teamA! : n2!.teamB!;
    expect(swapTeams(t, n1!.teamB!, y)).toBe(t);
    expect(swapTeams(t, n1!.teamA!, n1!.teamB!)).not.toBe(t);
  });
});

describe("americano", () => {
  it("rarely repeats partners", () => {
    const rng = seeded(1);
    let t = createTournament(base({}), rng);
    for (let r = 1; r < 7; r++) t = nextRound(playRound(t), rng);
    const partners = new Map<string, number>();
    for (const m of t.matches) {
      for (const [x, y] of [m.a, m.b]) partners.set(pairKey(x, y), (partners.get(pairKey(x, y)) ?? 0) + 1);
    }
    // 8 players, 7 rounds: 28 partner slots across 28 possible pairs.
    expect(Math.max(...partners.values())).toBeLessThanOrEqual(2);
    expect(partners.size).toBeGreaterThanOrEqual(24);
  });

  it("spreads byes evenly when players don't fill the courts", () => {
    const rng = seeded(2);
    let t = createTournament(base({ players: players(10) }), rng);
    for (let r = 1; r < 5; r++) t = nextRound(playRound(t), rng);
    const byes = new Map<string, number>();
    for (const r of t.rounds) for (const id of r.byes) byes.set(id, (byes.get(id) ?? 0) + 1);
    expect(t.rounds.every((r) => r.byes.length === 2)).toBe(true);
    expect([...byes.values()].every((n) => n === 1)).toBe(true);
    expect(byes.size).toBe(10);
  });

  it("puts a late joiner straight into the next round and drops a removed player", () => {
    const rng = seeded(3);
    let t = createTournament(base({ players: players(9) }), rng);
    t = addParticipant(playRound(t), { name: "Late" });
    const late = t.participants.at(-1)!.id;
    const leaving = t.participants[0]!.id;
    t = setActive(t, leaving, false);
    t = nextRound(t, rng);
    const ids = roundMatches(t, 1).flatMap((m) => [...m.a, ...m.b]);
    expect(ids).toContain(late);
    expect(ids).not.toContain(leaving);
    expect(currentRound(t)!.byes).not.toContain(leaving);
  });

  it("ranks by average points so missed rounds don't count against you", () => {
    const rng = seeded(4);
    let t = createTournament(base({ players: players(4), courts: ["1"] }), rng);
    t = playRound(t);
    t = addParticipant(t, { name: "Late" });
    const standings = individualStandings(t);
    expect(standings.map((l) => l.average).slice(0, 2)).toEqual([14, 14]);
    expect(standings.find((l) => l.id === t.participants.at(-1)!.id)?.played).toBe(0);
  });
});

describe("mexicano", () => {
  it("pairs 1st+4th against 2nd+3rd after the first round", () => {
    const rng = seeded(5);
    let t = createTournament(base({ format: "mexicano", players: players(4), courts: ["1"] }), rng);
    const first = roundMatches(t, 0)[0]!;
    t = setResult(t, first.id, { a: 20, b: 4 });
    t = nextRound(t, rng);
    const [r1, r2, r3, r4] = individualStandings({ ...t, matches: t.matches.filter((m) => m.round === 0) }).map(
      (l) => l.id,
    );
    const m = roundMatches(t, 1)[0]!;
    expect(new Set(m.a)).toEqual(new Set([r1, r4]));
    expect(new Set(m.b)).toEqual(new Set([r2, r3]));
  });
});

describe("fixed teams", () => {
  it("plays every pair once, then is done", () => {
    const rng = seeded(6);
    let t = createTournament(base({ format: "teams", players: players(10) }), rng);
    t = playRoundRobin(t, rng);
    expect(t.matches).toHaveLength(10);
    expect(pendingPairs(t)).toHaveLength(0);
    expect(nextStep(t)).toBe("done");
    for (const r of t.rounds) {
      const teams = roundMatches(t, r.index).flatMap((m) => [m.teamA, m.teamB]);
      expect(new Set(teams).size).toBe(teams.length);
    }
  });

  it("drops a withdrawn team from the schedule without walkovers; the rest play on without repeats", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 8; seed++) {
      const rng = seeded(seed);
      let t = createTournament(base({ format: "teams", players: players(10) }), rng);
      t = playRound(t);
      const leaving = seed % 2 ? t.teams[0]!.id : t.matches[0]!.teamA!;
      const playedBefore = t.matches.filter((m) => m.teamA === leaving || m.teamB === leaving).length;
      t = withdrawTeam(t, leaving);
      t = playRoundRobin(nextRound(t, rng), rng);
      const theirs = t.matches.filter((m) => m.teamA === leaving || m.teamB === leaving);
      expect(theirs).toHaveLength(playedBefore);
      expect(t.matches.some((m) => m.result?.walkover)).toBe(false);
      expect(new Set(t.matches.map((m) => [m.teamA, m.teamB].sort().join())).size).toBe(t.matches.length);
      // The 4 teams left all meet each other: 6 matches, plus what was played before.
      expect(t.matches.length - playedBefore).toBe(6);
      expect(teamStandings(t).at(-1)!.id).toBe(leaving);
      seen.add(playedBefore);
    }
    // Covered both a team that had played and one that sat out round 1.
    expect(seen).toEqual(new Set([0, 1]));
  });

});

describe("groups and knockout", () => {
  it("runs groups, crosses A1 v B2 in the semis and crowns a champion", () => {
    const rng = seeded(8);
    let t = createTournament(
      base({ format: "groups", players: players(16), groupCount: 2, advancePerGroup: 2, courts: ["1", "2", "3", "4"] }),
      rng,
    );
    expect(t.teams.filter((tm) => tm.group === 0)).toHaveLength(4);
    t = playRoundRobin(t, rng);
    expect(nextStep(t)).toBe("knockout");
    t = startKnockout(t, rng);
    const semis = t.matches.filter((m) => m.stage === "knockout");
    expect(semis).toHaveLength(2);
    const groupOf = (id: string | undefined) => t.teams.find((tm) => tm.id === id)?.group;
    for (const m of semis) expect(groupOf(m.teamA)).not.toBe(groupOf(m.teamB));
    t = nextRound(playRound(t), rng);
    expect(t.matches.filter((m) => m.stage === "knockout")).toHaveLength(3);
    t = playRound(t, () => true);
    const final = t.matches.at(-1)!;
    expect(champion(t)).toBe(final.teamB);
    expect(nextStep(t)).toBe("done");
  });

  it("sends the rest to a B playoff and plays 3rd place matches", () => {
    const rng = seeded(11);
    let t = createTournament(
      base({
        format: "groups",
        players: players(16),
        groupCount: 2,
        advancePerGroup: 2,
        playoffB: true,
        thirdPlace: true,
        courts: ["1", "2", "3", "4"],
      }),
      rng,
    );
    t = startKnockout(playRoundRobin(t, rng), rng);
    const ko = () => t.matches.filter((m) => m.stage === "knockout");
    expect(ko().filter((m) => m.playoff === "A")).toHaveLength(2);
    expect(ko().filter((m) => m.playoff === "B")).toHaveLength(2);
    const bTeams = new Set(ko().filter((m) => m.playoff === "B").flatMap((m) => [m.teamA, m.teamB]));
    for (const g of [0, 1]) {
      const [first, second, third, fourth] = teamStandings(t, g).map((l) => l.id);
      expect(bTeams.has(first) || bTeams.has(second)).toBe(false);
      expect(bTeams.has(third) && bTeams.has(fourth)).toBe(true);
    }
    // Finals and 3rd place matches for both playoffs in one round.
    t = nextRound(playRound(t), rng);
    expect(roundMatches(t, currentRound(t)!.index).filter((m) => m.bronze)).toHaveLength(2);
    expect(nextStep(t)).toBe("wait");
    t = playRound(t);
    expect(nextStep(t)).toBe("done");
    expect(playoffWinner(t, "A")).toBeDefined();
    expect(playoffWinner(t, "B")).toBeDefined();

    const ranks = t.teams.map((tm) => playerStats(t.participants.find((p) => p.id === tm.memberIds[0])!.playerId!, [t]).history[0]?.rank);
    expect(ranks.filter((r) => r !== undefined).sort()).toEqual([1, 2, 3, 4]);
  });

  it("finishes uneven playoffs with byes and no 3rd place match when a semi was a bye", () => {
    const rng = seeded(12);
    let t = createTournament(
      base({ format: "groups", players: players(18), groupCount: 3, advancePerGroup: 1, playoffB: true, thirdPlace: true }),
      rng,
    );
    t = playRoundRobin(t, rng);
    t = startKnockout(t, rng);
    expect(t.bracket).toHaveLength(4);
    expect(t.bracketB).toHaveLength(8);
    for (let i = 0; i < 10 && nextStep(t) !== "done"; i++) t = nextRound(playRound(t), rng);
    t = playRound(t);
    expect(nextStep(t)).toBe("done");
    expect(t.matches.filter((m) => m.bronze && m.playoff === "A")).toHaveLength(0);
  });

  it("gives top seeds the byes", () => {
    expect(buildBracket(["s1", "s2", "s3"])).toEqual(["s1", null, "s2", "s3"]);
    expect(buildBracket(["s1", "s2", "s3", "s4", "s5"])).toEqual(["s1", null, "s4", "s5", "s2", null, "s3", null]);
  });

  it("walks the opponent through when a knockout team withdraws", () => {
    const rng = seeded(9);
    let t = createTournament(base({ format: "groups", players: players(8), groupCount: 1, advancePerGroup: 4 }), rng);
    t = startKnockout(playRoundRobin(t, rng), rng);
    const semi = t.matches.find((m) => m.stage === "knockout")!;
    t = withdrawTeam(t, semi.teamA!);
    expect(t.matches.find((m) => m.id === semi.id)?.result?.walkover).toBe("b");
  });
});

describe("scoring", () => {
  it("checks scores against the format", () => {
    const total = { kind: "points", target: 24, mode: "total" } as const;
    expect(validate(total, { a: 15, b: 9 })).toBeUndefined();
    expect(validate(total, { a: 15, b: 10 })).toBeDefined();
    const sets = { kind: "sets", bestOf: 3, gamesPerSet: 6 } as const;
    expect(validate(sets, resultFromSets([[6, 4], [3, 6], [7, 5]]))).toBeUndefined();
    expect(validate(sets, resultFromSets([[6, 4], [3, 6]]))).toBeDefined();
  });

  it("decides sets matches by sets, not games", () => {
    expect(outcome(resultFromSets([[0, 6], [7, 6], [7, 6]]))).toBe("a");
  });
});

describe("stats", () => {
  it("tracks a saved player across tournaments", () => {
    const rng = seeded(10);
    const t1 = playRound(createTournament(base({ players: players(4), courts: ["1"] }), rng));
    const t2 = playRound(createTournament(base({ players: players(4), courts: ["1"], date: "2026-12-05" }), rng));
    const stats = playerStats("p0", [t2, t1]);
    expect(stats.tournaments).toBe(2);
    expect(stats.matches).toBe(2);
    expect(stats.history.map((h) => h.date)).toEqual(["2026-11-28", "2026-12-05"]);
    expect(stats.partners.reduce((s, r) => s + r.matches, 0)).toBe(2);
    const h = headToHead("p0", "p1", [t1, t2]);
    expect(h.against.matches + h.together.matches).toBe(2);
  });
});

describe("the 16-team day (2 groups of 8, 4 courts)", () => {
  it("plays 8 group rounds with 4 matches each, then B quarters, A quarters, semis, finals + 3rd place", () => {
    const rng = seeded(21);
    let t = createTournament(
      base({
        format: "groups",
        players: players(32),
        groupCount: 2,
        advancePerGroup: 4,
        playoffB: true,
        thirdPlace: true,
        courts: ["1", "2", "3", "4"],
        scoring: { kind: "time", minutes: 12, unit: "sets" },
      }),
      rng,
    );
    for (let r = 1; r < 8; r++) t = nextRound(playRound(t, (m) => m.court % 2 === 1), rng);
    t = playRound(t, (m) => m.court % 2 === 1);
    expect(t.rounds).toHaveLength(8);
    const played = new Map<string, number>();
    for (const m of t.matches) for (const id of [m.teamA!, m.teamB!]) played.set(id, (played.get(id) ?? 0) + 1);
    expect([...played.values()].every((n) => n === 4)).toBe(true);
    expect(new Set(t.matches.map((m) => [m.teamA, m.teamB].sort().join())).size).toBe(32);
    for (const r of t.rounds) {
      const ms = roundMatches(t, r.index);
      expect(ms).toHaveLength(4);
      expect(ms.filter((m) => t.teams.find((tm) => tm.id === m.teamA)?.group === 0)).toHaveLength(2);
    }

    // Stop the group stage early: round robin isn't finished, the playoffs start anyway.
    expect(pendingPairs(t).length).toBeGreaterThan(0);
    t = startKnockout(t, rng);
    const ko = (round: number) => roundMatches(t, round);
    expect(ko(8).map((m) => m.playoff)).toEqual(["B", "B", "B", "B"]);
    const groupOf = (id?: string) => t.teams.find((tm) => tm.id === id)?.group;
    for (const m of ko(8)) expect(groupOf(m.teamA)).not.toBe(groupOf(m.teamB));
    t = nextRound(playRound(t), rng);
    expect(ko(9).map((m) => m.playoff)).toEqual(["A", "A", "A", "A"]);
    for (const m of ko(9)) expect(groupOf(m.teamA)).not.toBe(groupOf(m.teamB));
    t = nextRound(playRound(t), rng);
    expect(ko(10).map((m) => m.playoff).sort()).toEqual(["A", "A", "B", "B"]);
    t = nextRound(playRound(t), rng);
    expect(ko(11)).toHaveLength(4);
    expect(ko(11).filter((m) => m.bronze)).toHaveLength(2);
    t = playRound(t);
    expect(t.rounds).toHaveLength(12);
    expect(nextStep(t)).toBe("done");
  });

  it("makes the best group winner seed 1, facing the weakest qualifier", () => {
    const rng = seeded(22);
    let t = createTournament(
      base({ format: "groups", players: players(16), groupCount: 2, advancePerGroup: 4, courts: ["1", "2", "3", "4"] }),
      rng,
    );
    t = playRoundRobin(t, rng);
    t = startKnockout(t, rng);
    const seed1 = t.bracket![0]!;
    const winners = [0, 1].map((g) => teamStandings(t, g)[0]!);
    const lot = (id: string) => t.teams.find((tm) => tm.id === id)?.lot ?? 0;
    const per = (n: number, p: number) => n / p;
    const best = [...winners].sort(
      (x, y) =>
        per(y.won * 2 + y.drawn, y.played) - per(x.won * 2 + x.drawn, x.played) ||
        per(y.pointsFor - y.pointsAgainst, y.played) - per(x.pointsFor - x.pointsAgainst, x.played) ||
        per(y.pointsFor, y.played) - per(x.pointsFor, x.played) ||
        lot(x.id) - lot(y.id),
    )[0]!;
    expect(seed1).toBe(best.id);
    const fourths = [0, 1].map((g) => teamStandings(t, g)[3]!.id);
    expect(fourths).toContain(t.bracket![1]);
  });
});

describe("level scores", () => {
  it("count as a draw unless a winner is picked", () => {
    expect(outcome({ a: 2, b: 2 })).toBe("draw");
    expect(outcome({ a: 2, b: 2, winner: "b" })).toBe("b");
    const rng = seeded(23);
    let t = createTournament(base({ format: "teams", players: players(4), courts: ["1"] }), rng);
    const m = t.matches[0]!;
    t = setResult(t, m.id, { a: 2, b: 2, winner: "a" });
    const [first, second] = teamStandings(t);
    expect(first!.id).toBe(m.teamA);
    expect([first!.won, second!.lost]).toEqual([1, 1]);
    expect(first!.pointsFor - first!.pointsAgainst).toBe(0);
  });
});

describe("group table with unequal matches played", () => {
  it("ranks by points per match, so a team with fewer matches isn't behind", () => {
    const rng = seeded(31);
    let t = createTournament(base({ format: "teams", players: players(6), courts: ["1"] }), rng);
    const [x, y, z] = t.teams.map((tm) => tm.id) as [string, string, string];
    const match = (a: string, b: string, result: { a: number; b: number }) =>
      ({ ...t.matches[0]!, id: `${a}${b}`, round: 0, teamA: a, teamB: b, result }) as Match;
    // x: 2 wins from 2 matches (2.0). y: 2 wins, 1 loss from 3 matches (more points, but 1.33).
    t = { ...t, matches: [match(x, z, { a: 2, b: 0 }), match(y, z, { a: 2, b: 1 }), match(y, x, { a: 0, b: 2 }), match(y, z, { a: 2, b: 1 })] };
    expect(teamStandings(t)[0]!.id).toBe(x);
    t = { ...t, matches: [match(x, z, { a: 2, b: 0 }), match(y, z, { a: 2, b: 1 }), match(y, z, { a: 2, b: 0 })] };
    // x: 2 points from 1 match (2.0). y: 4 points from 2 matches (2.0), diff/match 1.5 vs 2.0.
    expect(teamStandings(t).map((l) => l.id).slice(0, 2)).toEqual([x, y]);
  });
});

describe("B playoff with a single team left", () => {
  it("puts that team into the A playoff as the lowest seed", () => {
    const rng = seeded(41);
    // 2 groups of 3 teams, 2 per group to A: one team per group would be left for B.
    let t = createTournament(
      base({ format: "groups", players: players(12), groupCount: 2, advancePerGroup: 2, playoffB: true, courts: ["1", "2", "3"] }),
      rng,
    );
    t = withdrawTeam(t, teamStandings(t, 1).at(-1)!.id);
    t = startKnockout(playRoundRobin(t, rng), rng);
    expect(t.bracketB).toBeUndefined();
    const lastOfA = teamStandings(t, 0)[2]!.id;
    expect(t.bracket).toContain(lastOfA);
    expect(t.bracket!.filter(Boolean)).toHaveLength(5);
  });
});

describe("setup estimate", () => {
  it("counts rounds for the 16-team day", () => {
    const plan = estimate({ format: "groups", entrants: 16, courts: 4, groupCount: 2, advancePerGroup: 4, playoffs: "AB", thirdPlace: true });
    expect(plan.groupSizes).toEqual([8, 8]);
    expect(plan.groupRounds).toBe(14); // full round robin; stopping after 8 is up to you
    expect(plan.playoffRounds).toBe(4); // quarters (8 matches = 2 rounds), semis, finals + 3rd place
  });

  it("handles byes and a lone B team", () => {
    expect(estimate({ format: "groups", entrants: 9, courts: 2, groupCount: 2, advancePerGroup: 4, playoffs: "AB" }).playoffRounds).toBe(
      // 9 teams: A gets 8 + the lone B team = 9 → bracket of 16 with one first-round match.
      1 + 2 + 1 + 1,
    );
    expect(estimate({ format: "teams", entrants: 6, courts: 2 }).groupRounds).toBe(8);
  });
});

describe("team mexicano", () => {
  it("pairs fixed teams by the table after the first round", () => {
    const rng = seeded(51);
    let t = createTournament(base({ format: "teamMexicano", players: players(8), courts: ["1", "2"] }), rng);
    expect(roundMatches(t, 0)).toHaveLength(2);
    const [m1, m2] = roundMatches(t, 0) as [Match, Match];
    t = setResult(t, m1.id, { a: 6, b: 1 });
    t = setResult(t, m2.id, { a: 4, b: 3 });
    t = nextRound(t, rng);
    const [top, second] = teamStandings({ ...t, matches: t.matches.filter((m) => m.round === 0) }).map((l) => l.id);
    const first = roundMatches(t, 1)[0]!;
    expect(new Set([first.teamA, first.teamB])).toEqual(new Set([top, second]));
    expect(nextStep(playRound(t))).toBe("round");
  });
});

describe("groups without playoffs", () => {
  it("is done when the round robin is", () => {
    const rng = seeded(52);
    let t = createTournament(base({ format: "groups", players: players(8), groupCount: 1, noPlayoffs: true }), rng);
    t = playRoundRobin(t, rng);
    expect(nextStep(t)).toBe("done");
  });
});

describe("court booking timing", () => {
  it("splits 18:00–21:00 in 15-minute rounds into 8 group rounds and 4 playoff rounds", () => {
    expect(timing({ from: "18:00", until: "21:00", roundMinutes: 15 }, 4)).toEqual({
      totalRounds: 12,
      groupRounds: 8,
      playoffRounds: 4,
      playoffsBy: "20:00",
    });
  });
  it("handles bookings past midnight", () => {
    expect(timing({ from: "22:00", until: "00:30", roundMinutes: 15 }, 2).playoffsBy).toBe("00:00");
  });
});
