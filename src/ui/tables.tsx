import { bracketEntrants, bracketRoundName, bracketRounds } from "../domain/schedule";
import { formatResult, outcome } from "../domain/scoring";
import { individualStandings, pointsPerMatch, teamStandings } from "../domain/standings";
import { bracketOf, bronzeMatch, participant, playoffMatches, playoffWinner, team, teamName } from "../domain/tournament";
import type { Id, Match, Player, Playoff, Tournament } from "../domain/types";
import { Icon } from "./kit";
import { Avatar } from "./people";

const fmtAvg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function Rank({ n }: { n: number }) {
  return (
    <span
      className={`grid size-7 shrink-0 place-items-center rounded-full font-display text-base font-extrabold tabular ${
        n === 1 ? "bg-ball text-ball-ink" : n <= 3 ? "bg-ink/15" : "text-mute"
      }`}
    >
      {n}
    </span>
  );
}

/** `hideNote` drops the explanation under the table (the TV doesn't need it). */
export function IndividualTable({ t, players, hideNote }: { t: Tournament; players: Player[]; hideNote?: boolean }) {
  const lines = individualStandings(t);
  return (
    <div className="overflow-hidden rounded-2xl bg-surface/70 ring-1 ring-line">
      <div className="grid grid-cols-[auto_1fr_repeat(3,1.9rem)_2.4rem] items-center gap-x-1.5 border-b border-line px-3 py-2 text-[11px] font-bold tracking-wider text-mute uppercase">
        <span className="w-7" />
        <span>Player</span>
        <span className="text-right">P</span>
        <span className="text-right">W</span>
        <span className="text-right">+/-</span>
        <span className="text-right text-accent">Avg</span>
      </div>
      {lines.map((l, i) => {
        const p = participant(t, l.id);
        const photo = players.find((pl) => pl.id === p?.playerId)?.photo;
        return (
          <div
            key={l.id}
            className={`grid grid-cols-[auto_1fr_repeat(3,1.9rem)_2.4rem] items-center gap-x-1.5 px-3 py-2 tabular ${
              i % 2 ? "bg-ink/[0.03]" : ""
            } ${p?.active ? "" : "opacity-50"}`}
          >
            <Rank n={i + 1} />
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={p?.name ?? "?"} photo={photo} size={24} />
              <span className="truncate font-semibold">{p?.name}</span>
            </span>
            <span className="text-right text-mute">{l.played}</span>
            <span className="text-right">{l.won}</span>
            <span className="text-right text-mute">{signed(l.pointsFor - l.pointsAgainst)}</span>
            <span className="text-right font-display text-xl font-extrabold text-accent">{fmtAvg(l.average)}</span>
          </div>
        );
      })}
      {!hideNote && (
        <div className="border-t border-line px-3 py-2 text-xs text-mute">
          Ranked by average points per match, so players who sat out or joined late aren't behind.
        </div>
      )}
    </div>
  );
}

export function TeamTable({ t, group, cutoff, hideNote }: { t: Tournament; group?: number; cutoff?: number; hideNote?: boolean }) {
  const lines = teamStandings(t, group);
  return (
    <div className="overflow-hidden rounded-2xl bg-surface/70 ring-1 ring-line">
      <div className="grid grid-cols-[auto_1fr_repeat(4,1.7rem)_2.4rem] items-center gap-x-1.5 border-b border-line px-3 py-2 text-[11px] font-bold tracking-wider text-mute uppercase">
        <span className="w-7" />
        <span>{group !== undefined ? `Group ${String.fromCharCode(65 + group)}` : "Team"}</span>
        <span className="text-right">P</span>
        <span className="text-right">W</span>
        <span className="text-right">L</span>
        <span className="text-right">+/-</span>
        <span className="text-right text-accent">Avg</span>
      </div>
      {lines.map((l, i) => {
        const tm = team(t, l.id);
        return (
          <div
            key={l.id}
            className={`grid grid-cols-[auto_1fr_repeat(4,1.7rem)_2.4rem] items-center gap-x-1.5 px-3 py-2 tabular ${
              cutoff !== undefined && i === cutoff - 1 ? "border-b border-dashed border-accent/60" : ""
            } ${tm?.withdrawn ? "opacity-45" : ""}`}
          >
            <Rank n={i + 1} />
            <span className="min-w-0 text-sm leading-tight font-semibold">
              {tm?.name ? (
                <span className="block truncate">{tm.name}</span>
              ) : (
                tm?.memberIds.map((pid) => (
                  <span key={pid} className="block truncate">
                    {participant(t, pid)?.name}
                  </span>
                ))
              )}
              {tm?.withdrawn && <span className="text-xs font-bold text-loss uppercase">withdrew</span>}
            </span>
            <span className="text-right text-mute">{l.played}</span>
            <span className="text-right">{l.won}</span>
            <span className="text-right text-mute">{l.lost}</span>
            <span className="text-right text-mute">{signed(l.pointsFor - l.pointsAgainst)}</span>
            <span className="text-right font-display text-xl font-extrabold text-accent">{pointsPerMatch(l).toFixed(1)}</span>
          </div>
        );
      })}
      {!hideNote && <div className="border-t border-line px-3 py-2 text-xs text-mute">
        Avg = points per match (win 2, draw 1), so teams with fewer matches aren't behind. Ties: difference per
        match, then scored per match, head-to-head, and a lot drawn at the start.
      </div>}
    </div>
  );
}

