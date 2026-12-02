import { useState } from "react";
import { Link } from "react-router";
import { usePlayers, useTournaments } from "../data/store";
import { eloStart } from "../domain/elo";
import { headToHead, playerStats, sharedPlaces, winRate } from "../domain/stats";
import { winners } from "../domain/tournament";
import { departmentKey, departments, type Id, isLeftOut, type Player, type Tournament } from "../domain/types";
import { formatDate } from "../ui/formats";
import { useRatings } from "../ui/elo";
import { Card, Empty, Icon, PageHeader, Picker, pct, plural, Section, Segmented, Sheet, TextInput } from "../ui/kit";
import { Avatar } from "../ui/people";

type Sort = "elo" | "rate" | "sessions" | "share";

export function Stats() {
  const saved = usePlayers();
  const loaded = useTournaments();
  const ratings = useRatings(saved, loaded);
  const everyone = saved ?? [];
  // Players who left the stats are out of the leaderboard, head-to-head and everyone else's numbers.
  const hidden = new Set(everyone.filter(isLeftOut).map((p) => p.id));
  const players = everyone.filter((p) => !hidden.has(p.id));
  const tournaments = loaded ?? [];
  const [sort, setSort] = useState<Sort>("elo");
  const [dept, setDept] = useState("");
  const depts = departments(players);
  const [a, setA] = useState<Id>("");
  const [b, setB] = useState<Id>("");

  const rows = players
    .map((p) => ({ p, s: playerStats(p.id, tournaments, hidden) }))
    .filter((r) => r.s.matches > 0)
    .map((r) => ({
      ...r,
      elo: ratings?.get(r.p.id)?.rating ?? eloStart,
      rate: winRate(r.s),
      // Share of the points (or games) played that they won: the same scale for 24 points, 4 games or sets.
      share: r.s.pointsFor / (r.s.pointsFor + r.s.pointsAgainst || 1),
    }));
  // Percentages are noisy for a handful of matches; those players go below the rest.
  const minMatches = 5;
  const value = (r: (typeof rows)[number]) =>
    sort === "elo" ? r.elo : sort === "rate" ? r.rate : sort === "sessions" ? r.s.tournaments : r.share;
  const ranked = sort === "rate" || sort === "share";
  rows.sort(
    (x, y) =>
      (ranked ? Number(y.s.matches >= minMatches) - Number(x.s.matches >= minMatches) : 0) ||
      value(y) - value(x) ||
      y.s.matches - x.s.matches,
  );

  // The department filter narrows the leaderboard only; head-to-head still lists everyone.
  const board = dept ? rows.filter((r) => departmentKey(r.p.department) === dept) : rows;
  const fadeFew = ranked && board.some((r) => r.s.matches >= minMatches);
  // Equal values as shown (rounded Elo, whole percent) share a place, never across the match minimum.
  const places = sharedPlaces(board, (r) => {
    const shown = sort === "elo" ? Math.round(r.elo) : sort === "sessions" ? r.s.tournaments : Math.round(value(r) * 100);
    return ranked ? `${r.s.matches >= minMatches}:${shown}` : shown;
  });
  const h = a && b && a !== b ? headToHead(a, b, tournaments) : undefined;
  const nameOf = (id: Id) => players.find((p) => p.id === id)?.name ?? "";

  return (
    <>
      <PageHeader kicker="All time" title="Stats" />
      {rows.length === 0 ? (
        <Empty icon="chart" title="Nothing to show yet">
          Play a tournament with saved players and their numbers land here.
        </Empty>
      ) : (
        <>
          <Section
            title="Leaderboard"
            aside={
              depts.length > 0 && (
                <div className="text-xs">
                  <Picker
                    icon="users"
                    label="Filter by department"
                    value={dept}
                    onChange={setDept}
                    options={[{ value: "", label: "All departments" }, ...depts.map((d) => ({ value: d.key, label: d.name }))]}
                  />
                </div>
              )
            }
          >
            <div className="mb-3">
              <Segmented<Sort>
                value={sort}
                onChange={setSort}
                options={[
                  { value: "elo", label: "Elo" },
                  { value: "rate", label: "Win %" },
                  { value: "sessions", label: "Sessions" },
                  { value: "share", label: "Points %" },
                ]}
              />
            </div>
            <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
              {board.length === 0 && <div className="py-3 text-sm text-mute">Nobody in this department has played yet.</div>}
              {board.map((r, i) => (
                <Link key={r.p.id} to={`/players/${r.p.id}`} className={`flex items-center gap-3 py-2.5 ${fadeFew && r.s.matches < minMatches ? "opacity-60" : ""}`}>
                  <span className="w-6 text-center font-display text-lg font-extrabold text-mute tabular">{places[i]}</span>
                  <Avatar name={r.p.name} photo={r.p.photo} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.p.name}</span>
                    <span className="block text-xs text-mute tabular">
                      {plural(r.s.matches, "match", "matches")} Â· {plural(r.s.tournaments, "session")}
                      {r.s.titles ? ` Â· ${plural(r.s.titles, "title")}` : ""}
                    </span>
                  </span>
                  <span className="font-display text-2xl font-extrabold text-accent tabular">
                    {sort === "elo" ? Math.round(r.elo) : sort === "rate" ? pct(r.rate) : sort === "share" ? pct(r.share) : r.s.tournaments}
                  </span>
                </Link>
              ))}
            </div>
            {fadeFew && (
              <p className="mt-2 text-xs text-mute">Players with fewer than {minMatches} matches are listed below the rest.</p>
            )}
          </Section>

          <Section title="Head to head">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              {[
                { v: a, set: setA },
                null,
                { v: b, set: setB },
              ].map((sel, i) =>
                sel ? (
                  <PlayerPick key={i} value={sel.v} players={rows.map((r) => r.p)} onChange={sel.set} />
                ) : (
                  <span key={i} className="font-display text-xl font-extrabold text-mute">
                    VS
                  </span>
                ),
              )}
            </div>
            {h && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Card className="p-4">
                  <div className="text-[10px] font-bold tracking-widest text-mute uppercase">Against each other</div>
                  {h.against.matches ? (
                    <>
                      <div className="mt-1 font-display text-4xl font-extrabold tabular">
                        {h.against.aWon}
                        <span className="text-mute">â€“</span>
                        {h.against.bWon}
                      </div>
                      <div className="text-xs text-mute">
                        {h.against.aWon === h.against.bWon
                          ? "Level"
                          : `${nameOf(h.against.aWon > h.against.bWon ? a : b)} leads`}
                        {h.against.drawn ? ` Â· ${h.against.drawn} drawn` : ""}
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 text-sm text-mute">Never met</div>
                  )}
                </Card>
                <Card className="p-4">
                  <div className="text-[10px] font-bold tracking-widest text-mute uppercase">As partners</div>
                  {h.together.matches ? (
                    <>
                      <div className="mt-1 font-display text-4xl font-extrabold text-accent tabular">{pct(h.together.won / h.together.matches)}</div>
                      <div className="text-xs text-mute">
                        {h.together.won} of {h.together.matches} won
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 text-sm text-mute">Never partnered</div>
                  )}
                </Card>
              </div>
            )}
          </Section>

          <TournamentWinners tournaments={tournaments} players={everyone} />
        </>
      )}
    </>
  );
}

