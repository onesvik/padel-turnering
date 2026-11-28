import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { getSetting, saveTournament, setSetting, usePlayers } from "../data/store";
import { shuffle } from "../domain/schedule";
import { describeScoring } from "../domain/scoring";
import { createTournament } from "../domain/tournament";
import { type Format, isTeamFormat, type Scoring } from "../domain/types";
import { formats, today } from "../ui/formats";
import { Button, Icon, IconButton, PageHeader, Section, Segmented, Stepper, TextInput } from "../ui/kit";
import { Avatar, type Pick, PersonPicker } from "../ui/people";

type Kind = Scoring["kind"];

const defaults: Record<Kind, Scoring> = {
  points: { kind: "points", target: 24, mode: "total" },
  games: { kind: "games", target: 6, mode: "first-to" },
  sets: { kind: "sets", bestOf: 3, gamesPerSet: 6 },
  time: { kind: "time", minutes: 15, unit: "points" },
};

const defaultName = () => `${new Date().toLocaleDateString("en-GB", { weekday: "long" })} padel`;

export function NewTournament() {
  const navigate = useNavigate();
  const players = usePlayers() ?? [];
  const [name, setName] = useState(defaultName);
  const [date, setDate] = useState(today);
  const [format, setFormat] = useState<Format>("americano");
  const [scoring, setScoring] = useState<Scoring>(defaults.points);
  const [courts, setCourts] = useState<string[]>(["Court 1", "Court 2"]);
  const [picked, setPicked] = useState<Pick[]>([]);
  const [groupCount, setGroupCount] = useState(2);
  const [advance, setAdvance] = useState(2);
  const [swapFrom, setSwapFrom] = useState<number>();

  useEffect(() => {
    void getSetting<string[]>("courts").then((saved) => saved?.length && setCourts(saved));
  }, []);

  const teamMode = isTeamFormat(format);
  const teamCount = Math.floor(picked.length / 2);
  const photoOf = (p: Pick) => players.find((pl) => pl.id === p.playerId)?.photo;

  const setCourtCount = (n: number) =>
    setCourts((cs) => Array.from({ length: n }, (_, i) => cs[i] ?? `Court ${i + 1}`));

  const problem = useMemo(() => {
    if (!name.trim()) return "Give the tournament a name";
    if (courts.some((c) => !c.trim())) return "Every court needs a name";
    if (!teamMode) return picked.length < 4 ? `Add at least 4 players (${picked.length} so far)` : undefined;
    if (picked.length % 2) return "Team formats need an even number of players";
    if (teamCount < 2) return "Add at least 2 teams";
    if (format === "groups") {
      if (teamCount < groupCount * 2) return `${groupCount} groups need at least ${groupCount * 2} teams`;
      if (groupCount * advance < 2) return "At least 2 teams must go through to the knockout";
      if (advance > Math.floor(teamCount / groupCount)) return "More teams go through than there are in a group";
    }
    return undefined;
  }, [name, courts, teamMode, picked.length, teamCount, format, groupCount, advance]);

  const summary = useMemo(() => {
    if (teamMode) {
      const perRound = Math.min(courts.length, Math.floor(teamCount / 2));
      return teamCount >= 2 ? `${teamCount} teams · up to ${perRound} match${perRound === 1 ? "" : "es"} per round` : "";
    }
    if (picked.length < 4) return "";
    const playing = Math.min(courts.length, Math.floor(picked.length / 4)) * 4;
    const out = picked.length - playing;
    return out === 0
      ? `${picked.length} players · everyone plays every round`
      : `${picked.length} players · ${out} sit${out === 1 ? "s" : ""} out each round, taking turns`;
  }, [teamMode, courts.length, teamCount, picked.length]);

  const start = async () => {
    const t = createTournament({
      name: name.trim(),
      date,
      format,
      scoring,
      courts: courts.map((c) => c.trim()),
      players: picked,
      groupCount: format === "groups" ? groupCount : undefined,
      advancePerGroup: format === "groups" ? advance : undefined,
    });
    await saveTournament(t);
    await setSetting("courts", t.courts);
    navigate(`/t/${t.id}`, { replace: true });
  };

  const tapPlayer = (i: number) => {
    if (!teamMode) return;
    if (swapFrom === undefined) return setSwapFrom(i);
    if (swapFrom !== i) {
      setPicked((ps) => {
        const next = [...ps];
        [next[i], next[swapFrom]] = [next[swapFrom] as Pick, next[i] as Pick];
        return next;
      });
    }
    setSwapFrom(undefined);
  };

  const exclude = new Set(picked.flatMap((p) => (p.playerId ? [p.playerId] : [])));

  return (
    <>
      <PageHeader back kicker="New" title="Tournament" />

      <Section title="Name and date">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
          <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" className="w-40" />
        </div>
      </Section>

      <Section title="Format">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(formats) as Format[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={`rounded-2xl p-3.5 text-left ring-1 transition ${
                f === format ? "bg-accent/12 ring-2 ring-accent" : "bg-surface/60 ring-line hover:bg-surface"
              }`}
            >
              <div className={`font-display text-xl leading-tight font-extrabold uppercase ${f === format ? "text-accent" : ""}`}>
                {formats[f].label}
              </div>
              <div className="mt-1 text-xs leading-snug text-mute">{formats[f].blurb}</div>
            </button>
          ))}
        </div>
        {format === "groups" && (
          <div className="mt-3 grid grid-cols-2 gap-3 rounded-2xl bg-surface/60 p-3.5 ring-1 ring-line">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-mute">Groups</div>
              <Stepper value={groupCount} onChange={setGroupCount} min={1} max={8} />
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-mute">Through per group</div>
              <Stepper value={advance} onChange={setAdvance} min={1} max={8} />
            </div>
          </div>
        )}
      </Section>

      <Section title="Scoring" aside={<span className="text-xs text-accent">{describeScoring(scoring)}</span>}>
        <Segmented<Kind>
          value={scoring.kind}
          onChange={(k) => setScoring(defaults[k])}
          options={[
            { value: "points", label: "Points" },
            { value: "games", label: "Games" },
            { value: "sets", label: "Sets" },
            { value: "time", label: "Time" },
          ]}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {(scoring.kind === "points" || scoring.kind === "games") && (
            <>
              <Segmented
                value={scoring.mode}
                onChange={(mode) => setScoring({ ...scoring, mode })}
                options={[
                  { value: "total", label: "Total" },
                  { value: "first-to", label: "First to" },
                ]}
              />
              <Stepper
                value={scoring.target}
                onChange={(target) => setScoring({ ...scoring, target })}
                min={1}
                max={scoring.kind === "points" ? 64 : 20}
              />
            </>
          )}
          {scoring.kind === "sets" && (
            <>
              <Segmented
                value={scoring.bestOf}
                onChange={(bestOf) => setScoring({ ...scoring, bestOf })}
                options={[
                  { value: 1, label: "1 set" },
                  { value: 3, label: "Best of 3" },
                  { value: 5, label: "Best of 5" },
                ]}
              />
              <Stepper
                value={scoring.gamesPerSet}
                onChange={(gamesPerSet) => setScoring({ ...scoring, gamesPerSet })}
                min={1}
                max={9}
                suffix="g"
              />
            </>
          )}
          {scoring.kind === "time" && (
            <>
              <Stepper value={scoring.minutes} onChange={(minutes) => setScoring({ ...scoring, minutes })} min={1} max={90} suffix="min" />
              <Segmented
                value={scoring.unit}
                onChange={(unit) => setScoring({ ...scoring, unit })}
                options={[
                  { value: "points", label: "Count points" },
                  { value: "games", label: "Count games" },
                ]}
              />
            </>
          )}
        </div>
      </Section>

      <Section title="Courts" aside={<Stepper value={courts.length} onChange={setCourtCount} min={1} max={16} />}>
        <div className="grid grid-cols-2 gap-2">
          {courts.map((c, i) => (
            <TextInput
              key={i}
              value={c}
              aria-label={`Court ${i + 1} name`}
              onChange={(e) => setCourts((cs) => cs.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
        </div>
      </Section>

      <Section
        title={teamMode ? "Teams" : "Players"}
        aside={
          teamMode && picked.length > 3 ? (
            <Button variant="quiet" icon="shuffle" className="px-0 py-0" onClick={() => setPicked((ps) => shuffle(ps, Math.random))}>
              Shuffle teams
            </Button>
          ) : undefined
        }
      >
        <PersonPicker players={players} exclude={exclude} onPick={(p) => setPicked((ps) => [...ps, p])} />
        {teamMode && picked.length > 1 && (
          <p className="mt-3 text-xs text-mute">Players are paired in order. Tap two players to swap them.</p>
        )}
        {picked.length > 0 && (
          <div className={`mt-3 ${teamMode ? "grid gap-2" : "flex flex-wrap gap-2"}`}>
            {teamMode
              ? Array.from({ length: Math.ceil(picked.length / 2) }, (_, ti) => (
                  <div key={ti} className="flex items-center gap-2 rounded-2xl bg-surface/60 p-2 ring-1 ring-line">
                    <span className="w-14 shrink-0 text-center font-display text-lg font-extrabold text-mute uppercase">
                      T{ti + 1}
                    </span>
                    {[ti * 2, ti * 2 + 1].map((i) => {
                      const p = picked[i];
                      if (!p) return <span key={i} className="flex-1 text-sm text-mute italic">Add a partner…</span>;
                      return (
                        <PickedChip
                          key={i}
                          p={p}
                          photo={photoOf(p)}
                          selected={swapFrom === i}
                          onTap={() => tapPlayer(i)}
                          onRemove={() => setPicked((ps) => ps.filter((_, j) => j !== i))}
                        />
                      );
                    })}
                  </div>
                ))
              : picked.map((p, i) => (
                  <PickedChip
                    key={i}
                    p={p}
                    photo={photoOf(p)}
                    onRemove={() => setPicked((ps) => ps.filter((_, j) => j !== i))}
                  />
                ))}
          </div>
        )}
      </Section>

      <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-page via-page/95 to-transparent px-4 pt-6 pb-safe">
        <div className="mb-2 min-h-5 text-center text-sm">
          {problem ? <span className="text-loss">{problem}</span> : <span className="text-mute">{summary}</span>}
        </div>
        <Button variant="primary" className="w-full py-4 text-base" disabled={!!problem} onClick={() => void start()}>
          <Icon name="play" className="size-5" /> Start tournament
        </Button>
      </div>
    </>
  );
}

function PickedChip({
  p,
  photo,
  selected,
  onTap,
  onRemove,
}: {
  p: Pick;
  photo?: string;
  selected?: boolean;
  onTap?: () => void;
  onRemove: () => void;
}) {
  return (
    <span
      className={`flex min-w-0 flex-1 items-center gap-2 rounded-full py-1 pr-1 pl-1 ring-1 transition ${
        selected ? "bg-accent/20 ring-accent" : "bg-glass ring-line"
      } ${onTap ? "" : "flex-none"}`}
    >
      <button type="button" onClick={onTap} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Avatar name={p.name} photo={photo} size={28} />
        <span className="truncate text-sm font-semibold">{p.name}</span>
        {!p.playerId && <span className="text-[10px] font-bold tracking-wider text-mute uppercase">guest</span>}
      </button>
      <IconButton icon="x" label={`Remove ${p.name}`} className="size-7" onClick={onRemove} />
    </span>
  );
}
