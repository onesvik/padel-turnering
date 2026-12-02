import type { Format, Tournament } from "./types";

export interface PlanInput {
  format: Format;
  /** Players (individual formats) or teams (fixed partners). */
  entrants: number;
  courts: number;
  groupCount?: number;
  /** Teams per group, when they aren't dealt out evenly. */
  groupSizes?: number[];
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

  const sizes = input.groupSizes ?? groupSizes(input.entrants, Math.max(1, input.groupCount ?? 1));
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

/** "18:30" → minutes after midnight. */
export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export const fromMinutes = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export interface Booking {
  /** Court booking, "HH:MM". `until` before `from` means past midnight. */
  from: string;
  until: string;
  /** One round including changeover. */
  roundMinutes: number;
}

export interface Timing {
  totalRounds: number;
  /** Group rounds that fit before the playoffs have to start. */
  groupRounds: number;
  playoffRounds: number;
  /** "HH:MM" by which the playoffs must start to finish in time. */
  playoffsBy: string;
}

/** How a court booking splits into group rounds and playoff rounds. */
export function timing(booking: Booking, playoffRounds: number): Timing {
  const from = toMinutes(booking.from);
  let until = toMinutes(booking.until);
  if (until <= from) until += 1440;
  const round = Math.max(1, booking.roundMinutes);
  const totalRounds = Math.floor((until - from) / round);
  const groupRounds = Math.max(0, totalRounds - playoffRounds);
  return { totalRounds, groupRounds, playoffRounds, playoffsBy: fromMinutes(from + groupRounds * round) };
}

/** For a groups tournament with a booking: when its playoffs have to start. */
export function playoffTiming(t: Tournament): Timing | undefined {
  if (!t.booking || t.format !== "groups" || t.noPlayoffs) return undefined;
  const teams = t.teams.filter((tm) => !tm.withdrawn);
  const plan = estimate({
    format: t.format,
    entrants: teams.length,
    courts: t.courts.length,
    groupCount: t.groupCount,
    groupSizes: Array.from({ length: t.groupCount ?? 1 }, (_, g) => teams.filter((tm) => tm.group === g).length),
    advancePerGroup: t.advancePerGroup,
    playoffs: t.playoffB ? "AB" : "A",
    thirdPlace: t.thirdPlace,
  });
  return timing(t.booking, plan.playoffRounds ?? 0);
}
