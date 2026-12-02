import { Link, useNavigate, useParams } from "react-router";
import { usePlayer, usePlayers, useTournaments } from "../data/store";
import { eloStart } from "../domain/elo";
import { playerStats, type Relation, standout, winRate } from "../domain/stats";
import { isLeftOut, racketLabel } from "../domain/types";
import { useRatings } from "../ui/elo";
import { EloChart } from "../ui/elo-chart";
import { formatDate } from "../ui/formats";
import { Card, Empty, IconButton, PageHeader, pct, plural, Section } from "../ui/kit";
import { Avatar } from "../ui/people";
import { WinTrend } from "../ui/trend";

export function PlayerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const player = usePlayer(id);
  const saved = usePlayers();
  const players = saved ?? [];
  const tournaments = useTournaments();
  const ratings = useRatings(saved, tournaments);
  if (player === undefined || !tournaments || !ratings) return null;
  if (!player) return <PageHeader back title="Not found" />;

  const out = isLeftOut(player);
  const hidden = new Set(players.filter(isLeftOut).map((p) => p.id));
  const s = playerStats(player.id, tournaments, hidden);
  const best = standout(s.partners, "best");
  const nemesis = standout(s.opponents, "worst");
  const photoOf = (key: string) => players.find((p) => p.id === key)?.photo;
  const recent = s.form.slice(-10);

  const elo = ratings.get(player.id);
  const rated = players
    .filter((p) => !hidden.has(p.id))
    .map((p) => ratings.get(p.id))
    .filter((r) => r && r.matches > 0)
    .sort((x, y) => y!.rating - x!.rating);
  const rank = elo && elo.matches > 0 ? rated.indexOf(elo) + 1 : undefined;
  // Change over the last tournament this player was rated in.
  const lastId = elo?.history.at(-1)?.tournamentId;
  const lastSteps = elo?.history.filter((h) => h.tournamentId === lastId) ?? [];
  const lastChange = lastSteps.length ? Math.round(lastSteps.at(-1)!.after - lastSteps[0]!.before) : undefined;

  const relationRow = (r: Relation) => {
    const saved = players.some((p) => p.id === r.key);
    const body = (
      <>
        <Avatar name={r.name} photo={photoOf(r.key)} size={32} />
        <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
        <span className="text-sm text-mute tabular">
          {r.won}–{r.lost}
        </span>
        <span className="w-12 text-right font-display text-xl font-extrabold tabular">{pct(winRate(r))}</span>
      </>
    );
    return saved ? (
      <Link key={r.key} to={`/players/${r.key}`} className="flex items-center gap-3 py-2">
        {body}
      </Link>
    ) : (
      <div key={r.key} className="flex items-center gap-3 py-2">
        {body}
      </div>
    );
  };

  return (
    <>
      <PageHeader back title="" actions={<IconButton icon="settings" label="Player settings" onClick={() => navigate(`/players/${player.id}/edit`)} />} />

      <div className="-mt-2 mb-7 flex items-center gap-5 animate-rise">
        <Avatar name={player.name} photo={player.photo} size={104} />
        <div className="min-w-0">
          {/* Long names wrap to three lines; a size smaller keeps them within the photo's height, so they don't push up into the header. */}
          <h1
            className={`font-display leading-[0.9] font-extrabold break-words uppercase ${
              player.name.trim().split(/s+/).length >= 3 || player.name.length > 16 ? "text-4xl" : "text-5xl"
            }`}
          >
            {player.name}
          </h1>
          {player.nickname && <div className="mt-1.5 text-sm text-mute">“{player.nickname}”</div>}
        </div>
      </div>

      {out ? (
        <Empty icon="chart" title="Left out of Elo and stats">
          {player.name} chose not to be part of Elo or stats. Past matches stay as they were for everyone else.
        </Empty>
      ) : (
        <>
          <div className="mb-4 py-4 text-center">
            {/* Outer columns of equal width keep the number centred, with the label just left of it. */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-2">
              <span className="justify-self-end text-xs font-semibold tracking-wider text-mute uppercase">Elo</span>
              <span className="font-display text-7xl leading-none font-extrabold text-accent tabular">
                {Math.round(elo?.rating ?? eloStart)}
              </span>
            </div>
            {rank && (
              <div className="mt-2 text-sm text-mute tabular">
                {[
                  `#${rank} of ${rated.length} in the club`,
                  `peak ${Math.round(elo!.peak)}`,
                  lastChange !== undefined && `${lastChange > 0 ? "+" : lastChange < 0 ? "−" : "±"}${Math.abs(lastChange)} last session`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            )}
          </div>

          {elo && elo.history.length >= 2 && (
            <div className="mb-7">
              <EloChart history={elo.history} names={new Map(tournaments.map((t) => [t.id, t.name]))} />
            </div>
          )}

          {s.matches === 0 ? (
            <Empty icon="chart" title="No matches yet">
              Stats show up here once {player.name} has played in a tournament.
            </Empty>
          ) : (
            <>
              <div className="mb-7 grid grid-cols-3 gap-2">
                <Card className="px-2 py-3 text-center">
                  <div className="font-display text-3xl leading-none font-extrabold tabular">{s.tournaments}</div>
                  <div className="mt-1 text-[10px] font-bold tracking-widest text-mute uppercase">Sessions</div>
                </Card>
                <Card className="px-2 py-3 text-center">
                  <div className="font-display text-3xl leading-none font-extrabold tabular">{pct(winRate(s))}</div>
                  <div className="mt-1 text-[10px] font-bold tracking-widest text-mute uppercase">Win rate</div>
                </Card>
                <Card className="flex flex-col items-center px-2 py-3 text-center">
                  {best ? (
                    <>
                      <Avatar name={best.name} photo={photoOf(best.key)} size={30} />
                      <div className="mt-1 w-full truncate text-sm leading-tight font-semibold">{best.name}</div>
                      <div className="text-xs text-mute tabular">{pct(winRate(best))}</div>
                    </>
                  ) : (
                    <div className="font-display text-3xl leading-none font-extrabold">–</div>
                  )}
                  <div className="mt-1 text-[10px] font-bold tracking-widest text-mute uppercase">Best partner</div>
                </Card>
              </div>

              <Section title="Form" aside={<span className="text-xs text-mute">Last {plural(recent.length, "match", "matches")}</span>}>
                <div className="flex gap-1.5">
                  {recent.map((o, i) => (
                    <span
                      key={i}
                      title={o}
                      className={`grid size-8 place-items-center rounded-lg font-display text-base font-extrabold ${
                        o === "won" ? "bg-ball text-ball-ink" : o === "lost" ? "bg-ink/15 text-ink" : "text-mute ring-1 ring-line"
                      }`}
                    >
                      {o === "won" ? "W" : o === "lost" ? "L" : "D"}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-sm text-mute tabular">
                  {s.won} won · {s.drawn > 0 ? `${s.drawn} drawn · ` : ""}
                  {s.lost} lost · {(s.pointsFor / s.matches).toFixed(1)} points per match
                </p>
              </Section>

              {s.history.length > 1 && (
                <Section title="Trend">
                  <WinTrend history={s.history} />
                </Section>
              )}

              {nemesis && (
                <div className="mb-7">
                  <Card className="p-3.5">
                    <div className="text-[10px] font-bold tracking-widest text-ink uppercase">Toughest opponent</div>
                    <div className="mt-2 flex items-center gap-2">
                      <Avatar name={nemesis.name} photo={photoOf(nemesis.key)} size={32} />
                      <span className="truncate font-semibold">{nemesis.name}</span>
                    </div>
                    <div className="mt-1 text-xs text-mute">
                      {pct(winRate(nemesis))} won in {plural(nemesis.matches, "match", "matches")}
                    </div>
                  </Card>
                </div>
              )}

              {s.partners.length > 0 && (
                <Section title="Partners" aside={<span className="text-xs text-mute">W–L · win rate</span>}>
                  <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">{s.partners.slice(0, 8).map(relationRow)}</div>
                </Section>
              )}

              {s.opponents.length > 0 && (
                <Section title="Opponents" aside={<span className="text-xs text-mute">W–L · win rate</span>}>
                  <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">{s.opponents.slice(0, 8).map(relationRow)}</div>
                </Section>
              )}

              <Section title="Tournaments">
                <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
                  {[...s.history].reverse().map((h) => (
                    <Link key={h.tournamentId} to={`/t/${h.tournamentId}`} className="flex items-center gap-3 py-2.5">
                      <span className="w-10 text-center font-display text-2xl font-extrabold text-accent tabular">{h.rank ? `#${h.rank}` : "–"}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{h.name}</span>
                        <span className="block text-xs text-mute">{formatDate(h.date)}</span>
                      </span>
                      <span className="text-sm text-mute tabular">
                        {h.won}/{h.matches} won
                      </span>
                    </Link>
                  ))}
                </div>
              </Section>
            </>
          )}
        </>
      )}

      <Section title="Player info">
        <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line text-sm">
          {[
            { label: "Department", value: player.department },
            { label: "Plays", value: player.hand && `${player.hand === "left" ? "Left" : "Right"}-handed` },
            { label: "Side", value: player.side && `${player.side === "left" ? "Left" : "Right"} side` },
            { label: "Racket", value: racketLabel(player.racket) },
            {
              label: "Email",
              value: player.email && (
                <a href={`mailto:${player.email}`} className="text-accent">
                  {player.email}
                </a>
              ),
            },
            {
              label: "Member since",
              value: new Date(player.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" }),
            },
          ]
            .filter((row) => row.value)
            .map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-mute">{row.label}</span>
                <span className="min-w-0 truncate text-right font-semibold">{row.value}</span>
              </div>
            ))}
        </div>
      </Section>
    </>
  );
}
