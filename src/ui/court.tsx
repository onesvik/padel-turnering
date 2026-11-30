import { useEffect, useRef, useState } from "react";
import { complement, countsOnCourt, formatResult, outcome, resultFromSets, validate } from "../domain/scoring";
import { participant } from "../domain/tournament";
import type { Match, Player, Result, Scoring, Side, Tournament } from "../domain/types";
import { Button, Icon, Sheet, Stepper } from "./kit";
import { Avatar } from "./people";

function sideNames(t: Tournament, m: Match, side: Side) {
  return m[side].map((id) => participant(t, id)?.name ?? "?");
}

/** Court lines seen from above, net in the middle: service lines and centre service lines. */
function CourtLines() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute inset-y-0 left-[18%] border-l border-chalk/15" />
      <div className="absolute inset-y-0 right-[18%] border-l border-chalk/15" />
      <div className="absolute top-1/2 right-[18%] left-[18%] border-t border-chalk/15" />
      <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[repeating-linear-gradient(180deg,var(--color-chalk)_0_6px,transparent_6px_10px)] opacity-60" />
    </div>
  );
}

/** "Ola Nordmann" → "Ola N.", so two players fit side by side on a phone. */
const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : (first ?? name);
};

/** Highest score offered as a quick pick; above it (or for open-ended points) there's −/+. */
function quickMax(scoring: Scoring): number | undefined {
  if (scoring.kind === "points" || scoring.kind === "games") return scoring.mode === "first-to" && scoring.target <= 12 ? scoring.target : undefined;
  if (scoring.kind === "time") return scoring.unit === "sets" ? 5 : scoring.unit === "games" ? 9 : undefined;
  return undefined;
}

/**
 * One match as a padel court seen from above: team A on the left, team B on the right, one
 * player in each quarter and the score by the net. With `onSave`, tapping the score opens a
 * picker for both teams (and the winner when level) right on the card; otherwise `onOpen`
 * opens the score sheet.
 */
