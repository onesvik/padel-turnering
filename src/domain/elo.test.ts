import { describe, expect, it } from "vitest";
import { computeElo, eloChange, expectedScore, margin } from "./elo";
import { isLeftOut, type Match, ratedOn, type Result, setLeftOut, type Tournament } from "./types";

describe("leaving the Elo system", () => {
  it("is rated before leaving, not while out, and again after coming back", () => {
    let p = { leftOut: setLeftOut(undefined, true, "2026-11-10") };
    expect(isLeftOut(p)).toBe(true);
    expect(ratedOn(p, "2026-11-09")).toBe(true);
    expect(ratedOn(p, "2026-11-10")).toBe(false);
    p = { leftOut: setLeftOut(p, false, "2026-12-01") };
    expect(isLeftOut(p)).toBe(false);
    expect(ratedOn(p, "2026-11-20")).toBe(false);
    expect(ratedOn(p, "2026-12-01")).toBe(true);
  });

  it("drops a period that is undone the same day", () => {
    const out = { leftOut: setLeftOut(undefined, true, "2026-12-01") };
    expect(setLeftOut(out, false, "2026-12-01")).toEqual([]);
  });

  it("changes nothing when ticked the way it already is", () => {
    expect(setLeftOut(undefined, false, "2026-12-01")).toBeUndefined();
  });
});

const at = (a: number, b: number, extra: Partial<Result> = {}): Pick<Match, "result"> => ({ result: { a, b, ...extra } });

describe("elo formula", () => {
  it("expects an even match between equal teams", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1100, 1000)).toBeCloseTo(0.64, 2);
  });

  it("measures margin as a share of what was counted", () => {
    expect(margin(15, 9)).toBeCloseTo(0.25);
    expect(margin(4, 2)).toBeCloseTo(1 / 3);
    expect(margin(24, 0)).toBe(1);
    expect(margin(12, 12)).toBe(0);
    expect(margin(14, 18)).toBe(0);
  });

  it("gives more for a bigger margin between equal teams", () => {
    expect(eloChange(at(13, 11), 1000, 1000)).toBeCloseTo(21.67, 2);
    expect(eloChange(at(16, 8), 1000, 1000)).toBeCloseTo(26.67, 2);
    expect(eloChange(at(24, 0), 1000, 1000)).toBeCloseTo(40, 2);
    expect(eloChange(at(0, 24), 1000, 1000)).toBeCloseTo(-40, 2);
  });

  it("moves an upset more than a win by the favourite", () => {
    const favourite = eloChange(at(16, 8), 1100, 1000)!;
    const upset = eloChange(at(8, 16), 1100, 1000)!;
    expect(favourite).toBeCloseTo(19.2, 1);
    expect(upset).toBeCloseTo(-34.14, 1);
  });

  it("costs the favourite a little on a draw", () => {
    expect(eloChange(at(12, 12), 1100, 1000)).toBeCloseTo(-5.6, 1);
    expect(eloChange(at(12, 12), 1000, 1000)).toBe(0);
  });

  it("never takes rating from the winner or gives it to the loser", () => {
    for (const [us, them] of [
      [1400, 800],
      [1000, 1000],
      [800, 1400],
    ]) {
      for (const [a, b] of [
        [13, 11],
        [4, 3],
        [24, 0],
      ]) {
        expect(eloChange(at(a!, b!), us!, them!)).toBeGreaterThan(0);
        expect(eloChange(at(b!, a!), us!, them!)).toBeLessThan(0);
      }
    }
  });

  it("counts a level score decided by the organizer as a win with no margin", () => {
    expect(eloChange(at(12, 12, { winner: "a" }), 1000, 1000)).toBeCloseTo(20, 5);
  });

  it("uses sets won for the winner, and total games for the margin", () => {
    // 6-4 6-3: 12-7 games.
    expect(eloChange(at(12, 7, { sets: [[6, 4], [6, 3]] }), 1000, 1000)).toBeCloseTo(20 * (1 + 5 / 19), 5);
    // Won 2 sets to 1 on fewer games: still a win, no margin.
    expect(eloChange(at(14, 18, { sets: [[7, 6], [0, 6], [7, 6]] }), 1000, 1000)).toBeCloseTo(20, 5);
  });

  it("skips walkovers and matches without a result", () => {
    expect(eloChange(at(0, 0, { walkover: "a" }), 1000, 1000)).toBeUndefined();
    expect(eloChange({}, 1000, 1000)).toBeUndefined();
  });
});

