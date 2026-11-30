import type { Result, Scoring, Side } from "./types";

export type Outcome = Side | "draw";

export function outcome(result: Result): Outcome {
  if (result.walkover) return result.walkover;
  if (result.winner) return result.winner;
  if (result.sets) {
    let a = 0;
    let b = 0;
    for (const [ga, gb] of result.sets) {
      if (ga > gb) a++;
      else if (gb > ga) b++;
    }
    if (a !== b) return a > b ? "a" : "b";
  }
  if (result.a === result.b) return "draw";
  return result.a > result.b ? "a" : "b";
}

export function resultFromSets(sets: [number, number][]): Result {
  const played = sets.filter(([a, b]) => a > 0 || b > 0);
  return {
    a: played.reduce((sum, [a]) => sum + a, 0),
    b: played.reduce((sum, [, b]) => sum + b, 0),
    sets: played,
  };
}

/**
 * Scores counted up one at a time can be entered with −/+ right on the court card. "Total"
 * mode and sets are quicker in the score sheet.
 */
export const countsOnCourt = (scoring: Scoring) =>
  scoring.kind === "time" || ((scoring.kind === "points" || scoring.kind === "games") && scoring.mode === "first-to");

/** In "total" mode, entering one side's score fills in the other. */
export function complement(scoring: Scoring, value: number): number | undefined {
  if ((scoring.kind === "points" || scoring.kind === "games") && scoring.mode === "total") {
    return Math.max(0, scoring.target - value);
  }
  return undefined;
}

/** Returns a message when the score can't be right, otherwise undefined. */
export function validate(scoring: Scoring, result: Result): string | undefined {
  if (result.walkover) return undefined;
  if (result.a < 0 || result.b < 0) return "Scores can't be negative";
  switch (scoring.kind) {
    case "points":
    case "games":
      if (scoring.mode === "total" && result.a + result.b !== scoring.target) {
        return `Scores should add up to ${scoring.target}`;
      }
      if (scoring.mode === "first-to" && Math.max(result.a, result.b) !== scoring.target) {
        return `The winner should have ${scoring.target}`;
      }
      return undefined;
    case "sets": {
      const sets = result.sets ?? [];
      if (sets.length === 0) return "Enter at least one set";
      const needed = Math.ceil(scoring.bestOf / 2);
      const won = { a: 0, b: 0 };
      for (const [a, b] of sets) {
        if (a === b) return "A set can't be a draw";
        won[a > b ? "a" : "b"]++;
      }
      if (won.a !== needed && won.b !== needed) return `Someone needs ${needed} set${needed > 1 ? "s" : ""}`;
      return undefined;
    }
    case "time":
      return undefined;
  }
}

export function describeScoring(scoring: Scoring): string {
  switch (scoring.kind) {
    case "points":
      return scoring.mode === "total" ? `${scoring.target} points total` : `First to ${scoring.target} points`;
    case "games":
      return scoring.mode === "total" ? `${scoring.target} games total` : `First to ${scoring.target} games`;
    case "sets":
      return scoring.bestOf === 1
        ? `1 set to ${scoring.gamesPerSet}`
        : `Best of ${scoring.bestOf} sets to ${scoring.gamesPerSet}`;
    case "time":
      return `${scoring.minutes} min, count ${scoring.unit}`;
  }
}

export function formatResult(result: Result): string {
  if (result.walkover) return "W/O";
  if (result.winner && result.a === result.b) return `${result.a}-${result.b} (${result.winner === "a" ? "A" : "B"} won)`;
  if (result.sets) return result.sets.map(([a, b]) => `${a}-${b}`).join(" ");
  return `${result.a}-${result.b}`;
}
