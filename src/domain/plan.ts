import type { Format } from "./types";

export interface PlanInput {
  format: Format;
  /** Players (individual formats) or teams (fixed partners). */
  entrants: number;
  courts: number;
  groupCount?: number;
  advancePerGroup?: number;
  playoffs?: "none" | "A" | "AB";
  thirdPlace?: boolean;
}

export interface Plan {
  /** Group stage (or the whole round robin); undefined for open-ended formats. */
  groupRounds?: number;
  playoffRounds?: number;
  groupSizes?: number[];
}

const pairs = (n: number) => (n * (n - 1)) / 2;

/** Teams per group, as createTournament deals them out (sizes differ by at most one). */
export function groupSizes(teams: number, groups: number): number[] {
  return Array.from({ length: groups }, (_, g) => Math.floor(teams / groups) + (g < teams % groups ? 1 : 0));
}

/** Matches per bracket stage, keyed by stages left until the final (1 = final). */
function bracketStages(n: number, thirdPlace: boolean): Map<number, number> {
  const stages = new Map<number, number>();
  if (n < 2) return stages;
  const depth = Math.ceil(Math.log2(n));
  let teams = n;
  for (let left = depth; left >= 1; left--) {
    const slots = 2 ** left;
    const matches = teams - slots / 2; // the rest have a bye this stage
    stages.set(left, matches);
    teams = slots / 2;
  }
  if (thirdPlace && n >= 4) stages.set(1, (stages.get(1) ?? 0) + 1);
  return stages;
}

/**
 * Rough number of rounds, for the setup summary. The group stage assumes a full round
 * robin; the playoffs fill the courts stage by stage like the real schedule does.
 */
export function estimate(input: PlanInput): Plan {
  const courts = Math.max(1, input.courts);
  if (input.format === "teams") {
    const perRound = Math.min(courts, Math.floor(input.entrants / 2));
    return { groupRounds: perRound ? Math.ceil(pairs(input.entrants) / perRound) : 0 };
  }
  if (input.format !== "groups") return {};

  const sizes = groupSizes(input.entrants, Math.max(1, input.groupCount ?? 1));
  const capacity = Math.min(courts, sizes.reduce((s, n) => s + Math.floor(n / 2), 0));
  const groupRounds = capacity ? Math.ceil(sizes.reduce((s, n) => s + pairs(n), 0) / capacity) : 0;
  if (!input.playoffs || input.playoffs === "none") return { groupRounds, groupSizes: sizes };

  const advance = input.advancePerGroup ?? 2;
  let a = sizes.reduce((s, n) => s + Math.min(advance, n), 0);
  let b = input.playoffs === "AB" ? input.entrants - a : 0;
  if (b === 1) {
    a += 1;
    b = 0;
  }
  const stagesA = bracketStages(a, !!input.thirdPlace);
  const stagesB = bracketStages(b, !!input.thirdPlace);
  let playoffRounds = 0;
  for (let left = Math.max(0, ...stagesA.keys(), ...stagesB.keys()); left >= 1; left--) {
    const matches = (stagesA.get(left) ?? 0) + (stagesB.get(left) ?? 0);
    playoffRounds += Math.ceil(matches / courts);
  }
  return { groupRounds, playoffRounds, groupSizes: sizes };
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
