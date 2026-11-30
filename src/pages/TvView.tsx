import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { usePlayers, useTournament } from "../data/store";
import { describeScoring } from "../domain/scoring";
import { individualStandings, teamStandings } from "../domain/standings";
import { champion, currentRound, knockoutStarted, participant, playoffs, playoffWinner, roundMatches, teamName } from "../domain/tournament";
import { isIndividual, isLeague, isTeamFormat, type Tournament } from "../domain/types";
import { RoundClock } from "../ui/clock";
import { CourtCard } from "../ui/court";
import { formats } from "../ui/formats";
import { playoffTiming } from "../domain/plan";
import { matchCaption, roundTitle } from "../ui/rounds";
import { Icon } from "../ui/kit";
import { Bracket, IndividualTable, TeamTable } from "../ui/tables";

/** Scales the whole UI with the window, so it reads from across the room. */
function useTvScale() {
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.fontSize;
    html.style.fontSize = "max(16px, 1.25vw)";
    return () => {
      html.style.fontSize = before;
    };
  }, []);
}


function winnerName(t: Tournament) {
  if (t.format === "groups") {
    const c = champion(t);
    return c && teamName(t, c);
  }
  if (t.status !== "finished") return undefined;
  if (isLeague(t.format)) {
    const top = teamStandings(t)[0];
    return top?.played ? teamName(t, top.id) : undefined;
  }
  const top = individualStandings(t)[0];
  return top?.played ? participant(t, top.id)?.name : undefined;
}

function TimeOfDay() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="font-display text-4xl leading-none font-extrabold tabular">
      {now.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" })}
    </div>
  );
}

/** Big-screen view for a TV: open it in its own window, drag it to the TV and go fullscreen. */
export function TvView() {
  const { id } = useParams();
  const t = useTournament(id);
  const players = usePlayers() ?? [];
  const [full, setFull] = useState(false);
  useTvScale();
  // Two playoff brackets don't fit side by side; alternate between them.
  const [shownPlayoff, setShownPlayoff] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setShownPlayoff((i) => i + 1), 12_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  if (!t) return null;
  const cur = currentRound(t);
  const matches = cur ? roundMatches(t, cur.index).sort((a, b) => (a.court < 0 ? 99 : a.court) - (b.court < 0 ? 99 : b.court)) : [];
  const winner = winnerName(t);
  const playoffsBy = !knockoutStarted(t) ? playoffTiming(t)?.playoffsBy : undefined;
  const byes = cur?.byes.map((bid) => (isTeamFormat(t.format) ? teamName(t, bid) : participant(t, bid)?.name)).join(", ");
  const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden p-6" onDoubleClick={toggleFull}>
      <header className="mb-5 flex items-end gap-6">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold tracking-[0.2em] text-accent uppercase">
            {formats[t.format].label} · {describeScoring(t.scoring)}
          </div>
          <h1 className="truncate font-display text-6xl leading-none font-extrabold uppercase">{t.name}</h1>
        </div>
        {cur && !winner && (
          <div className="text-right">
            <div className="font-display text-4xl leading-none font-extrabold text-mute uppercase">{roundTitle(t, cur)}</div>
            {playoffsBy && <div className="mt-1 text-lg font-semibold text-accent">Playoffs from {playoffsBy}</div>}
          </div>
        )}
        <TimeOfDay />
        {!full && (
          <button
            type="button"
            onClick={toggleFull}
            className="flex items-center gap-2 rounded-xl bg-glass px-3 py-2 text-sm font-semibold text-mute ring-1 ring-line hover:text-ink"
          >
            <Icon name="expand" className="size-4" /> Fullscreen
          </button>
        )}
      </header>

      {winner && (
        <div className="mb-4 flex items-center gap-5 rounded-3xl bg-ball px-6 py-3 text-ball-ink">
          <Icon name="trophy" className="size-10" />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-[0.2em] uppercase opacity-70">{t.format === "groups" ? "Champions" : "Winner"}</div>
            <div className="truncate font-display text-5xl leading-none font-extrabold uppercase">{winner}</div>
            {t.format === "groups" && playoffWinner(t, "B") && (
              <div className="mt-1 truncate text-xl font-semibold opacity-80">B playoff: {teamName(t, playoffWinner(t, "B"))}</div>
            )}
          </div>
        </div>
      )}

      <div className={`grid min-h-0 flex-1 gap-6 ${knockoutStarted(t) ? "grid-cols-[2fr_3fr]" : "grid-cols-[3fr_2fr]"}`}>
        <section className="flex min-h-0 flex-col">
          {cur && t.scoring.kind === "time" && t.status === "active" && !winner && <RoundClock round={cur} minutes={t.scoring.minutes} />}
          <div className={`grid content-start gap-4 ${matches.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
            {matches.map((m) => (
              <div key={m.id}>
                {matchCaption(t, m) && (
                  <div className="mb-1.5 text-sm font-bold tracking-widest text-accent uppercase">{matchCaption(t, m)}</div>
                )}
                <CourtCard t={t} m={m} players={players} big={matches.length <= 2} />
              </div>
            ))}
          </div>
          {byes && (
            <p className="mt-4 text-lg text-mute">
              <span className="font-semibold text-ink">{cur?.stage === "knockout" ? "Bye to next round" : "Sitting out"}:</span> {byes}
            </p>
          )}
        </section>

        <section className="min-h-0 overflow-hidden">
          <h2 className="mb-2 text-sm font-bold tracking-[0.18em] text-mute uppercase">
            {knockoutStarted(t) ? "Knockout" : "Standings"}
          </h2>
          {isIndividual(t.format) ? (
            <IndividualTable t={t} players={players} />
          ) : isLeague(t.format) ? (
            <TeamTable t={t} />
          ) : knockoutStarted(t) ? (
            (() => {
              const list = playoffs(t);
              const p = list[shownPlayoff % list.length] ?? "A";
              return (
                <div key={p} className="animate-rise">
                  {t.bracketB && (
                    <div className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                      {p} playoff
                      {list.map((x) => (
                        <span key={x} className={`size-2 rounded-full ${x === p ? "bg-accent" : "bg-line"}`} />
                      ))}
                    </div>
                  )}
                  <Bracket t={t} playoff={p} hideWinner />
                </div>
              );
            })()
          ) : (
            <div className="space-y-3">
              {Array.from({ length: t.groupCount ?? 1 }, (_, g) => (
                <TeamTable key={g} t={t} group={g} cutoff={t.advancePerGroup} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
