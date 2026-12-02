import { useState } from "react";
import { Link } from "react-router";
import { useGroups, usePlayers, useTournaments } from "../data/store";
import { useClubName } from "../data/sync";
import { eloStart } from "../domain/elo";
import { playerStats, winRate } from "../domain/stats";
import { departmentKey, departments, isLeftOut } from "../domain/types";
import { useRatings } from "../ui/elo";
import { Empty, Icon, PageHeader, Picker, pct, plural, Section, TextInput } from "../ui/kit";
import { Avatar } from "../ui/people";

type Sort = "name" | "matches" | "elo" | "rate" | "newest";

const sorts: { value: Sort; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "matches", label: "Matches played" },
  { value: "elo", label: "Elo" },
  { value: "rate", label: "Win rate" },
  { value: "newest", label: "Recently added" },
];

export function Players() {
  const players = usePlayers();
  const loaded = useTournaments();
  const tournaments = loaded ?? [];
  const ratings = useRatings(players, loaded);
  const groups = useGroups() ?? [];
  const club = useClubName();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [dept, setDept] = useState("");
  const q = query.trim().toLowerCase();

  const all = (players ?? []).map((p) => {
    const out = isLeftOut(p);
    const s = playerStats(p.id, tournaments);
    return { p, s, out, elo: ratings?.get(p.id)?.rating ?? eloStart, rate: winRate(s) };
  });
  const depts = departments(players ?? []);
  const filtered = !!q || !!dept;
  const shown = all.filter(
    ({ p }) =>
      (!dept || departmentKey(p.department) === dept) &&
      (!q || p.name.toLowerCase().includes(q) || p.nickname?.toLowerCase().includes(q)),
  );
  const byName = (x: (typeof all)[number], y: (typeof all)[number]) => x.p.name.localeCompare(y.p.name);
  shown.sort((x, y) => {
    if (sort === "name") return byName(x, y);
    if (sort === "newest") return y.p.createdAt - x.p.createdAt;
    // Players left out of stats have no numbers to sort by: they go last.
    if (x.out !== y.out) return x.out ? 1 : -1;
    const v = (r: typeof x) => (sort === "matches" ? r.s.matches : sort === "elo" ? r.elo : r.rate);
    return v(y) - v(x) || y.s.matches - x.s.matches || byName(x, y);
  });

  return (
    <>
      <PageHeader
        kicker={club}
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
          <div className="mt-2 flex items-center justify-between gap-3 border-b border-line pb-2 text-xs text-mute">
            <span className="font-bold text-accent tabular">
              {filtered ? `${shown.length} of ${plural(all.length, "player")}` : plural(all.length, "player")}
            </span>
            <div className="flex min-w-0 items-center gap-4">
              {depts.length > 0 && (
                <Picker
                  icon="users"
                  label="Filter by department"
                  value={dept}
                  onChange={setDept}
                  options={[{ value: "", label: "All departments" }, ...depts.map((d) => ({ value: d.key, label: d.name }))]}
                />
              )}
              <Picker icon="sort" label="Sort players" value={sort} onChange={setSort} options={sorts} />
            </div>
          </div>
        </div>
      )}
      {players?.length === 0 && (
        <Empty icon="users" title="No players yet">
          Save the people you play with to track their results over time. You can also add players while setting up a
          tournament.
        </Empty>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map(({ p, s, out, elo }, i) => {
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
              {/* Only the stat being sorted by; sorting by name or newest shows none. */}
              {(sort === "matches" || sort === "elo" || sort === "rate") && (
                <div className="mt-2 text-xs text-mute tabular">
                  {out ? (
                    "No stats"
                  ) : sort === "matches" ? (
                    <>
                      <span className="font-semibold text-accent">{s.matches}</span> played
                    </>
                  ) : s.matches === 0 ? (
                    "No matches yet"
                  ) : sort === "elo" ? (
                    <>
                      <span className="font-semibold text-accent">{Math.round(elo)}</span> Elo
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-accent">{pct(winRate(s))}</span> won
                    </>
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
