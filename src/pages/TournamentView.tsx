import { type ReactNode, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { backupTournament } from "../data/backup";
import { deleteTournament, mutateTournament, savePlayer, undo, usePlayers, useTournament, useUndoCount } from "../data/store";
import { useIsAdmin } from "../data/sync";
import { ResultsEmail } from "../ui/results-email";
import { useConfirmDelete } from "../ui/sync";
import { describeScoring } from "../domain/scoring";
import { individualStandings, teamStandings } from "../domain/standings";
import {
  addParticipant,
  addTeam,
  champion,
  currentRound,
  finish,
  isRoundComplete,
  knockoutStarted,
  nextRound,
  nextStep,
  participant,
  pauseClock,
  pendingPairs,
  playoffs,
  playoffWinner,
  redrawRound,
  renameParticipant,
  renameTeam,
  reopen,
  resetClock,
  roundMatches,
  setActive,
  setCourts,
  setLive,
  setResult,
  startClock,
  startKnockout,
  substitute,
  swapPlayers,
  swapTeams,
  teamName,
  withdrawTeam,
} from "../domain/tournament";
import { type Id, isIndividual, isLeague, isTeamFormat, type Match, type Result, type Round, type Tournament } from "../domain/types";
import { RoundClock } from "../ui/clock";
import { matchCaption, roundTitle } from "../ui/rounds";
import { CourtCard, ScoreSheet } from "../ui/court";
import { SwapBoard } from "../ui/swap-board";
import { formatDate, formats, today } from "../ui/formats";
import { playoffTiming, toMinutes } from "../domain/plan";
import { Button, Icon, IconButton, PageHeader, plural, Section, Segmented, Sheet, Stepper, TextInput } from "../ui/kit";
import { Avatar, type Pick, PersonPicker } from "../ui/people";
import { Bracket, IndividualTable, TeamTable } from "../ui/tables";

type Tab = "matches" | "table" | "people";
type Update = (fn: (t: Tournament) => Tournament, undoable?: boolean) => void;

export function TournamentView() {
  const { id } = useParams();
  const t = useTournament(id);
  const players = usePlayers() ?? [];
  const [tab, setTab] = useState<Tab>("matches");
  const [menu, setMenu] = useState(false);
  const undoCount = useUndoCount(id);
  const admin = useIsAdmin();

  if (t === undefined) return null;
  if (!t) return <PageHeader back title="Not found" />;
  // Finished results feed Elo, so only an admin may change them (the Worker enforces it too).
  const locked = t.status === "finished" && !admin;

  // Every change can be undone, except the round clock and live score taps.
  const update: Update = (fn, undoable = true) => void mutateTournament(t.id, fn, undoable);

  return (
    <>
      <PageHeader
        back
        kicker={`${formats[t.format].label} · ${describeScoring(t.scoring)}`}
        title={t.name}
        actions={
          <>
            <IconButton
              icon="tv"
              label="Open TV view"
              onClick={() => window.open(`/t/${t.id}/tv`, `tv-${t.id}`, "popup,width=1280,height=720")}
            />
            {!!undoCount && !locked && <IconButton icon="undo" label="Undo last change" onClick={() => void undo(t.id)} />}
            <IconButton icon="more" label="Menu" onClick={() => setMenu(true)} />
          </>
        }
      />

      <div className="mb-5">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "matches", label: "Matches" },
            { value: "table", label: "Standings" },
            { value: "people", label: isTeamFormat(t.format) ? "Teams" : "Players" },
          ]}
        />
      </div>

      <Winner t={t} players={players} />
      {tab === "matches" && <Matches t={t} players={players} update={update} />}
      {tab === "table" && <Table t={t} players={players} />}
      {tab === "people" && <People t={t} update={update} />}

      <Menu t={t} open={menu} onClose={() => setMenu(false)} update={update} />
    </>
  );
}