/** `hideWinner` drops the trophy box at the end, for views that show the winner elsewhere. */
export function Bracket({ t, playoff = "A", hideWinner }: { t: Tournament; playoff?: Playoff; hideWinner?: boolean }) {
  const bracket = bracketOf(t, playoff);
  if (!bracket) return null;
  const total = bracketRounds(bracket);
  const pm = playoffMatches(t, playoff);
  const winner = playoffWinner(t, playoff);
  const bronze = bronzeMatch(t, playoff);

  const box = (m: Match | undefined, a: Id | null | undefined, b: Id | null | undefined, key: string | number) => {
    const o = m?.result ? outcome(m.result) : undefined;
    const row = (id: Id | null | undefined, side: "a" | "b") => (
      <div className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${o === side ? "font-bold text-accent" : ""}`}>
        <span className="truncate">{id === null ? "Bye" : id === undefined ? "TBD" : teamName(t, id)}</span>
        {m?.result && !m.result.walkover && <span className="tabular">{m.result[side]}</span>}
      </div>
    );
    return (
      <div key={key} className="divide-y divide-line overflow-hidden rounded-xl bg-surface/80 ring-1 ring-line">
        {row(a, "a")}
        {row(b, "b")}
        {m?.result?.sets && m.result.sets.length > 1 && <div className="px-3 py-1 text-right text-[11px] text-mute">{formatResult(m.result)}</div>}
        {m?.result?.walkover && <div className="px-3 py-1 text-right text-[11px] text-mute">Walkover</div>}
      </div>
    );
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pt-px pb-2">
      <div className="flex min-w-max gap-3">
        {Array.from({ length: total }, (_, r) => {
          const entrants = bracketEntrants(bracket, pm, r);
          const final = r === total - 1;
          return (
            <div key={r} className="flex w-44 flex-col sm:w-56">
              <div className="mb-2 text-xs font-bold tracking-widest text-mute uppercase">{bracketRoundName(r, total)}</div>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {Array.from({ length: entrants.length / 2 }, (_, slot) => {
                  const m = pm.find((mm) => !mm.bronze && mm.bracketRound === r && mm.slot === slot);
                  // Played matches show who actually played (entrants can't change after a walkover).
                  return box(m, m?.teamA ?? entrants[slot * 2], m?.teamB ?? entrants[slot * 2 + 1], slot);
                })}
                {final && bronze && (
                  <div>
                    <div className="mb-1.5 text-xs font-bold tracking-widest text-mute uppercase">3rd place</div>
                    {box(bronze, bronze.teamA, bronze.teamB, "bronze")}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {winner && !hideWinner && (
          <div className="flex w-44 flex-col justify-center">
            <div className="rounded-2xl bg-ball p-4 text-ball-ink">
              <Icon name="trophy" className="mb-1 size-7" />
              <div className="text-xs font-bold tracking-widest uppercase opacity-70">
                {playoff === "A" ? "Champions" : "B playoff winners"}
              </div>
              <div className="font-display text-2xl leading-tight font-extrabold uppercase">{teamName(t, winner)}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
