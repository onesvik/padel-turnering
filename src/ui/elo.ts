import { useMemo } from "react";
import { computeElo, type EloRating } from "../domain/elo";
import { type Id, type Player, ratedOn, type Tournament } from "../domain/types";

/** Everyone's Elo, respecting who was left out on each date. Pass the raw query results (undefined while loading). */
export function useRatings(players: Player[] | undefined, tournaments: Tournament[] | undefined): Map<Id, EloRating> | undefined {
  return useMemo(() => {
    if (!players || !tournaments) return undefined;
    const byId = new Map(players.map((p) => [p.id, p]));
    return computeElo(tournaments, { isRated: (pid, date) => ratedOn(byId.get(pid), date) });
  }, [players, tournaments]);
}