export function CourtCard({
  t,
  m,
  players,
  onOpen,
  onLive,
  onSave,
  big,
}: {
  t: Tournament;
  m: Match;
  players: Player[];
  /** Opens the full score sheet (walkover, clear, sets, quick-pick totals). */
  onOpen?: () => void;
  /** Saves the score being picked, so other screens (the TV) follow along. */
  onLive?: (live: { a: number; b: number } | undefined) => void;
  /** Return false to keep the picker open (e.g. the organizer cancelled a confirmation). */
  onSave?: (result: Result) => boolean | void;
  /** Larger type and avatars for the TV view. */
  big?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const [decider, setDecider] = useState<Side | "draw" | undefined>(m.result?.winner ?? (m.stage === "knockout" ? undefined : "draw"));
  const inline = !!onSave && !!onLive && countsOnCourt(t.scoring);
  const knockout = m.stage === "knockout";
  const draft = m.live ?? (m.result && !m.result.walkover ? { a: m.result.a, b: m.result.b } : { a: 0, b: 0 });
  const shown = picking ? draft : m.result && !m.result.walkover ? m.result : (m.live ?? { a: 0, b: 0 });
  const level = draft.a === draft.b;
  const o = !picking && m.result ? outcome(m.result) : undefined;
  const photo = (id: string) => players.find((p) => p.id === participant(t, id)?.playerId)?.photo;
  const courtName = (m.court >= 0 ? t.courts[m.court] : undefined) ?? (m.result?.walkover ? "Walkover" : "Next up");
  const error = picking ? validate(t.scoring, draft) : undefined;
  const needsPick = picking && level && knockout && !decider;
  const max = quickMax(t.scoring);
  const teamLabel = (side: Side) => m[side].map((id) => shortName(participant(t, id)?.name ?? "?")).join(" & ");
  const tappable = inline || !!onOpen;

  const set = (side: Side, v: number) => onLive?.({ ...draft, [side]: Math.max(0, v) });
  const open = () => {
    if (!inline) return onOpen?.();
    setPicking(true);
    if (!m.live) onLive?.(draft);
  };
  const cancel = () => {
    setPicking(false);
    onLive?.(undefined);
  };
  const save = () => {
    const saved = onSave?.(level && decider && decider !== "draw" ? { ...draft, winner: decider } : { ...draft });
    if (saved !== false) setPicking(false);
  };

  /**
   * Leaving the picker (tapping outside the card, or another court's score) saves what's
   * there. Nothing changed, or 0–0 on a new match: just close. Can't be saved yet (target
   * not reached, level playoff without a winner): close and keep it as the live score.
   */
  const leave = () => {
    const unchanged = m.result
      ? !m.result.walkover && m.result.a === draft.a && m.result.b === draft.b && (m.result.winner ?? "draw") === (decider ?? "draw")
      : draft.a === 0 && draft.b === 0;
    if (unchanged) return cancel();
    if (error || needsPick) return setPicking(false);
    save();
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!picking) return;
    // On click, not pointerdown: the tap still lands where it was aimed (closing this panel
    // moves the cards below it), and scrolling past doesn't count as leaving.
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      // Taps inside this card, or in a sheet opened from it, don't count as leaving.
      if (!target || root.current?.contains(target) || target.closest("dialog[open]")) return;
      leaveRef.current();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [picking]);

  const quarter = (id: string, side: Side) => {
    const name = participant(t, id)?.name ?? "?";
    return (
      <div key={id} className={`flex min-w-0 items-center ${big ? "min-h-20 gap-3" : "min-h-14 gap-2"} ${side === "b" ? "flex-row-reverse text-right" : ""}`}>
        <Avatar name={name} photo={photo(id)} size={big ? 44 : 32} />
        <span className={`min-w-0 truncate font-semibold ${big ? "text-lg" : "text-sm"}`}>{shortName(name)}</span>
      </div>
    );
  };

  const score = (side: Side) => {
    const won = o === side;
    const lost = o !== undefined && o !== "draw" && o !== side;
    const value = m.result?.walkover && !picking ? (won ? "W" : "–") : shown[side];
    return (
      <span
        className={`font-display leading-none font-extrabold tabular ${big ? "px-1.5 text-6xl" : "px-1.5 text-5xl"} ${
          won ? "text-ball" : lost ? "opacity-55" : !m.result && !m.live ? "text-chalk/50" : ""
        }`}
      >
        {value}
      </span>
    );
  };

  const court = (
    <div className="relative">
      <CourtLines />
      <div className={`relative flex justify-center ${big ? "pt-4" : "pt-2.5"}`}>
        <span
          className={`rounded-full bg-fence font-bold tracking-[0.16em] text-ball uppercase ring-1 ring-chalk/15 ${big ? "px-4 py-1 text-base" : "px-2.5 py-0.5 text-[11px]"}`}
        >
          {courtName}
        </span>
        {inline && !picking && !m.result && onOpen && (
          <button
            type="button"
            aria-label="More options"
            onClick={onOpen}
            className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-chalk/70 hover:bg-chalk/10"
          >
            <Icon name="more" />
          </button>
        )}
        {!picking && !m.result && m.live && (
          <span className={`absolute top-1/2 right-3 -translate-y-1/2 font-bold tracking-widest text-ball uppercase ${big ? "text-base" : "text-[10px]"}`}>
            ● Live
          </span>
        )}
      </div>
      <div className={`relative grid grid-cols-[minmax(0,1fr)_auto_auto_minmax(0,1fr)] items-center ${big ? "px-4 pb-4" : "px-3 pb-2"}`}>
        <div className="grid">{m.a.map((id) => quarter(id, "a"))}</div>
        {tappable ? (
          <button
            type="button"
            onClick={picking ? undefined : open}
            aria-label="Enter score"
            className="col-span-2 grid grid-cols-2 items-center rounded-xl transition hover:bg-chalk/10 active:scale-95"
          >
            <span className="text-right">{score("a")}</span>
            <span className="text-left">{score("b")}</span>
          </button>
        ) : (
          <>
            <span className="text-right">{score("a")}</span>
            <span>{score("b")}</span>
          </>
        )}
        <div className="grid">{m.b.map((id) => quarter(id, "b"))}</div>
      </div>
    </div>
  );

  const bar = "relative border-t border-chalk/15 bg-fence/30 px-3 py-2";
  const more = onOpen && (
    <button type="button" aria-label="More options" onClick={onOpen} className="grid size-9 place-items-center rounded-full text-chalk/80 hover:bg-chalk/10">
      <Icon name="more" />
    </button>
  );

  const pickRow = (side: Side) => (
    <div className="mb-2">
      <div className="mb-1 truncate text-xs font-semibold text-chalk/80">{teamLabel(side)}</div>
      {max !== undefined && draft[side] <= max ? (
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: max + 1 }, (_, n) => (
            <button
              key={n}
              type="button"
              onClick={() => set(side, n)}
              className={`grid h-9 min-w-9 place-items-center rounded-lg font-display text-lg font-extrabold tabular ring-1 transition ${
                draft[side] === n ? "bg-ball text-ball-ink ring-ball" : "bg-fence/35 ring-chalk/20 hover:bg-chalk/10"
              }`}
            >
              {n}
            </button>
          ))}
          <button type="button" aria-label="More" onClick={() => set(side, max + 1)} className="grid h-9 min-w-9 place-items-center rounded-lg bg-fence/35 ring-1 ring-chalk/20">
            <Icon name="plus" className="size-4" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button type="button" aria-label="One less" disabled={draft[side] === 0} onClick={() => set(side, draft[side] - 1)} className="grid size-10 place-items-center rounded-full bg-fence/40 ring-1 ring-chalk/20 disabled:opacity-30">
            <Icon name="minus" />
          </button>
          <span className="min-w-10 text-center font-display text-3xl font-extrabold tabular">{draft[side]}</span>
          <button type="button" aria-label="One more" onClick={() => set(side, draft[side] + 1)} className="grid size-10 place-items-center rounded-full bg-ball text-ball-ink">
            <Icon name="plus" />
          </button>
        </div>
      )}
    </div>
  );

  // Scores that don't fit the picker (sets, "total" points): the whole card opens the sheet.
  if (!inline) {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="relative block w-full overflow-hidden rounded-2xl bg-court text-left text-chalk ring-1 ring-chalk/15 transition enabled:hover:ring-ball/60 enabled:active:scale-[0.99]"
      >
        {court}
        {m.result?.sets && m.result.sets.length > 1 && (
          <div className={`${bar} text-center text-xs font-semibold text-chalk/70 tabular`}>{formatResult(m.result)}</div>
        )}
        {onOpen && !m.result && <div className={`${bar} text-center text-xs font-bold tracking-widest text-ball uppercase`}>Tap to enter score</div>}
      </button>
    );
  }

  return (
    <div ref={root} className="relative overflow-hidden rounded-2xl bg-court text-chalk ring-1 ring-chalk/15">
      {court}
      {picking ? (
        <div className={bar}>
          {pickRow("a")}
          {pickRow("b")}
          {level && !error && (
            <div className={`mb-2 grid gap-1.5 ${knockout ? "grid-cols-2" : "grid-cols-3"}`}>
              {(knockout ? (["a", "b"] as const) : (["a", "draw", "b"] as const)).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDecider(d)}
                  className={`rounded-lg px-1 py-1.5 text-xs font-bold ring-1 transition ${
                    decider === d ? "bg-chalk text-fence ring-chalk" : "ring-chalk/25 hover:bg-chalk/10"
                  }`}
                >
                  {d === "draw" ? "Draw" : d === "a" ? "◀ Won" : "Won ▶"}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            {more}
            <span className="min-w-0 flex-1 truncate text-xs text-chalk/80">{error ?? (needsPick ? "Level: who won?" : "")}</span>
            <button type="button" onClick={cancel} className="rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-chalk/25 hover:bg-chalk/10">
              Cancel
            </button>
            <button
              type="button"
              disabled={!!error || needsPick}
              onClick={save}
              className="rounded-xl bg-ball px-4 py-2 text-sm font-bold text-ball-ink transition active:scale-95 disabled:opacity-40"
            >
              Save
            </button>
          </div>
        </div>
      ) : (
        m.result && (
          <div className={`${bar} flex items-center gap-2`}>
            {more}
            <span className="flex-1 truncate text-xs font-bold tracking-widest text-chalk/70 uppercase">
              {m.result.walkover
                ? "Walkover"
                : m.result.winner
                  ? `Final · ${m.result.winner === "a" ? "◀" : "▶"} won when level`
                  : outcome(m.result) === "draw"
                    ? "Final · Draw"
                    : "Final"}
            </span>
          </div>
        )
      )}
    </div>
  );
}

/** Score entry tuned per scoring type, so a result is two or three taps. */
export function ScoreSheet({
  t,
  m,
  onClose,
  onSave,
}: {
  t: Tournament;
  m: Match | undefined;
  onClose: () => void;
  onSave: (result: Result | undefined) => void;
}) {
  return (
    <Sheet open={!!m} onClose={onClose} title={(m && m.court >= 0 ? t.courts[m.court] : undefined) ?? "Next up"}>
      {m && <ScoreForm key={m.id} t={t} m={m} onSave={onSave} />}
    </Sheet>
  );
}

function ScoreForm({ t, m, onSave }: { t: Tournament; m: Match; onSave: (r: Result | undefined) => void }) {
  const scoring = t.scoring;
  const [a, setA] = useState(m.result?.a ?? 0);
  const [b, setB] = useState(m.result?.b ?? 0);
  const [sets, setSets] = useState<[number, number][]>(
    m.result?.sets ?? Array.from({ length: scoring.kind === "sets" ? scoring.bestOf : 0 }, () => [0, 0]),
  );
  const [side, setSide] = useState<Side>("a");
  const [decider, setDecider] = useState<Side | "draw">(m.result?.winner ?? "draw");
  const teamFormat = m.teamA !== undefined;
  const knockout = m.stage === "knockout";

  // A level score is a draw unless the organizer picks a winner (always required in a knockout).
  const base: Result = scoring.kind === "sets" ? resultFromSets(sets) : { a, b };
  const level = outcome(base) === "draw";
  const result: Result = level && decider !== "draw" ? { ...base, winner: decider } : base;
  const error =
    validate(scoring, base) ?? (knockout && outcome(result) === "draw" ? "Level score: pick who won" : undefined);
  const names = (s: Side) => sideNames(t, m, s).join(" & ");

  return (
    <div>
      {scoring.kind === "sets" ? (
        <SetsInput scoring={scoring} sets={sets} setSets={setSets} names={names} />
      ) : (
        <PointsInput scoring={scoring} a={a} b={b} setA={setA} setB={setB} side={side} setSide={setSide} names={names} />
      )}

      {level && !validate(scoring, base) && (
        <div className="mt-4 rounded-2xl bg-page/40 p-3 ring-1 ring-line">
          <div className="mb-2 text-xs font-semibold tracking-wider text-mute uppercase">
            Level score{knockout ? ": who won?" : ""}
          </div>
          <div className={`grid gap-2 ${knockout ? "grid-cols-2" : "grid-cols-3"}`}>
            {(knockout ? (["a", "b"] as const) : (["draw", "a", "b"] as const)).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDecider(d)}
                className={`min-w-0 rounded-xl px-2 py-2.5 text-sm font-semibold ring-1 transition ${
                  decider === d ? "bg-ink text-page ring-ink" : "bg-glass ring-line hover:bg-ink/10"
                }`}
              >
                <span className="block truncate">{d === "draw" ? "Draw" : `${names(d)} won`}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 min-h-5 text-center text-sm text-loss">{error}</div>
      <div className="mt-2 flex gap-2">
        {m.result && (
          <Button variant="danger" onClick={() => onSave(undefined)}>
            Clear
          </Button>
        )}
        <Button variant="primary" className="flex-1 py-3.5 text-base" disabled={!!error} onClick={() => onSave(result)}>
          Save score
        </Button>
      </div>
      {teamFormat && (
        <div className="mt-4 border-t border-line pt-4">
          <div className="mb-2 text-xs font-semibold tracking-wider text-mute uppercase">Walkover win for</div>
          <div className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((s) => (
              <Button key={s} onClick={() => onSave({ a: 0, b: 0, walkover: s })} className="min-w-0">
                <span className="truncate">{names(s)}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PointsInput({
  scoring,
  a,
  b,
  setA,
  setB,
  side,
  setSide,
  names,
}: {
  scoring: Exclude<Scoring, { kind: "sets" }>;
  a: number;
  b: number;
  setA: (n: number) => void;
  setB: (n: number) => void;
  side: Side;
  setSide: (s: Side) => void;
  names: (s: Side) => string;
}) {
  const total = scoring.kind !== "time" && scoring.mode === "total";
  const firstTo = scoring.kind !== "time" && scoring.mode === "first-to";
  const target = scoring.kind === "time" ? 0 : scoring.target;
  const value = side === "a" ? a : b;

  const pick = (n: number) => {
    const other = total ? complement(scoring, n) : firstTo ? target : undefined;
    if (side === "a") {
      setA(n);
      if (other !== undefined) setB(other);
    } else {
      setB(n);
      if (other !== undefined) setA(other);
    }
  };

  if (scoring.kind === "time") {
    return (
      <div className="space-y-3">
        {(["a", "b"] as const).map((s) => (
          <div key={s} className="flex items-center justify-between gap-3 rounded-2xl bg-page/40 p-3 ring-1 ring-line">
            <span className="min-w-0 truncate font-semibold">{names(s)}</span>
            <Stepper value={s === "a" ? a : b} onChange={s === "a" ? setA : setB} max={199} />
          </div>
        ))}
      </div>
    );
  }

  // Total: tap one side's score, the other fills itself. First to: tap the loser's score.
  const choices = Array.from({ length: firstTo ? target : target + 1 }, (_, i) => i);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {(["a", "b"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSide(s)}
            className={`rounded-2xl p-3 text-left ring-1 transition ${s === side ? "bg-accent/12 ring-2 ring-accent" : "bg-page/40 ring-line"}`}
          >
            <div className="truncate text-sm font-semibold">{names(s)}</div>
            <div className={`font-display text-5xl leading-none font-extrabold tabular ${s === side ? "text-accent" : ""}`}>
              {s === "a" ? a : b}
            </div>
          </button>
        ))}
      </div>
      <p className="mt-3 mb-2 text-xs text-mute">
        {firstTo ? "Tap the losing side, then their score. The winner gets " + target + "." : `Pick a score; the other side gets the rest of ${target}.`}
      </p>
      <div className="grid grid-cols-7 gap-1.5">
        {choices.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => pick(n)}
            className={`rounded-lg py-2.5 font-display text-xl font-extrabold tabular ring-1 transition ${
              n === value ? "bg-ball text-ball-ink ring-ball" : "bg-glass ring-line hover:bg-ink/10"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function SetsInput({
  scoring,
  sets,
  setSets,
  names,
}: {
  scoring: Extract<Scoring, { kind: "sets" }>;
  sets: [number, number][];
  setSets: (s: [number, number][]) => void;
  names: (s: Side) => string;
}) {
  const update = (i: number, s: 0 | 1, v: number) =>
    setSets(sets.map((set, j) => (j === i ? (s === 0 ? [v, set[1]] : [set[0], v]) : set)));
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 px-1">
        {(["a", "b"] as const).map((s) => (
          <span key={s} className="truncate text-center text-xs font-semibold text-mute">
            {names(s)}
          </span>
        ))}
      </div>
      {sets.map((set, i) => (
        <div key={i} className="rounded-2xl bg-page/40 p-2 ring-1 ring-line">
          <div className="mb-1.5 text-center text-[11px] font-bold tracking-widest text-mute uppercase">Set {i + 1}</div>
          <div className="grid grid-cols-2 gap-2 [&>*]:w-full [&>*]:justify-between">
            <Stepper value={set[0]} onChange={(v) => update(i, 0, v)} max={scoring.gamesPerSet + 1} />
            <Stepper value={set[1]} onChange={(v) => update(i, 1, v)} max={scoring.gamesPerSet + 1} />
          </div>
        </div>
      ))}
    </div>
  );
}
