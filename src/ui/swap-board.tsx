import { useState } from "react";
import { participant, roundMatches, swapPlayers, swapTeams, team, teamName } from "../domain/tournament";
import { type Id, isTeamFormat, type Match, type Round, type Tournament } from "../domain/types";
import { Avatar } from "./people";

const groupName = (g: number) => `Group ${String.fromCharCode(65 + g)}`;

/**
 * The current round as tappable players, or teams in team formats: tap two to swap them. Courts
 * with a score are locked, and once one is picked, only swaps the schedule allows stay tappable.
 */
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
  const teams = isTeamFormat(t.format);
  const swap = teams ? swapTeams : swapPlayers;
  const matches = roundMatches(t, round.index).sort((a, b) => (a.court < 0 ? 99 : a.court) - (b.court < 0 ? 99 : b.court));
  const sides = (m: Match): Id[][] => (teams ? [[m.teamA!], [m.teamB!]] : [m.a, m.b]);
  const photo = (pid: Id) => players.find((p) => p.id === participant(t, pid)?.playerId)?.photo;

  const tap = (id: Id) => {
    if (from === undefined) return setFrom(id);
    if (from !== id) onSwap(from, id);
    setFrom(undefined);
  };

  const chip = (id: Id, locked: boolean) => {
    const name = teams ? teamName(t, id) : (participant(t, id)?.name ?? "?");
    const members = teams ? (team(t, id)?.memberIds ?? []) : [id];
    const blocked = locked || (from !== undefined && from !== id && swap(t, from, id) === t);
    return (
      <button
        key={id}
        type="button"
        disabled={blocked}
        onClick={() => tap(id)}
        aria-pressed={from === id}
        className={`flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm font-semibold ring-1 transition disabled:opacity-40 ${
          from === id ? "bg-ball text-ball-ink ring-ball" : "bg-surface ring-line enabled:hover:ring-accent"
        }`}
      >
        <span className="flex shrink-0 -space-x-2">
          {members.map((pid) => (
            <Avatar key={pid} name={participant(t, pid)?.name ?? "?"} photo={photo(pid)} size={26} />
          ))}
        </span>
        <span className="truncate">{name}</span>
      </button>
    );
  };

  const groupOf = (id: Id | undefined) => (t.format === "groups" ? team(t, id)?.group : undefined);
  const byeGroups = [...new Set(round.byes.map(groupOf))].sort((a, b) => (a ?? 0) - (b ?? 0));

  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">
        {from === undefined
          ? `Tap a ${teams ? "team" : "player"}, then the one to swap with.`
          : t.format === "groups"
            ? "Now tap who to swap with. Only teams in the same group that haven't met yet can swap in."
            : t.format === "teams"
              ? "Now tap who to swap with. Swaps that would replay a match are greyed out."
              : "Now tap who to swap with."}
      </p>
      {matches.map((m) => {
        const locked = !!m.result;
        const group = groupOf(m.teamA);
        const [a, b] = sides(m);
        return (
          <div key={m.id} className="rounded-2xl bg-surface/60 p-3 ring-1 ring-line">
            <div className="mb-2 text-xs font-bold tracking-widest text-mute uppercase">
              {(m.court >= 0 ? t.courts[m.court] : undefined) ?? "Next up"}
              {group !== undefined && ` · ${groupName(group)}`}
              {locked && " · scored"}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div className="grid gap-1.5">{a!.map((id) => chip(id, locked))}</div>
              <span className="text-xs font-bold text-mute">vs</span>
              <div className="grid gap-1.5">{b!.map((id) => chip(id, locked))}</div>
            </div>
          </div>
        );
      })}
      {byeGroups.map((g) => (
        <div key={g ?? "all"} className="rounded-2xl bg-surface/60 p-3 ring-1 ring-line">
          <div className="mb-2 text-xs font-bold tracking-widest text-mute uppercase">
            Sitting out{g !== undefined && ` · ${groupName(g)}`}
          </div>
          <div className={`grid gap-1.5 ${teams ? "" : "grid-cols-2"}`}>
            {round.byes.filter((id) => groupOf(id) === g).map((id) => chip(id, false))}
          </div>
        </div>
      ))}
    </div>
  );
}
