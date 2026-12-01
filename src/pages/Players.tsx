import { useState } from "react";
import { Link } from "react-router";
import { useGroups, usePlayers, useTournaments } from "../data/store";
import { playerStats, winRate } from "../domain/stats";
import { isLeftOut } from "../domain/types";
import { Empty, Icon, PageHeader, pct, plural, Section, TextInput } from "../ui/kit";
import { Avatar } from "../ui/people";

export function Players() {
  const players = usePlayers();
  const tournaments = useTournaments() ?? [];
  const groups = useGroups() ?? [];
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = (players ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.nickname?.toLowerCase().includes(q));

  return (
    <>
      <PageHeader
        kicker={players ? `${players.length} saved` : undefined}
        title="Players"
        actions={
          <Link to="/players/new" className="grid size-10 place-items-center rounded-full bg-ball text-ball-ink" aria-label="New player">
            <Icon name="plus" />
          </Link>
        }
      />
      <Section title="Groups">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-px pb-1">
          {groups.map((g) => (
            <Link
              key={g.id}
              to={`/groups/${g.id}`}
              className="shrink-0 rounded-2xl bg-surface/60 px-4 py-2.5 ring-1 ring-line transition hover:bg-surface"
            >
              <div className="font-semibold whitespace-nowrap">{g.name}</div>
              <div className="text-xs text-mute">{plural(g.playerIds.length, "player")}</div>
            </Link>
          ))}
          <Link
            to="/groups/new"
            className="flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-semibold text-accent ring-1 ring-accent/40"
          >
            <Icon name="plus" className="size-4" /> New group
          </Link>
        </div>
      </Section>

      {players && players.length > 0 && (
        <div className="mb-4">
          <TextInput placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      {players?.length === 0 && (
        <Empty icon="users" title="No players yet">
          Save the people you play with to track their results over time. You can also add players while setting up a
          tournament.
        </Empty>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((p, i) => {
          const s = playerStats(p.id, tournaments);
          const out = isLeftOut(p);
          return (
            <Link
              key={p.id}
              to={`/players/${p.id}`}
              style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
              className="flex flex-col items-center rounded-2xl bg-surface/60 px-3 pt-4 pb-3 text-center ring-1 ring-line transition animate-rise hover:bg-surface"
            >
              <Avatar name={p.name} photo={p.photo} size={72} />
              <div className="mt-2 w-full truncate font-semibold">{p.name}</div>
              {p.nickname && <div className="w-full truncate text-xs text-mute">“{p.nickname}”</div>}
              {out ? (
                <div className="mt-2 text-xs text-mute">No stats</div>
              ) : (
                <div className="mt-2 flex gap-3 text-xs text-mute tabular">
                  <span>
                    <span className="font-semibold text-ink">{s.matches}</span> played
                  </span>
                  {s.matches > 0 && (
                    <span>
                      <span className="font-semibold text-accent">{pct(winRate(s))}</span> won
                    </span>
                  )}
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </>
  );
}