/** A tournament where `p1`..`pN` are saved players and names starting with "guest" are guests. */
function tournament(id: string, date: string, matches: [string[], string[], number, number][], createdAt = 0): Tournament {
  const names = [...new Set(matches.flatMap(([a, b]) => [...a, ...b]))];
  return {
    id,
    name: id,
    date,
    format: "americano",
    scoring: { kind: "points", target: 24, mode: "total" },
    courts: ["1"],
    participants: names.map((n) => ({ id: `${id}-${n}`, playerId: n.startsWith("guest") ? undefined : n, name: n, active: true })),
    teams: [],
    rounds: [],
    matches: matches.map(([a, b, sa, sb], i) => ({
      id: `${id}-m${i}`,
      round: i,
      court: 0,
      a: [`${id}-${a[0]}`, `${id}-${a[1]}`],
      b: [`${id}-${b[0]}`, `${id}-${b[1]}`],
      stage: "main",
      result: { a: sa, b: sb },
    })),
    status: "finished",
    createdAt,
  };
}

describe("computeElo", () => {
  it("starts everyone at 1000 and gives partners the same change", () => {
    const r = computeElo([tournament("t", "2026-12-01", [[["p1", "p2"], ["p3", "p4"], 16, 8]])]);
    expect(r.get("p1")!.rating).toBeCloseTo(1026.67, 2);
    expect(r.get("p2")!.rating).toBeCloseTo(1026.67, 2);
    expect(r.get("p3")!.rating).toBeCloseTo(973.33, 2);
    expect(r.get("p1")!.history).toHaveLength(1);
  });

  it("keeps the club average at 1000", () => {
    const r = computeElo([
      tournament("t", "2026-12-01", [
        [["p1", "p2"], ["p3", "p4"], 16, 8],
        [["p1", "p3"], ["p2", "p4"], 13, 11],
        [["p1", "p4"], ["p2", "p3"], 5, 19],
      ]),
    ]);
    const all = [...r.values()].map((x) => x.rating);
    expect(all.reduce((s, x) => s + x, 0) / all.length).toBeCloseTo(1000, 6);
  });

  it("plays tournaments oldest first, whatever order they come in", () => {
    const early = tournament("a", "2026-11-01", [[["p1", "p2"], ["p3", "p4"], 24, 0]]);
    const late = tournament("b", "2026-12-01", [[["p1", "p3"], ["p2", "p4"], 13, 11]]);
    const one = computeElo([early, late]);
    const two = computeElo([late, early]);
    expect(two.get("p1")!.rating).toBe(one.get("p1")!.rating);
    expect(one.get("p1")!.history.map((h) => h.tournamentId)).toEqual(["a", "b"]);
  });

  it("counts guests as a fixed 1000 without rating them", () => {
    const r = computeElo([tournament("t", "2026-12-01", [[["p1", "guest1"], ["p2", "p3"], 16, 8]])]);
    expect(r.has("guest1")).toBe(false);
    expect(r.get("p1")!.rating).toBeCloseTo(1026.67, 2);
  });

  it("doesn't count a match when a side has nobody rated", () => {
    const r = computeElo([
      tournament("t", "2026-12-01", [
        [["p1", "p2"], ["guest1", "guest2"], 16, 8],
        [["guest1", "guest2"], ["p1", "p2"], 16, 8],
      ]),
    ]);
    expect(r.get("p1")).toBeUndefined();
    expect(r.get("p2")).toBeUndefined();
  });

  it("doesn't count a match against a team that has left the system", () => {
    const r = computeElo([tournament("t", "2026-12-01", [[["p1", "p2"], ["p3", "p4"], 16, 8]])], {
      isRated: (id) => id !== "p3" && id !== "p4",
    });
    expect(r.size).toBe(0);
  });

  it("tracks the peak rating", () => {
    const r = computeElo([
      tournament("t", "2026-12-01", [
        [["p1", "p2"], ["p3", "p4"], 24, 0],
        [["p3", "p4"], ["p1", "p2"], 24, 0],
      ]),
    ]);
    const p1 = r.get("p1")!;
    expect(p1.peak).toBeCloseTo(1040, 6);
    expect(p1.rating).toBeLessThan(p1.peak);
    // p3 lost first, then won as the underdog: their peak is where they ended.
    expect(r.get("p3")!.peak).toBe(r.get("p3")!.rating);
  });

  it("freezes an opted-out player from that date without touching earlier matches", () => {
    const before = tournament("a", "2026-11-01", [[["p1", "p2"], ["p3", "p4"], 16, 8]]);
    const after = tournament("b", "2026-12-01", [[["p1", "p2"], ["p3", "p4"], 16, 8]]);
    const always = computeElo([before, after]);
    const optedOut = computeElo([before, after], { isRated: (id, date) => !(id === "p3" && date >= "2026-12-01") });

    // The first tournament is the same for everyone.
    expect(optedOut.get("p1")!.history[0]).toEqual(always.get("p1")!.history[0]);
    // p3 stands still after opting out.
    expect(optedOut.get("p3")!.rating).toBe(optedOut.get("p3")!.history.at(-1)!.after);
    expect(optedOut.get("p3")!.matches).toBe(1);
  });
});
