import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { usePlayers, useTournament } from "../data/store";
import { describeScoring } from "../domain/scoring";
import { individualStandings, teamStandings } from "../domain/standings";
import { champion, currentRound, knockoutStarted, participant, playoffs, playoffWinner, roundMatches, teamName } from "../domain/tournament";
import { isIndividual, isLeague, type Tournament } from "../domain/types";
import { RoundClock } from "../ui/clock";
import { CourtCard } from "../ui/court";
import { formats } from "../ui/formats";
import { playoffTiming } from "../domain/plan";
import { matchCaption, roundTitle } from "../ui/rounds";
import { Icon } from "../ui/kit";
import { Bracket, IndividualTable, TeamTable } from "../ui/tables";

/** Scales the whole UI with the window (width and height), so it reads from across the room. */
function useTvScale() {
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.fontSize;
    html.style.fontSize = "max(12px, min(1.25vw, 2.2vh))";
    return () => {
      html.style.fontSize = before;
    };
  }, []);
}

function useWide() {
  const query = "(min-width: 1024px) and (min-height: 560px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setWide(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return wide;
}

/**
 * Shrinks its content to fit the box's height, so nothing is cut off at the bottom: on a TV it
 * stays full size, on a laptop the tables get smaller instead of losing group B.
 */
function Fit({ on, className = "", children }: { on: boolean; className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const apply = (s: number) => {
      i.style.width = s < 1 ? `${100 / s}%` : "";
      i.style.transform = s < 1 ? `scale(${s})` : "";
    };
    // Start at full size and shrink until it fits. Shrinking widens the content, which only makes
    // it shorter, so one or two steps settle it and it never swings back.
    const measure = () => {
      let s = 1;
      apply(s);
      if (!on) return;
      for (let k = 0; k < 4; k++) {
        const fit = o.clientHeight / Math.max(1, i.offsetHeight);
        if (fit >= s) break;
        s = Math.max(0.4, fit);
        apply(s);
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    measure();
    return () => ro.disconnect();
  }, [on]);
  return (
    <div ref={outer} className={`min-h-0 ${on ? "overflow-hidden" : ""} ${className}`}>
      <div ref={inner} style={{ transformOrigin: "top left" }}>
        {children}
      </div>
    </div>
  );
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
  const wide = useWide();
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
  const groupCount = t.groupCount ?? 1;
  // Several groups' tables don't fit in a side column: courts go on top, the groups side by side below.
  const rows = wide && t.format === "groups" && !knockoutStarted(t) && groupCount >= 2;
  const tableColumns = groupCount <= 4 ? groupCount : Math.ceil(groupCount / 2);

  const courts = (
    <>
      {cur && t.scoring.kind === "time" && t.status === "active" && !winner && <RoundClock round={cur} minutes={t.scoring.minutes} />}
      <div className={`grid content-start gap-4 ${matches.length > 1 ? "grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))]" : "grid-cols-1"}`}>
        {matches.map((m) => (
          <div key={m.id}>
            {matchCaption(t, m) && <div className="mb-1.5 text-sm font-bold tracking-widest text-accent uppercase">{matchCaption(t, m)}</div>}
            <CourtCard t={t} m={m} players={players} big={matches.length <= 2} />
          </div>
        ))}
      </div>
    </>
  );

  const standings = (
    <>
      <h2 className="mb-2 text-sm font-bold tracking-[0.18em] text-mute uppercase">{knockoutStarted(t) ? "Knockout" : "Standings"}</h2>
      {isIndividual(t.format) ? (
        <IndividualTable t={t} players={players} hideNote />
      ) : isLeague(t.format) ? (
        <TeamTable t={t} hideNote />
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
        <div className="grid items-start gap-3" style={rows ? { gridTemplateColumns: `repeat(${tableColumns}, minmax(0, 1fr))` } : undefined}>
          {Array.from({ length: groupCount }, (_, g) => (
            <TeamTable key={g} t={t} group={g} cutoff={t.advancePerGroup} hideNote />
          ))}
        </div>
      )}
    </>
  );

  const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  return (
    <div className={`fixed inset-0 flex flex-col p-6 ${wide ? "overflow-hidden" : "overflow-y-auto"}`} onDoubleClick={toggleFull}>
      <header className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className={wide ? "min-w-0 flex-1" : "w-full min-w-0"}>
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

      {rows ? (
        <Fit on className="flex-1">
          <div className="space-y-6">
            {courts}
            {standings}
          </div>
        </Fit>
      ) : (
        <div className={`grid gap-6 ${wide ? `min-h-0 flex-1 ${knockoutStarted(t) ? "grid-cols-[2fr_3fr]" : "grid-cols-[3fr_2fr]"}` : "grid-cols-1"}`}>
          <Fit on={wide}>{courts}</Fit>
          <Fit on={wide}>{standings}</Fit>
        </div>
      )}
    </div>
  );
}
