import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { deleteTemplate, getSetting, saveTemplate, saveTournament, setSetting, useGroups, usePlayers, useTemplates } from "../data/store";
import { backupTournament } from "../data/backup";
import type { Template } from "../domain/presets";
import { shuffle } from "../domain/schedule";
import { describeScoring } from "../domain/scoring";
import { estimate, formatDuration, timing } from "../domain/plan";
import { createTournament, newId } from "../domain/tournament";
import { type Format, isTeamFormat, type Scoring } from "../domain/types";
import { formatFor, formats, type Structure, structureOf, structures, today } from "../ui/formats";
import { Button, Icon, IconButton, PageHeader, plural, Section, Segmented, Sheet, Stepper, TextInput } from "../ui/kit";
import { PasteNames } from "../ui/paste";
import { Avatar, type Pick, PersonPicker } from "../ui/people";
import { useConfirmDelete } from "../ui/sync";

type Kind = Scoring["kind"];

const defaults: Record<Kind, Scoring> = {
  points: { kind: "points", target: 24, mode: "total" },
  games: { kind: "games", target: 6, mode: "first-to" },
  sets: { kind: "sets", bestOf: 3, gamesPerSet: 6 },
  time: { kind: "time", minutes: 12, unit: "games" },
};

const groupName = (g: number) => `Group ${String.fromCharCode(65 + g)}`;

/** Group per team: the chosen one while it's still valid, otherwise whichever group is smallest. */
function fillGroups(chosen: readonly (number | undefined)[], teams: number, groups: number): number[] {
  const out: number[] = [];
  const size = Array<number>(groups).fill(0);
  for (let i = 0; i < teams; i++) {
    const c = chosen[i];
    if (c !== undefined && c < groups) size[(out[i] = c)]!++;
  }
  for (let i = 0; i < teams; i++) {
    if (out[i] !== undefined) continue;
    const g = size.indexOf(Math.min(...size));
    out[i] = g;
    size[g]!++;
  }
  return out;
}

const defaultName = () => `${new Date().toLocaleDateString("en-GB", { weekday: "long" })} padel`;

