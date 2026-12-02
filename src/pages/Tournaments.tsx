import { Link, useNavigate } from "react-router";
import { useTournaments } from "../data/store";
import { useClubName } from "../data/sync";
import { describeScoring } from "../domain/scoring";
import { individualStandings, teamStandings } from "../domain/standings";
import { champion, teamName } from "../domain/tournament";
import { isTeamFormat, type Tournament } from "../domain/types";
import { formatDate, formats } from "../ui/formats";
import { Empty, Icon, IconButton, PageHeader, Section } from "../ui/kit";
import { BallLines } from "../ui/logo";

function leader(t: Tournament): string | undefined {
  if (t.format === "groups") {
    const c = champion(t);
    return c ? teamName(t, c) : undefined;
  }
  if (isTeamFormat(t.format)) {
    const top = teamStandings(t)[0];
    return top?.played ? teamName(t, top.id) : undefined;
  }
  const top = individualStandings(t)[0];
  return top?.played ? t.participants.find((p) => p.id === top.id)?.name : undefined;
}

export function Tournaments() {
  const tournaments = useTournaments();
  const navigate = useNavigate();
  const club = useClubName();
  const live = tournaments?.filter((t) => t.status === "active") ?? [];
  const past = tournaments?.filter((t) => t.status === "finished") ?? [];

  return (
    <>
      <PageHeader
        kicker={club ?? "Padelo"}
        title="Tournaments"
        actions={
          <>
            <IconButton icon="help" label="How it works" onClick={() => navigate("/help")} />
            <IconButton icon="settings" label="Settings" onClick={() => navigate("/settings")} />
          </>
        }
      />

      <Link
        to="/new"
        className="group relative mb-8 flex items-center justify-between overflow-hidden rounded-3xl bg-ball px-5 py-5 text-ball-ink shadow-[0_18px_50px_-20px_rgb(215_255_61/0.7)] animate-rise"
      >
        <div>
          <div className="text-xs font-bold tracking-[0.2em] uppercase opacity-70">Start</div>
          <div className="font-display text-4xl leading-none font-extrabold uppercase">New tournament</div>
        </div>
        <span className="grid size-12 place-items-center rounded-full bg-ball-ink text-ball transition group-hover:rotate-90">
          <Icon name="plus" className="size-6" />
        </span>
        <BallLines className="pointer-events-none absolute -right-6 -bottom-10 size-40 opacity-15" strokeWidth={1.2} />
      </Link>

      {tournaments && tournaments.length === 0 && (
        <Empty icon="trophy" title="No tournaments yet">
          Add your players, pick courts and a format. The app draws the rounds and keeps score.
        </Empty>
      )}

      {live.length > 0 && (
        <Section title="Live">
          <div className="space-y-3">
            {live.map((t, i) => (
              <TournamentRow key={t.id} t={t} live delay={i} />
            ))}
          </div>
        </Section>
      )}

      {past.length > 0 && (
        <Section title="History">
          <div className="space-y-2">
            {past.map((t, i) => (
              <TournamentRow key={t.id} t={t} delay={i + live.length} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function TournamentRow({ t, live, delay }: { t: Tournament; live?: boolean; delay: number }) {
  const winner = leader(t);
  const people = isTeamFormat(t.format) ? `${t.teams.length} teams` : `${t.participants.filter((p) => p.active).length} players`;
  return (
    <Link
      to={`/t/${t.id}`}
      style={{ animationDelay: `${delay * 50}ms` }}
      className={`flex items-center gap-4 rounded-2xl px-4 py-3.5 ring-1 ring-line transition animate-rise hover:bg-ink/5 ${
        live ? "bg-surface" : "bg-surface/40"
      }`}
    >
      <div className="w-12 shrink-0 text-center">
        <div className="font-display text-3xl leading-none font-extrabold tabular">{new Date(`${t.date}T12:00`).getDate()}</div>
        <div className="text-[11px] font-bold tracking-widest text-mute uppercase">
          {new Date(`${t.date}T12:00`).toLocaleDateString("en-GB", { month: "short" })}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {live && <span className="size-2 animate-pulse rounded-full bg-ball" />}
          <span className="truncate font-semibold">{t.name}</span>
        </div>
        <div className="truncate text-sm text-mute">
          {formats[t.format].label} · {people} · {live ? `Round ${t.rounds.length}` : describeScoring(t.scoring)}
        </div>
        {winner && (
          <div className="mt-0.5 flex items-center gap-1 truncate text-sm text-accent">
            <Icon name="trophy" className="size-3.5" />
            {winner}
          </div>
        )}
      </div>
      <span className="sr-only">{formatDate(t.date)}</span>
      <Icon name="chevron" className="size-5 text-mute" />
    </Link>
  );
}
