import { describe, expect, it } from "vitest";
import { computeElo } from "./elo";
import { tournamentReport } from "./report";
import { tournament } from "./test-fixtures";

// p1 and p2 win a lot first, so they are clear favourites afterwards.
const before = tournament("t0", "2026-11-01", [
  [["p1", "p2"], ["p3", "p4"], 20, 4],
  [["p1", "p2"], ["p3", "p4"], 20, 4],
  [["p1", "p2"], ["p3", "p4"], 20, 4],
]);

const report = (t: ReturnType<typeof tournament>) => tournamentReport(t, computeElo([before, t]));

describe("tournament report", () => {
  const t = tournament("t", "2026-12-01", [
    [["p3", "p4"], ["p1", "p2"], 13, 11],
    [["p1", "p3"], ["p2", "p4"], 20, 4],
    [["p1", "p4"], ["p2", "p3"], 14, 10],
  ]);
  const r = report(t);

  it("lists the table with the leader as winner", () => {
    expect(r.standings.map((l) => l.name)).toHaveLength(4);
    expect(r.winner).toBe(r.standings[0]!.name);
    expect(r.more).toBe(0);
  });

  it("names the closest match and the biggest win, winners first", () => {
    expect(r.closest).toMatchObject({ us: "p3 og p4", them: "p1 og p2", score: [13, 11], draw: false });
    expect(r.biggest).toMatchObject({ us: "p1 og p3", score: [20, 4] });
  });

  it("finds the upset from the ratings before the match", () => {
    expect(r.upset?.us).toBe("p3 og p4");
    expect(r.upset!.chance).toBeLessThan(0.45);
    expect(r.nearUpset).toBeUndefined();
  });

  it("lists only Elo gains, biggest first", () => {
    expect(r.eloGains.length).toBeGreaterThan(0);
    expect(r.eloGains.length).toBeLessThanOrEqual(3);
    expect(r.eloGains.every((g) => g.gain > 0)).toBe(true);
    expect(r.eloGains.map((g) => g.gain)).toEqual([...r.eloGains.map((g) => g.gain)].sort((a, b) => b - a));
  });

  it("mentions an underdog that nearly won when there was no upset", () => {
    const close = report(tournament("t", "2026-12-01", [[["p1", "p2"], ["p3", "p4"], 12, 11]]));
    expect(close.upset).toBeUndefined();
    expect(close.nearUpset).toMatchObject({ us: "p3 og p4", score: [11, 12] });
  });

  it("calls a player undefeated after winning every match, at least two", () => {
    const u = report(
      tournament("t", "2026-12-01", [
        [["p1", "p2"], ["p3", "p4"], 13, 11],
        [["p1", "p3"], ["p2", "p4"], 14, 10],
      ]),
    );
    expect(u.undefeated).toEqual(["p1"]);
  });
});