function Winner({ t, players }: { t: Tournament; players: { id: Id; photo?: string }[] }) {
  if (t.status !== "finished" && !champion(t)) return null;
  let name: string | undefined;
  let photo: string | undefined;
  let runnerUp: string | undefined;
  if (t.format === "groups") {
    const c = champion(t);
    name = c && teamName(t, c);
    const b = playoffWinner(t, "B");
    runnerUp = b && `B playoff: ${teamName(t, b)}`;
  } else if (isLeague(t.format)) {
    const top = teamStandings(t)[0];
    name = top?.played ? teamName(t, top.id) : undefined;
  } else {
    const top = individualStandings(t)[0];
    const p = top?.played ? participant(t, top.id) : undefined;
    name = p?.name;
    photo = players.find((pl) => pl.id === p?.playerId)?.photo;
  }
  if (!name) return null;
  return (
    <div className="mb-5 flex items-center gap-4 rounded-3xl bg-ball p-4 text-ball-ink animate-rise">
      {photo ? <Avatar name={name} photo={photo} size={56} /> : <Icon name="trophy" className="size-10" />}
      <div className="min-w-0">
        <div className="text-xs font-bold tracking-[0.2em] uppercase opacity-70">{t.format === "groups" ? "Champions" : "Winner"}</div>
        <div className="line-clamp-2 font-display text-3xl leading-[0.95] font-extrabold uppercase">{name}</div>
        {runnerUp && <div className="mt-1 truncate text-sm font-semibold opacity-80">{runnerUp}</div>}
      </div>
    </div>
  );
}


