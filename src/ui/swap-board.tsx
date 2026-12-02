import { useState } from "react";
import { participant, roundMatches } from "../domain/tournament";
import type { Id, Round, Tournament } from "../domain/types";
import { Avatar } from "./people";

/** The current round as tappable names: tap two to swap them. Courts with a score are locked. */
export function SwapBoard({
  t,
  round,
  players,
  onSwap,
}: {
  t: Tournament;
  round: Round;
  players: readonly { id: Id; photo?: string }[];
  onSwap: (x: Id, y: Id) => void;
}) {
  const [from, setFrom] = useState<Id>();
  const matches = roundMatches(t, round.index).sort((a, b) => (a.court < 0 ? 99 : a.court) - (b.court < 0 ? 99 : b.court));

  const tap = (id: Id) => {
    if (from === undefined) return setFrom(id);
    if (from !== id) onSwap(from, id);
    setFrom(undefined);
  };

  const chip = (id: Id, locked: boolean) => {
    const name = participant(t, id)?.name ?? "?";
    const photo = players.find((p) => p.id === participant(t, id)?.playerId)?.photo;
    return (
      <button
        key={id}
        type="button"
        disabled={locked}
        onClick={() => tap(id)}
        aria-pressed={from === id}
        className={`flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm font-semibold ring-1 transition disabled:opacity-50 ${
          from === id ? "bg-ball text-ball-ink ring-ball" : "bg-surface ring-line enabled:hover:ring-accent"
        }`}
      >
        <Avatar name={name} photo={photo} size={26} />
        <span className="truncate">{name}</span>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">{from === undefined ? "Tap a player, then the one to swap with." : "Now tap who to swap with."}</p>
      {matches.map((m) => {
        const locked = !!m.result;
        return (
          <div key={m.id} className="rounded-2xl bg-surface/60 p-3 ring-1 ring-line">
            <div className="mb-2 text-xs font-bold tracking-widest text-mute uppercase">
              {(m.court >= 0 ? t.courts[m.court] : undefined) ?? "Next up"}
              {locked && " · scored"}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="grid gap-1.5">{m.a.map((id) => chip(id, locked))}</div>
              <span className="text-xs font-bold text-mute">vs</span>
              <div className="grid gap-1.5">{m.b.map((id) => chip(id, locked))}</div>
            </div>
          </div>
        );
      })}
      {round.byes.length > 0 && (
        <div className="rounded-2xl bg-surface/60 p-3 ring-1 ring-line">
          <div className="mb-2 text-xs font-bold tracking-widest text-mute uppercase">Sitting out</div>
          <div className="grid grid-cols-2 gap-1.5">{round.byes.map((id) => chip(id, false))}</div>
        </div>
      )}
    </div>
  );
}
