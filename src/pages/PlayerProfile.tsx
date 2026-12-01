import { Link, useNavigate, useParams } from "react-router";
import { usePlayer, usePlayers, useTournaments } from "../data/store";
import { playerStats, type Relation, standout, winRate } from "../domain/stats";
import { racketLabel } from "../domain/types";
import { formatDate } from "../ui/formats";
import { Card, Empty, IconButton, PageHeader, pct, plural, Section } from "../ui/kit";
import { Avatar } from "../ui/people";
import { WinTrend } from "../ui/trend";

export function PlayerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const player = usePlayer(id);
  const players = usePlayers() ?? [];
  const tournaments = useTournaments();
  if (player === undefined || !tournaments) return null;
  if (!player) return <PageHeader back title="Not found" />;

  const s = playerStats(player.id, tournaments);
  const best = standout(s.partners, "best");
  const nemesis = standout(s.opponents, "worst");
  const photoOf = (key: string) => players.find((p) => p.id === key)?.photo;
  const recent = s.form.slice(-10);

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
      <PageHeader back title="" actions={<IconButton icon="edit" label="Edit player" onClick={() => navigate(`/players/${player.id}/edit`)} />} />

      <div className="-mt-4 mb-7 flex items-center gap-5 animate-rise">
        <Avatar name={player.name} photo={player.photo} size={104} />
        <div className="min-w-0">
          <h1 className="font-display text-5xl leading-[0.9] font-extrabold break-words uppercase">{player.name}</h1>
          <div className="mt-1.5 text-sm text-mute">
            {[player.nickname && `“${player.nickname}”`, player.hand && `${player.hand}-handed`].filter(Boolean).join(" · ") ||
              `Since ${new Date(player.createdAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`}
          </div>
          {racketLabel(player.racket) && <div className="mt-1 text-sm text-mute">{racketLabel(player.racket)}</div>}
          {player.email && (
            <a href={`mailto:${player.email}`} className="mt-1 block truncate text-sm text-accent">
              {player.email}
            </a>
          )}
        </div>
      </div>

      {s.matches === 0 ? (
        <Empty icon="chart" title="No matches yet">
          Stats show up here once {player.name} has played in a tournament.
        </Empty>
      ) : (
        <>
          <div className="mb-7 grid grid-cols-4 gap-2">
            {[
              { label: "Win rate", value: pct(winRate(s)), accent: true },
              { label: "Matches", value: s.matches },
              { label: "Events", value: s.tournaments },
              { label: "Titles", value: s.titles },
            ].map((k) => (
              <Card key={k.label} className="px-2 py-3 text-center">
                <div className={`font-display text-3xl leading-none font-extrabold tabular ${k.accent ? "text-accent" : ""}`}>{k.value}</div>
                <div className="mt-1 text-[10px] font-bold tracking-widest text-mute uppercase">{k.label}</div>
              </Card>
            ))}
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

          {(best || nemesis) && (
            <div className="mb-7 grid grid-cols-2 gap-2">
              {best && (
                <Card className="p-3.5">
                  <div className="text-[10px] font-bold tracking-widest text-accent uppercase">Best partner</div>
                  <div className="mt-2 flex items-center gap-2">
                    <Avatar name={best.name} photo={photoOf(best.key)} size={32} />
                    <span className="truncate font-semibold">{best.name}</span>
                  </div>
                  <div className="mt-1 text-xs text-mute">
                    {pct(winRate(best))} in {plural(best.matches, "match", "matches")}
                  </div>
                </Card>
              )}
              {nemesis && (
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
              )}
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
  );
}
