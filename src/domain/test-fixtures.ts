import type { Tournament } from "./types";

/** A tournament where `p1`..`pN` are saved players and names starting with "guest" are guests. */
export function tournament(id: string, date: string, matches: [string[], string[], number, number][], createdAt = 0): Tournament {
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
