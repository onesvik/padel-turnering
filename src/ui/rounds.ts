import { bracketRoundName, bracketRounds } from "../domain/schedule";
import { bracketOf, roundMatches } from "../domain/tournament";
import type { Match, Round, Tournament } from "../domain/types";

/** "Round 3", "Group stage · Round 2", "Semi-finals", or "Playoffs · Round 2" when A and B run together. */
export function roundTitle(t: Tournament, r: Round): string {
  if (r.stage === "knockout") {
    const ms = roundMatches(t, r.index);
    const main = ms.find((m) => !m.bronze);
    const bracket = bracketOf(t, "A");
    if (!t.bracketB && main?.bracketRound !== undefined && bracket) {
      const name = bracketRoundName(main.bracketRound, bracketRounds(bracket));
      return ms.some((m) => m.bronze) ? `${name} & 3rd place` : name;
    }
    const n = t.rounds.filter((x) => x.stage === "knockout" && x.index <= r.index).length;
    return `Playoffs · Round ${n}`;
  }
  const n = t.rounds.filter((x) => x.stage === r.stage && x.index <= r.index).length;
  return r.stage === "group" ? `Group stage · Round ${n}` : `Round ${n}`;
}

/** Which playoff and bracket round a knockout match belongs to, e.g. "B playoff · Final". */
export function matchCaption(t: Tournament, m: Match): string | undefined {
  if (m.stage !== "knockout" || m.bracketRound === undefined) return undefined;
  const playoff = m.playoff ?? "A";
  const bracket = bracketOf(t, playoff);
  if (!bracket) return undefined;
  const what = m.bronze ? "3rd place" : bracketRoundName(m.bracketRound, bracketRounds(bracket));
  return t.bracketB ? `${playoff} playoff · ${what}` : what;
}