/** A field that opens a sheet with a search box over the players, by name or nickname. */
function PlayerPick({ value, players, onChange }: { value: Id; players: readonly Player[]; onChange: (id: Id) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = players.find((p) => p.id === value);
  const q = query.trim().toLocaleLowerCase();
  const shown = [...players]
    .filter((p) => !q || p.name.toLocaleLowerCase().includes(q) || p.nickname?.toLocaleLowerCase().includes(q))
    .sort((x, y) => x.name.localeCompare(y.name));
  const close = () => {
    setOpen(false);
    setQuery("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full min-w-0 items-center gap-2 rounded-xl bg-page/60 px-3 py-2.5 text-left ring-1 ring-line outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {picked && <Avatar name={picked.name} photo={picked.photo} size={26} />}
        <span className={`min-w-0 flex-1 truncate ${picked ? "font-semibold" : "text-mute"}`}>{picked?.name ?? "Pick player"}</span>
        <Icon name="chevron" className="size-3.5 shrink-0 rotate-90 text-mute" />
      </button>
      <Sheet open={open} onClose={close} title="Pick player">
        <TextInput type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        <div className="mt-3 divide-y divide-line">
          {shown.length === 0 && <div className="py-3 text-sm text-mute">No one called â€œ{query.trim()}â€.</div>}
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChange(p.id);
                close();
              }}
              className={`flex w-full items-center gap-3 py-2.5 text-left ${p.id === value ? "text-accent" : ""}`}
            >
              <Avatar name={p.name} photo={p.photo} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                {p.nickname && <span className="block truncate text-xs text-mute">â€œ{p.nickname}â€</span>}
              </span>
              {p.id === value && <Icon name="check" className="size-5 shrink-0" />}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

/** Finished tournaments, newest first, with who won each. */
function TournamentWinners({ tournaments, players }: { tournaments: readonly Tournament[]; players: readonly Player[] }) {
  const [all, setAll] = useState(false);
  const list = tournaments
    .filter((t) => t.status === "finished")
    .map((t) => ({ t, won: winners(t) }))
    .filter((r) => r.won.length > 0)
    .sort((x, y) => y.t.date.localeCompare(x.t.date) || y.t.createdAt - x.t.createdAt);
  if (list.length === 0) return null;
  const limit = 10;
  const photo = (playerId?: Id) => players.find((p) => p.id === playerId)?.photo;

  return (
    <Section title="Tournament winners">
      <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
        {(all ? list : list.slice(0, limit)).map(({ t, won }) => (
          <Link key={t.id} to={`/t/${t.id}`} className="flex items-center gap-3 py-2.5">
            <div className="flex shrink-0 -space-x-3">
              {won.map((p) => (
                <span key={p.id} className="rounded-full ring-2 ring-surface">
                  <Avatar name={p.name} photo={photo(p.playerId)} size={36} />
                </span>
              ))}
            </div>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{won.map((p) => p.name).join(" & ")}</span>
              <span className="block truncate text-xs text-mute">
                {t.name} Â· {formatDate(t.date)}
              </span>
            </span>
            <Icon name="trophy" className="size-4 shrink-0 text-accent" />
          </Link>
        ))}
      </div>
      {list.length > limit && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-sm font-semibold text-accent">
          {all ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </Section>
  );
}