export function NewTournament() {
  const confirmDelete = useConfirmDelete();
  const navigate = useNavigate();
  const players = usePlayers() ?? [];
  const [name, setName] = useState(defaultName);
  const [date, setDate] = useState(today);
  const [structure, setStructure] = useState<Structure>("americano");
  const [fixed, setFixed] = useState(false);
  const format: Format = formatFor(structure, fixed);
  type Playoffs = "none" | "A" | "AB";
  const [playoffs, setPlayoffs] = useState<Playoffs>("AB");
  const [scoring, setScoring] = useState<Scoring>(defaults.points);
  const [courts, setCourts] = useState<string[]>(["Court 1", "Court 2"]);
  const [picked, setPicked] = useState<Pick[]>([]);
  const [groupCount, setGroupCountRaw] = useState(2);
  const [chosenGroups, setChosenGroups] = useState<(number | undefined)[]>([]);
  const setGroupCount = (n: number) => {
    setGroupCountRaw(n);
    setChosenGroups([]);
  };
  const [advance, setAdvance] = useState(2);
  const [thirdPlace, setThirdPlace] = useState(true);
  const [bookingFrom, setBookingFrom] = useState("");
  const [bookingUntil, setBookingUntil] = useState("");
  const [changeover, setChangeover] = useState(3);
  const [roundMin, setRoundMin] = useState(15);
  const roundMinutes = scoring.kind === "time" ? scoring.minutes + changeover : roundMin;
  const booking = bookingFrom && bookingUntil ? { from: bookingFrom, until: bookingUntil, roundMinutes } : undefined;
  const playoffB = playoffs === "AB";
  const [swapFrom, setSwapFrom] = useState<number>();
  const [pasting, setPasting] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateWithPlayers, setTemplateWithPlayers] = useState(true);
  const [appliedTemplate, setAppliedTemplate] = useState<string>();
  const groups = useGroups() ?? [];
  const templates = useTemplates() ?? [];

  useEffect(() => {
    void getSetting<string[]>("courts").then((saved) => saved?.length && setCourts(saved));
  }, []);

  const teamMode = isTeamFormat(format);
  const teamCount = Math.floor(picked.length / 2);
  const teamGroups = useMemo(() => fillGroups(chosenGroups, teamCount, groupCount), [chosenGroups, teamCount, groupCount]);
  const sizes = useMemo(() => Array.from({ length: groupCount }, (_, g) => teamGroups.filter((x) => x === g).length), [teamGroups, groupCount]);
  const shuffleGroups = () => {
    const next: number[] = [];
    shuffle(Array.from({ length: teamCount }, (_, i) => i), Math.random).forEach((ti, k) => (next[ti] = k % groupCount));
    setChosenGroups(next);
  };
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
      if (playoffs !== "none" && groupCount * advance < 2) return "At least 2 teams must go through to the A playoff";
      const small = sizes.findIndex((n) => n < 2);
      if (small >= 0) return `${groupName(small)} needs at least 2 teams`;
      if (playoffs !== "none" && advance > Math.min(...sizes)) return "More teams go through than there are in a group";
    }
    return undefined;
  }, [name, courts, teamMode, picked.length, teamCount, format, groupCount, advance, playoffs, sizes]);

  const summary = useMemo(() => {
    const minutes = scoring.kind === "time" ? scoring.minutes : undefined;
    const time = (rounds: number) => (minutes ? ` ≈ ${formatDuration(rounds * minutes)} of play` : "");
    if (teamMode) {
      if (teamCount < 2) return "";
      const perRound = Math.min(courts.length, Math.floor(teamCount / 2));
      const plan = estimate({ format, entrants: teamCount, courts: courts.length, groupCount, groupSizes: sizes, advancePerGroup: advance, playoffs, thirdPlace });
      if (format === "teams") return `${teamCount} teams · ${plan.groupRounds} rounds for everyone to meet${time(plan.groupRounds ?? 0)}`;
      if (format === "groups") {
        const groupPart = `groups of ${plan.groupSizes?.join("/")} · full round robin ${plan.groupRounds} rounds`;
        const total = (plan.groupRounds ?? 0) + (plan.playoffRounds ?? 0);
        return playoffs === "none"
          ? `${teamCount} teams · ${groupPart}${time(total)}`
          : `${teamCount} teams · ${groupPart} + playoffs ${plan.playoffRounds} rounds${time(total)}. Start the playoffs earlier to finish sooner.`;
      }
      return `${teamCount} teams · ${perRound} match${perRound === 1 ? "" : "es"} per round${minutes ? `, ${minutes} min each` : ""} · play as many rounds as you like`;
    }
    if (picked.length < 4) return "";
    const playing = Math.min(courts.length, Math.floor(picked.length / 4)) * 4;
    const out = picked.length - playing;
    return out === 0
      ? `${picked.length} players · everyone plays every round`
      : `${picked.length} players · ${out} sit${out === 1 ? "s" : ""} out each round, taking turns`;
  }, [teamMode, courts.length, teamCount, picked.length, format, groupCount, sizes, advance, playoffs, thirdPlace, scoring]);

  const start = async () => {
    const t = createTournament({
      name: name.trim(),
      date,
      format,
      scoring,
      courts: courts.map((c) => c.trim()),
      players: picked,
      groupCount: format === "groups" ? groupCount : undefined,
      groups: format === "groups" ? teamGroups : undefined,
      advancePerGroup: format === "groups" ? advance : undefined,
      playoffB: format === "groups" ? playoffB : undefined,
      thirdPlace: format === "groups" ? thirdPlace : undefined,
      noPlayoffs: format === "groups" && playoffs === "none",
      booking,
    });
    await saveTournament(t);
    void backupTournament(t, "started");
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

  const teamRow = (ti: number) => (
    <div key={ti} className="flex items-center gap-2 rounded-2xl bg-surface/60 p-2 ring-1 ring-line">
      <span className="w-10 shrink-0 text-center font-display text-lg font-extrabold text-mute uppercase">T{ti + 1}</span>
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
      {format === "groups" && groupCount > 1 && ti < teamCount && (
        <select
          aria-label={`Group for team ${ti + 1}`}
          value={teamGroups[ti]}
          onChange={(e) => {
            const g = Number(e.target.value);
            setChosenGroups(teamGroups.map((x, j) => (j === ti ? g : x)));
          }}
          className="shrink-0 rounded-full bg-glass py-1 pr-0.5 pl-2 font-display text-base font-extrabold text-accent ring-1 ring-line"
        >
          {sizes.map((_, g) => (
            <option key={g} value={g}>
              {String.fromCharCode(65 + g)}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  const exclude = new Set(picked.flatMap((p) => (p.playerId ? [p.playerId] : [])));

  const addPicks = (picks: Pick[]) =>
    setPicked((ps) => [...ps, ...picks.filter((p) => !p.playerId || !ps.some((x) => x.playerId === p.playerId))]);
  const idsToPicks = (ids: string[]) =>
    ids.flatMap((id) => {
      const p = players.find((pl) => pl.id === id);
      return p ? [{ playerId: p.id, name: p.name }] : [];
    });

  const pickStructure = (s: Structure) => {
    setStructure(s);
    // Groups + playoffs needs fixed pairs to play the playoffs.
    if (s === "groups") setFixed(true);
  };

  const applyTemplate = (tpl: Template) => {
    const parts = structureOf(tpl.format);
    setStructure(parts.structure);
    setFixed(parts.fixed);
    setScoring(tpl.scoring);
    setCourts(tpl.courts);
    if (tpl.groupCount) setGroupCount(tpl.groupCount);
    if (tpl.advancePerGroup) setAdvance(tpl.advancePerGroup);
    if (tpl.format === "groups") {
      setPlayoffs(tpl.noPlayoffs ? "none" : tpl.playoffB ? "AB" : "A");
      setThirdPlace(tpl.thirdPlace ?? false);
    }
    if (tpl.booking) {
      setBookingFrom(tpl.booking.from);
      setBookingUntil(tpl.booking.until);
      if (tpl.scoring.kind === "time") setChangeover(Math.max(0, tpl.booking.roundMinutes - tpl.scoring.minutes));
      else setRoundMin(tpl.booking.roundMinutes);
    }
    if (tpl.playerIds?.length) setPicked(idsToPicks(tpl.playerIds));
    setAppliedTemplate(tpl.id);
  };

  const storeTemplate = async () => {
    const tpl: Template = {
      id: newId(),
      name: templateName.trim(),
      format,
      scoring,
      courts: courts.map((c) => c.trim()),
      groupCount: format === "groups" ? groupCount : undefined,
      advancePerGroup: format === "groups" ? advance : undefined,
      playoffB: format === "groups" ? playoffB : undefined,
      thirdPlace: format === "groups" ? thirdPlace : undefined,
      noPlayoffs: format === "groups" && playoffs === "none" ? true : undefined,
      booking,
      playerIds: templateWithPlayers ? picked.flatMap((p) => (p.playerId ? [p.playerId] : [])) : undefined,
      createdAt: Date.now(),
    };
    await saveTemplate(tpl);
    setAppliedTemplate(tpl.id);
    setSavingTemplate(false);
  };

  return (
    <>
      <PageHeader back kicker="New" title="Tournament" />

      {templates.length > 0 && (
        <Section title="Start from a template">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-px pb-1">
            {templates.map((tpl) => (
              <span
                key={tpl.id}
                className={`flex shrink-0 items-center rounded-2xl ring-1 transition ${
                  appliedTemplate === tpl.id ? "bg-accent/10 ring-2 ring-accent" : "bg-surface/60 ring-line"
                }`}
              >
                <button type="button" onClick={() => applyTemplate(tpl)} className="py-2.5 pr-1 pl-4 text-left">
                  <div className="font-semibold whitespace-nowrap">{tpl.name}</div>
                  <div className="text-xs whitespace-nowrap text-mute">
                    {formats[tpl.format].label} · {describeScoring(tpl.scoring)}
                    {tpl.playerIds?.length ? ` · ${plural(tpl.playerIds.length, "player")}` : ""}
                  </div>
                </button>
                <IconButton
                  icon="x"
                  label={`Delete template ${tpl.name}`}
                  className="mr-1 size-8 text-mute"
                  onClick={() => confirmDelete(`the template "${tpl.name}"`) && void deleteTemplate(tpl.id)}
                />
              </span>
            ))}
          </div>
        </Section>
      )}

      <Section title="Name and date">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
          <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" className="w-40" />
        </div>
      </Section>

      <Section title="Format">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(structures) as Structure[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => pickStructure(f)}
              className={`rounded-2xl p-3 text-left ring-1 transition ${
                f === structure ? "bg-accent/12 ring-2 ring-accent" : "bg-surface/60 ring-line hover:bg-surface"
              }`}
            >
              <div className={`font-display text-lg leading-tight font-extrabold uppercase ${f === structure ? "text-accent" : ""}`}>
                {structures[f].label}
              </div>
              <div className="mt-1 text-xs leading-snug text-mute">{structures[f].blurb}</div>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Partners" aside={<span className="text-xs text-accent">{formats[format].label}</span>}>
        <Segmented<"fixed" | "rotating">
          value={fixed ? "fixed" : "rotating"}
          onChange={(v) => structure !== "groups" && setFixed(v === "fixed")}
          options={[
            { value: "fixed", label: "Fixed partners" },
            { value: "rotating", label: structure === "groups" ? "Rotating · coming later" : "New partner each round" },
          ]}
        />
        <p className="mt-2 text-xs text-mute">{formats[format].blurb}</p>
      </Section>

      {structure === "groups" && (
        <Section title="Groups and playoffs">
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-surface/60 p-3.5 ring-1 ring-line">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-mute">Groups</div>
              <Stepper value={groupCount} onChange={setGroupCount} min={1} max={8} />
            </div>
            {playoffs !== "none" && (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-mute">To A playoff per group</div>
                <Stepper value={advance} onChange={setAdvance} min={1} max={8} />
              </div>
            )}
            <div className="col-span-2">
              <div className="mb-1.5 text-xs font-semibold text-mute">Playoffs</div>
              <Segmented<Playoffs>
                value={playoffs}
                onChange={setPlayoffs}
                options={[
                  { value: "none", label: "None" },
                  { value: "A", label: "A only" },
                  { value: "AB", label: "A + B" },
                ]}
              />
              <p className="mt-1.5 text-xs text-mute">
                {playoffs === "none"
                  ? "The group tables are the final result."
                  : playoffs === "A"
                    ? `The top ${advance} of each group play the playoff.`
                    : `The top ${advance} of each group play the A playoff, everyone else the B playoff.`}
              </p>
            </div>
            {playoffs !== "none" && (
              <label className="col-span-2 flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={thirdPlace} onChange={(e) => setThirdPlace(e.target.checked)} className="mt-0.5 size-5 accent-accent" />
                <span>
                  <span className="block text-sm font-semibold">3rd place match</span>
                  <span className="block text-xs text-mute">Semi-final losers play for bronze.</span>
                </span>
              </label>
            )}
          </div>
        </Section>
      )}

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
                  { value: "sets", label: "Count sets" },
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

      <Section title="Court booking" aside={<span className="text-xs text-mute">Optional</span>}>
        <div className="grid grid-cols-2 gap-2">
          <TextInput label="From" type="time" value={bookingFrom} onChange={(e) => setBookingFrom(e.target.value)} />
          <TextInput label="Until" type="time" value={bookingUntil} onChange={(e) => setBookingUntil(e.target.value)} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {scoring.kind === "time" ? (
            <>
              <span className="text-sm text-mute">Changeover between rounds</span>
              <Stepper value={changeover} onChange={setChangeover} min={0} max={15} suffix="min" />
            </>
          ) : (
            <>
              <span className="text-sm text-mute">Minutes per round, incl. changeover</span>
              <Stepper value={roundMin} onChange={setRoundMin} min={5} max={90} suffix="min" />
            </>
          )}
        </div>
        {booking && <BookingPlan booking={booking} format={format} teamCount={teamCount} courts={courts.length} groupCount={groupCount} sizes={sizes} advance={advance} playoffs={playoffs} thirdPlace={thirdPlace} />}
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
        <div className="mt-2 flex flex-wrap gap-2">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => addPicks(idsToPicks(g.playerIds))}
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-accent ring-1 ring-accent/40 transition hover:bg-accent/10"
            >
              <Icon name="users" className="size-4" /> {g.name}
              <span className="text-xs font-normal text-mute">{g.playerIds.length}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPasting(true)}
            className="rounded-full px-3 py-1.5 text-sm font-semibold text-mute ring-1 ring-line transition hover:text-ink"
          >
            Paste names
          </button>
        </div>
        {teamMode && picked.length > 1 && (
          <p className="mt-3 text-xs text-mute">
            Players are paired in order. Tap two players to swap them.
            {format === "groups" && groupCount > 1 && " Pick each team's group, or shuffle the groups: the teams stay, only their groups change."}
          </p>
        )}
        {picked.length > 0 && (
          <div className={`mt-3 ${teamMode ? "grid gap-2" : "flex flex-wrap gap-2"}`}>
            {teamMode
              ? format === "groups" && groupCount > 1
                ? [
                    teamCount >= 2 && (
                      <div key="shuffle" className="flex justify-end">
                        <Button variant="quiet" icon="shuffle" className="px-0 py-0" onClick={shuffleGroups}>
                          Shuffle groups
                        </Button>
                      </div>
                    ),
                    ...sizes.map((n, g) => (
                      <div key={`g${g}`} className="grid gap-2">
                        <div className="mt-1 flex items-baseline justify-between text-xs font-bold tracking-widest text-mute uppercase">
                          <span>{groupName(g)}</span>
                          <span className="font-semibold tracking-normal normal-case">{plural(n, "team")}</span>
                        </div>
                        {teamGroups.flatMap((x, ti) => (x === g ? [teamRow(ti)] : []))}
                      </div>
                    )),
                    picked.length % 2 ? teamRow(teamCount) : null,
                  ]
                : Array.from({ length: Math.ceil(picked.length / 2) }, (_, ti) => teamRow(ti))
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
        <div className="flex gap-2">
          <Button
            className="py-4"
            onClick={() => {
              setTemplateName(name.trim() || "My setup");
              setSavingTemplate(true);
            }}
          >
            Save as template
          </Button>
          <Button variant="primary" className="flex-1 py-4 text-base" disabled={!!problem} onClick={() => void start()}>
            <Icon name="play" className="size-5" /> Start tournament
          </Button>
        </div>
      </div>

      <PasteNames open={pasting} onClose={() => setPasting(false)} players={players} exclude={exclude} allowGuests onDone={addPicks} />

      <Sheet open={savingTemplate} onClose={() => setSavingTemplate(false)} title="Save template">
        <p className="mb-3 text-sm text-mute">
          Saves the format, scoring and courts{format === "groups" ? ", groups" : ""} so you can start the same setup with one tap.
        </p>
        <TextInput label="Template name" autoFocus value={templateName} onChange={(e) => setTemplateName(e.target.value)} />
        {exclude.size > 0 && (
          <label className="mt-3 flex items-center gap-2 text-sm text-mute">
            <input type="checkbox" checked={templateWithPlayers} onChange={(e) => setTemplateWithPlayers(e.target.checked)} className="size-4 accent-accent" />
            Include the {plural(exclude.size, "saved player")}
            {teamMode ? " and their pairings" : ""}
          </label>
        )}
        <Button variant="primary" className="mt-4 w-full py-3.5" disabled={!templateName.trim()} onClick={() => void storeTemplate()}>
          Save template
        </Button>
      </Sheet>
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

function BookingPlan({
  booking,
  format,
  teamCount,
  courts,
  groupCount,
  sizes,
  advance,
  playoffs,
  thirdPlace,
}: {
  booking: { from: string; until: string; roundMinutes: number };
  format: Format;
  teamCount: number;
  courts: number;
  groupCount: number;
  sizes: number[];
  advance: number;
  playoffs: "none" | "A" | "AB";
  thirdPlace: boolean;
}) {
  const withPlayoffs = format === "groups" && playoffs !== "none";
  const plan = estimate({ format, entrants: teamCount, courts, groupCount, groupSizes: sizes, advancePerGroup: advance, playoffs, thirdPlace });
  const tm = timing(booking, withPlayoffs ? (plan.playoffRounds ?? 0) : 0);
  return (
    <div className="mt-3 rounded-2xl bg-accent/10 p-3.5 text-sm ring-1 ring-accent/30">
      <div className="font-semibold">
        {booking.from}–{booking.until}: {tm.totalRounds} rounds of {booking.roundMinutes} min
      </div>
      {withPlayoffs ? (
        <div className="mt-1 text-mute">
          Playoffs need {tm.playoffRounds} rounds, so play{" "}
          <span className="font-semibold text-ink">{tm.groupRounds} group rounds</span> and start the playoffs by{" "}
          <span className="font-semibold text-accent">{tm.playoffsBy}</span>.
          {plan.groupRounds !== undefined && tm.groupRounds >= plan.groupRounds && " The full round robin fits."}
        </div>
      ) : (
        format === "teams" &&
        plan.groupRounds !== undefined && (
          <div className="mt-1 text-mute">
            {tm.totalRounds >= plan.groupRounds
              ? "Everyone meets everyone within the booking."
              : `Everyone meeting everyone takes ${plan.groupRounds} rounds; ${tm.totalRounds} fit.`}
          </div>
        )
      )}
    </div>
  );
}