function Matches({
  t,
  players,
  update,
}: {
  t: Tournament;
  players: { id: Id; name: string; photo?: string; createdAt: number }[];
  update: Update;
}) {
  const [scoring, setScoring] = useState<Match>();
  const cur = currentRound(t);
  const step = nextStep(t);
  const open = cur ? roundMatches(t, cur.index).filter((m) => !m.result).length : 0;
  const curHasScores = cur ? roundMatches(t, cur.index).some((m) => m.result) : true;
  const finished = t.status === "finished";
  const canSwap = !!cur && !finished && cur.stage !== "knockout" && open > 0;
  const [swapping, setSwapping] = useState(false);
  const showSwap = swapping && canSwap;
  const walkovers = t.matches.filter((m) => m.round === -1);
  const byeNames = (r: Round) =>
    r.byes.map((id) => (isTeamFormat(t.format) ? teamName(t, id) : (participant(t, id)?.name ?? "?"))).join(", ");
  const earlier = t.rounds.slice(0, -1).reverse();
  const canScore = !finished;
  const playoffClock = usePlayoffClock(t);
  // Counting taps aren't undo steps; saving the score is.
  /** Saves a score, checking first for the two easy mistakes. Returns false when cancelled. */
  const saveScore = (m: Match, result: Result | undefined) => {
    if (result && !result.walkover && result.a === 0 && result.b === 0 && !confirm("Save 0–0? It counts as a played match."))
      return false;
    if (
      m.stage !== "knockout" &&
      knockoutStarted(t) &&
      !confirm(
        "The playoffs have started. Changing a group result updates the table but not who is in which playoff or the draw. To redo the draw, use Undo back to before the playoffs started. Save anyway?",
      )
    )
      return false;
    update((x) => setResult(x, m.id, result));
    return true;
  };
  const scoreProps = (m: Match) =>
    canScore
      ? {
          onOpen: () => setScoring(m),
          onLive: (live: { a: number; b: number } | undefined) => update((x) => setLive(x, m.id, live), false),
          onSave: (result: Result) => saveScore(m, result),
        }
      : {};

  return (
    <>
      {cur && (
        <Section
          title={roundTitle(t, cur)}
          aside={
            showSwap ? (
              <Button variant="quiet" icon="check" className="px-0 py-0" onClick={() => setSwapping(false)}>
                Done
              </Button>
            ) : (
              <div className="flex gap-4">
                {canSwap && (
                  <Button variant="quiet" icon="swap" className="px-0 py-0" onClick={() => setSwapping(true)}>
                    Swap
                  </Button>
                )}
                {!curHasScores && !finished && cur.stage !== "knockout" && (
                  <Button variant="quiet" icon="shuffle" className="px-0 py-0" onClick={() => update((x) => redrawRound(x))}>
                    Redraw
                  </Button>
                )}
              </div>
            )
          }
        >
          {t.scoring.kind === "time" && !finished && (
            <RoundClock
              round={cur}
              minutes={t.scoring.minutes}
              onStart={() => update((x) => startClock(x, cur.index), false)}
              onPause={() => update((x) => pauseClock(x, cur.index), false)}
              onReset={() => update((x) => resetClock(x, cur.index), false)}
            />
          )}
          {showSwap ? (
            <SwapBoard t={t} round={cur} players={players} onSwap={(x, y) => update((tt) => (isTeamFormat(tt.format) ? swapTeams : swapPlayers)(tt, x, y))} />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {roundMatches(t, cur.index)
                  .sort((a, b) => (a.court < 0 ? 99 : a.court) - (b.court < 0 ? 99 : b.court))
                  .map((m, i) => (
                    <div key={m.id} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
                      {matchCaption(t, m) && (
                        <div className="mb-1.5 text-xs font-bold tracking-widest text-accent uppercase">{matchCaption(t, m)}</div>
                      )}
                      <CourtCard t={t} m={m} players={players} {...scoreProps(m)} />
                    </div>
                  ))}
              </div>
              {cur.byes.length > 0 && (
                <p className="mt-3 text-sm text-mute">
                  <span className="font-semibold text-ink">{cur.stage === "knockout" ? "Bye to next round" : "Sitting out"}:</span>{" "}
                  {byeNames(cur)}
                </p>
              )}
            </>
          )}
        </Section>
      )}

      {!finished && (
        <div className="mb-8">
          {playoffClock && (
            <div
              className={`mb-3 rounded-2xl px-4 py-3 text-sm ring-1 ${
                playoffClock.due ? "bg-ball text-ball-ink ring-ball" : "bg-accent/10 ring-accent/30"
              }`}
            >
              {playoffClock.due ? (
                <span className="font-bold">Time to start the playoffs (by {playoffClock.by})</span>
              ) : (
                <>
                  Start the playoffs by <span className="font-bold">{playoffClock.by}</span>, after group round{" "}
                  {playoffClock.after} · {plural(playoffClock.left, "group round")} left
                </>
              )}
            </div>
          )}
          {step === "wait" && (
            <p className="rounded-2xl bg-glass px-4 py-3 text-center text-sm text-mute ring-1 ring-line">
              {open} score{open === 1 ? "" : "s"} left in this round
            </p>
          )}
          {step === "round" && (
            <Button
              variant={playoffClock?.due ? "ghost" : "primary"}
              className="w-full py-4 text-base"
              onClick={() => update((x) => nextRound(x))}
            >
              Next round <Icon name="chevron" />
            </Button>
          )}
          {step === "round" && t.format === "groups" && !t.noPlayoffs && !knockoutStarted(t) && (
            <Button
              variant={playoffClock?.due ? "primary" : "ghost"}
              className={`mt-2 w-full ${playoffClock?.due ? "py-4 text-base" : ""}`}
              icon="trophy"
              onClick={() => {
                const left = pendingPairs(t).length;
                if (confirm(`${left} group match${left === 1 ? " hasn't" : "es haven't"} been played. Start the playoffs now? You can undo this.`))
                  update((x) => startKnockout(x));
              }}
            >
              Start playoffs now
            </Button>
          )}
          {step === "knockout" && (
            <Button variant="primary" className="w-full py-4 text-base" icon="trophy" onClick={() => update((x) => startKnockout(x))}>
              Start playoffs
            </Button>
          )}
          {step === "done" && (
            <Button variant="primary" className="w-full py-4 text-base" icon="flag" onClick={() => update(finish)}>
              Finish tournament
            </Button>
          )}
          {step === "round" && (isIndividual(t.format) || t.format === "teamMexicano") && (
            <Button variant="quiet" className="mt-2 w-full" icon="flag" onClick={() => update(finish)}>
              Finish here
            </Button>
          )}
        </div>
      )}

      {walkovers.length > 0 && (
        <Section title="Walkovers">
          <div className="space-y-1 text-sm">
            {walkovers.map((m) => (
              <div key={m.id} className="rounded-xl bg-surface/50 px-3 py-2 ring-1 ring-line">
                <span className="font-semibold">{teamName(t, m.result?.walkover === "a" ? m.teamA : m.teamB)}</span>
                <span className="text-mute"> over {teamName(t, m.result?.walkover === "a" ? m.teamB : m.teamA)}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {earlier.length > 0 && (
        <Section title="Earlier rounds">
          <div className="space-y-2">
            {earlier.map((r) => (
              <details key={r.index} className="group rounded-2xl bg-surface/40 ring-1 ring-line">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 font-semibold">
                  {roundTitle(t, r)}
                  <Icon name="chevron" className="size-4 text-mute transition group-open:rotate-90" />
                </summary>
                <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2">
                  {roundMatches(t, r.index).map((m) => (
                    <CourtCard key={m.id} t={t} m={m} players={players} {...scoreProps(m)} />
                  ))}
                </div>
              </details>
            ))}
          </div>
        </Section>
      )}

      <ScoreSheet
        t={t}
        m={scoring}
        onClose={() => setScoring(undefined)}
        onSave={(result) => {
          if (scoring && !saveScore(scoring, result)) return;
          setScoring(undefined);
        }}
      />
    </>
  );
}

function Table({ t, players }: { t: Tournament; players: { id: Id; name: string; photo?: string; createdAt: number }[] }) {
  if (isIndividual(t.format)) return <IndividualTable t={t} players={players} />;
  if (isLeague(t.format)) return <TeamTable t={t} />;
  return (
    <>
      {knockoutStarted(t) &&
        playoffs(t).map((p) => (
          <Section key={p} title={t.bracketB ? `${p} playoff` : "Knockout"}>
            <Bracket t={t} playoff={p} />
          </Section>
        ))}
      <Section title="Groups">
        <div className="space-y-3">
          {Array.from({ length: t.groupCount ?? 1 }, (_, g) => (
            <TeamTable key={g} t={t} group={g} cutoff={t.advancePerGroup} />
          ))}
        </div>
      </Section>
    </>
  );
}

/**
 * With a court booking: when the playoffs have to start, how many group rounds are left,
 * and whether it's time (the planned rounds are played, or the clock says so on the day).
 */
function usePlayoffClock(t: Tournament) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const tm = playoffTiming(t);
  if (!tm || knockoutStarted(t) || t.status === "finished") return undefined;
  const played = t.rounds.filter((r) => r.stage === "group" && isRoundComplete(t, r.index)).length;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const late = t.date === today() && nowMinutes >= toMinutes(tm.playoffsBy) && nowMinutes - toMinutes(tm.playoffsBy) < 12 * 60;
  return { by: tm.playoffsBy, after: tm.groupRounds, left: Math.max(0, tm.groupRounds - played), due: played >= tm.groupRounds || late };
}

type PeopleSheet =
  | { kind: "add" }
  | { kind: "rename"; id: Id }
  | { kind: "renameTeam"; id: Id }
  | { kind: "sub"; teamId: Id; outId?: Id };

function People({ t, update }: { t: Tournament; update: (fn: (t: Tournament) => Tournament) => void }) {
  const players = usePlayers() ?? [];
  const [sheet, setSheet] = useState<PeopleSheet>();
  const [draft, setDraft] = useState<Pick[]>([]);
  const [text, setText] = useState("");
  const [alsoProfile, setAlsoProfile] = useState(true);
  const teamMode = isTeamFormat(t.format);
  const finished = t.status === "finished";
  const inTournament = new Set(t.participants.filter((p) => p.active && p.playerId).map((p) => p.playerId as Id));
  const photo = (pid: Id) => players.find((pl) => pl.id === participant(t, pid)?.playerId)?.photo;
  const close = () => {
    setSheet(undefined);
    setDraft([]);
  };

  const row = (pid: Id, actions: ReactNode, dim?: boolean) => {
    const p = participant(t, pid);
    return (
      <div key={pid} className="flex items-center gap-3 py-2">
        <Avatar name={p?.name ?? "?"} photo={photo(pid)} size={36} dim={dim} />
        <div className={`min-w-0 flex-1 ${dim ? "opacity-50" : ""}`}>
          <div className="truncate font-semibold">{p?.name}</div>
          <div className="text-xs text-mute">{p?.playerId ? "Saved player" : "Guest"}</div>
        </div>
        {actions}
      </div>
    );
  };

  const renameTarget = sheet?.kind === "rename" ? participant(t, sheet.id) : undefined;

  return (
    <>
      {!teamMode && (
        <Section title={`${t.participants.filter((p) => p.active).length} playing`}>
          <div className="divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
            {t.participants.map((p) =>
              row(
                p.id,
                !finished && (
                  <div className="flex gap-1">
                    <IconButton
                      icon="edit"
                      label={`Rename ${p.name}`}
                      onClick={() => {
                        setText(p.name);
                        setSheet({ kind: "rename", id: p.id });
                      }}
                    />
                    <Button variant={p.active ? "ghost" : "primary"} className="px-3 py-2" onClick={() => update((x) => setActive(x, p.id, !p.active))}>
                      {p.active ? "Remove" : "Bring back"}
                    </Button>
                  </div>
                ),
                !p.active,
              ),
            )}
          </div>
          <p className="mt-2 text-xs text-mute">
            Removed players keep their results and aren't drawn again. Changes apply from the next round; use Redraw on the
            Matches tab to apply them now if no scores are in yet.
          </p>
        </Section>
      )}

      {teamMode && (
        <Section title={`${t.teams.filter((tm) => !tm.withdrawn).length} teams`}>
          <div className="space-y-3">
            {t.teams.map((tm, ti) => (
              <div key={tm.id} className={`rounded-2xl bg-surface/60 px-4 pt-3 pb-1 ring-1 ring-line ${tm.withdrawn ? "opacity-50" : ""}`}>
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1 font-display text-xl font-extrabold uppercase">
                    {tm.name || `Team ${ti + 1}`}
                    {tm.group !== undefined && <span className="ml-2 text-sm text-mute">Group {String.fromCharCode(65 + tm.group)}</span>}
                  </div>
                  {!finished && !tm.withdrawn && (
                    <>
                      <IconButton
                        icon="edit"
                        label="Rename team"
                        onClick={() => {
                          setText(tm.name ?? "");
                          setSheet({ kind: "renameTeam", id: tm.id });
                        }}
                      />
                      <Button
                        variant="danger"
                        className="px-3 py-2"
                        onClick={() => {
                          if (
                            confirm(
                              knockoutStarted(t)
                                ? `Withdraw ${teamName(t, tm.id)}? Their playoff opponent goes through on a walkover. You can undo this.`
                                : `Withdraw ${teamName(t, tm.id)}? They won't be drawn again and the group carries on without them. Matches they already played still count. You can undo this.`,
                            )
                          )
                            update((x) => withdrawTeam(x, tm.id));
                        }}
                      >
                        Withdraw
                      </Button>
                    </>
                  )}
                </div>
                <div className="divide-y divide-line">
                  {tm.memberIds.map((pid) =>
                    row(
                      pid,
                      !finished && !tm.withdrawn && (
                        <div className="flex gap-1">
                          <IconButton
                            icon="edit"
                            label="Rename"
                            onClick={() => {
                              setText(participant(t, pid)?.name ?? "");
                              setSheet({ kind: "rename", id: pid });
                            }}
                          />
                          <IconButton icon="swap" label="Substitute" onClick={() => setSheet({ kind: "sub", teamId: tm.id, outId: pid })} />
                        </div>
                      ),
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {!finished && (!teamMode || !knockoutStarted(t)) && (
        <Button className="w-full py-3.5" icon="plus" onClick={() => setSheet({ kind: "add" })}>
          {teamMode ? "Add team" : "Add player"}
        </Button>
      )}

      <Sheet open={sheet?.kind === "add"} onClose={close} title={teamMode ? "Add team" : "Add player"}>
        {teamMode && draft.length > 0 && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-glass p-2 ring-1 ring-line">
            <Avatar name={draft[0]!.name} size={28} />
            <span className="font-semibold">{draft[0]!.name}</span>
            <span className="text-mute">& …</span>
          </div>
        )}
        <PersonPicker
          autoFocus
          players={players}
          exclude={new Set([...inTournament, ...draft.flatMap((d) => (d.playerId ? [d.playerId] : []))])}
          onPick={(p) => {
            if (!teamMode) {
              update((x) => addParticipant(x, p));
              close();
            } else if (draft.length === 0) setDraft([p]);
            else {
              update((x) => addTeam(x, [draft[0]!, p]));
              close();
            }
          }}
        />
      </Sheet>

      <Sheet open={sheet?.kind === "sub"} onClose={close} title="Substitute">
        {sheet?.kind === "sub" && sheet.outId && (
          <p className="mb-3 text-sm text-mute">
            Who comes in for <span className="font-semibold text-ink">{participant(t, sheet.outId)?.name}</span>? Played matches
            stay with the original player.
          </p>
        )}
        <PersonPicker
          autoFocus
          players={players}
          exclude={inTournament}
          onPick={(p) => {
            if (sheet?.kind === "sub" && sheet.outId) update((x) => substitute(x, sheet.teamId, sheet.outId!, p));
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet?.kind === "rename" || sheet?.kind === "renameTeam"} onClose={close} title="Rename">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = text.trim();
            if (sheet?.kind === "renameTeam") update((x) => renameTeam(x, sheet.id, name));
            if (sheet?.kind === "rename" && name) {
              update((x) => renameParticipant(x, sheet.id, name));
              const saved = players.find((pl) => pl.id === renameTarget?.playerId);
              if (saved && alsoProfile) void savePlayer({ ...saved, name });
            }
            close();
          }}
        >
          <TextInput
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={sheet?.kind === "renameTeam" ? "Team name (empty = player names)" : "Name"}
          />
          {renameTarget?.playerId && (
            <label className="mt-3 flex items-center gap-2 text-sm text-mute">
              <input type="checkbox" checked={alsoProfile} onChange={(e) => setAlsoProfile(e.target.checked)} className="size-4 accent-accent" />
              Also rename the saved profile
            </label>
          )}
          <Button type="submit" variant="primary" className="mt-4 w-full py-3.5">
            Save
          </Button>
        </form>
      </Sheet>
    </>
  );
}

function Menu({
  t,
  open,
  onClose,
  update,
}: {
  t: Tournament;
  open: boolean;
  onClose: () => void;
  update: Update;
}) {
  const navigate = useNavigate();
  const admin = useIsAdmin();
  const locked = t.status === "finished" && !admin;
  const confirmDelete = useConfirmDelete();
  const [editingCourts, setEditingCourts] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [courts, setCourtNames] = useState(t.courts);
  if (emailing) {
    return (
      <ResultsEmail
        t={t}
        open={open}
        onClose={() => {
          setEmailing(false);
          onClose();
        }}
      />
    );
  }
  if (editingCourts) {
    return (
      <Sheet open={open} onClose={() => { setEditingCourts(false); onClose(); }} title="Courts">
        <p className="mb-3 text-sm text-mute">Changes apply from the next round. Matches already drawn stay where they are.</p>
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-semibold">Number of courts</span>
          <Stepper
            value={courts.length}
            min={1}
            max={16}
            onChange={(n) => setCourtNames((cs) => Array.from({ length: n }, (_, i) => cs[i] ?? `Court ${i + 1}`))}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {courts.map((c, i) => (
            <TextInput key={i} value={c} aria-label={`Court ${i + 1} name`} onChange={(e) => setCourtNames((cs) => cs.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
        </div>
        <Button
          variant="primary"
          className="mt-4 w-full py-3.5"
          disabled={courts.some((c) => !c.trim())}
          onClick={() => {
            update((x) => setCourts(x, courts.map((c) => c.trim())));
            setEditingCourts(false);
            onClose();
          }}
        >
          Save courts
        </Button>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title={t.name}>
      <p className="mb-4 text-sm text-mute">
        {formatDate(t.date)} · {t.courts.join(", ")}
      </p>
      <div className="grid gap-2">
        {t.status === "active" && (
          <Button
            icon="edit"
            onClick={() => {
              setCourtNames(t.courts);
              setEditingCourts(true);
            }}
          >
            Courts
          </Button>
        )}
        {t.status === "finished" && (
          <Button icon="mail" onClick={() => setEmailing(true)}>
            Email results
          </Button>
        )}
        {locked ? (
          <p className="text-sm text-mute">
            Finished tournaments are locked, since their results count for Elo. Only an admin can reopen or delete it.
          </p>
        ) : t.status === "active" ? (
          <Button
            icon="flag"
            onClick={() => {
              if (!admin && !confirm("Finish the tournament? After that it is locked, and only an admin can reopen it.")) return;
              update(finish);
              onClose();
            }}
          >
            Finish tournament
          </Button>
        ) : (
          <Button
            icon="play"
            onClick={() => {
              update(reopen);
              onClose();
            }}
          >
            Reopen to keep playing
          </Button>
        )}
        {!locked && (
          <Button
            variant="danger"
            icon="trash"
            onClick={() => {
              if (!confirmDelete(`"${t.name}"`, "Its results leave everyone's Elo and stats.")) return;
              void backupTournament(t, "before delete")
                .then(() => deleteTournament(t.id))
                .then(() => navigate("/", { replace: true }));
            }}
          >
            Delete tournament
          </Button>
        )}
      </div>
    </Sheet>
  );
}
