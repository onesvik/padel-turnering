import { useState } from "react";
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
      <div className="absolute top-1/2 right-1/2 left-[18%] border-t border-chalk/15" />
      <div className="absolute top-1/2 right-[18%] left-1/2 border-t border-chalk/15" />
      <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[repeating-linear-gradient(180deg,var(--color-chalk)_0_6px,transparent_6px_10px)] opacity-60" />
    </div>
  );
}

/**
 * One match as a padel court seen from above: side A on the left, the net in the middle,
 * side B on the right. With `onSave`, scores that count up are entered right here with −/+;
 * otherwise `onOpen` opens the score sheet.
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
  /** Opens the full score sheet (walkover, clear, sets, quick-pick scores). */
  onOpen?: () => void;
  /** Saves the score being counted, so other screens (the TV) follow along. */
  onLive?: (live: { a: number; b: number }) => void;
  onSave?: (result: Result) => void;
  /** Larger type and avatars for the TV view. */
  big?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [decider, setDecider] = useState<Side | "draw" | undefined>(m.result?.winner ?? (m.stage === "knockout" ? undefined : "draw"));
  const inline = !!onSave && !!onLive && countsOnCourt(t.scoring) && !m.result?.walkover;
  const counting = inline && (!m.result || editing);
  const draft = m.live ?? (m.result ? { a: m.result.a, b: m.result.b } : { a: 0, b: 0 });
  const knockout = m.stage === "knockout";

  const shown: Result | undefined = counting ? draft : (m.result ?? m.live);
  const level = counting && draft.a === draft.b;
  const o = !counting && m.result ? outcome(m.result) : undefined;
  const photo = (id: string) => players.find((p) => p.id === participant(t, id)?.playerId)?.photo;
  const courtName = m.court >= 0 ? t.courts[m.court] : m.result?.walkover ? "Walkover" : "Next up";
  const error = counting ? validate(t.scoring, draft) : undefined;
  const needsPick = level && knockout && !decider;
  const names = (s: Side) => sideNames(t, m, s).join(" & ");

  const bump = (side: Side, by: number) => onLive?.({ ...draft, [side]: Math.max(0, draft[side] + by) });
  const save = () => {
    const result: Result = level && decider && decider !== "draw" ? { ...draft, winner: decider } : { ...draft };
    onSave?.(result);
    setEditing(false);
  };

  const half = (side: Side) => {
    const won = o === side;
    const lost = o !== undefined && o !== "draw" && o !== side;
    const score = m.result?.walkover && !counting ? (won ? "W" : "–") : shown?.[side];
    return (
      <div className={`flex min-w-0 flex-col items-center text-center ${big ? "gap-3 px-6 pb-6" : "gap-1.5 px-3 pb-3"} ${lost ? "opacity-55" : ""}`}>
        <div className="flex -space-x-2">
          {m[side].map((id) => (
            <Avatar key={id} name={participant(t, id)?.name ?? "?"} photo={photo(id)} size={big ? 64 : 34} />
          ))}
        </div>
        <div className="w-full leading-tight">
          {sideNames(t, m, side).map((n, i) => (
            <div key={i} className={`truncate font-semibold ${big ? "text-xl" : "text-[0.95rem]"}`}>
              {n}
            </div>
          ))}
        </div>
        <div
          className={`font-display leading-none font-extrabold tabular ${big ? "text-8xl" : "text-5xl"} ${
            won ? "text-ball" : score === undefined ? "text-chalk/40" : ""
          }`}
        >
          {score ?? "–"}
        </div>
        {counting && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`One less for ${names(side)}`}
              disabled={draft[side] === 0}
              onClick={() => bump(side, -1)}
              className="grid size-10 place-items-center rounded-full bg-fence/40 text-chalk ring-1 ring-chalk/20 transition active:scale-95 disabled:opacity-30"
            >
              <Icon name="minus" />
            </button>
            <button
              type="button"
              aria-label={`One more for ${names(side)}`}
              onClick={() => bump(side, 1)}
              className="grid size-12 place-items-center rounded-full bg-ball text-ball-ink transition active:scale-95"
            >
              <Icon name="plus" className="size-6" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const body = (
    <div className="relative">
      <CourtLines />
      <div className={`relative flex justify-center ${big ? "pt-4 pb-3" : "pt-2.5 pb-2"}`}>
        <span
          className={`rounded-full bg-fence font-bold tracking-[0.16em] text-ball uppercase ring-1 ring-chalk/15 ${big ? "px-4 py-1 text-base" : "px-2.5 py-0.5 text-[11px]"}`}
        >
          {courtName}
        </span>
        {!counting && !m.result && m.live && (
          <span className={`absolute top-1/2 right-3 -translate-y-1/2 font-bold tracking-widest text-ball uppercase ${big ? "text-base" : "text-[10px]"}`}>
            ● Live
          </span>
        )}
      </div>
      <div className="relative grid grid-cols-2">
        {half("a")}
        {half("b")}
      </div>
    </div>
  );

  const bar = "relative border-t border-chalk/15 bg-fence/30 px-3 py-2";

  // Scores that don't count up (sets, "total" points): the whole card opens the sheet.
  if (!inline) {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="relative block w-full overflow-hidden rounded-2xl bg-court text-left text-chalk ring-1 ring-chalk/15 transition enabled:hover:ring-ball/60 enabled:active:scale-[0.99]"
      >
        {body}
        {m.result?.sets && m.result.sets.length > 1 && (
          <div className={`${bar} text-center text-xs font-semibold text-chalk/70 tabular`}>{formatResult(m.result)}</div>
        )}
        {onOpen && !m.result && (
          <div className={`${bar} text-center text-xs font-bold tracking-widest text-ball uppercase`}>Tap to enter score</div>
        )}
      </button>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl bg-court text-chalk ring-1 ring-chalk/15">
      {body}
      {counting ? (
        <div className={bar}>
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
            {onOpen && (
              <button type="button" aria-label="More options" onClick={onOpen} className="grid size-9 place-items-center rounded-full text-chalk/80 hover:bg-chalk/10">
                <Icon name="more" />
              </button>
            )}
            <span className="min-w-0 flex-1 truncate text-xs text-chalk/80">{error ?? (level ? (knockout ? "Level: who won?" : "Level score") : "")}</span>
            <button
              type="button"
              disabled={!!error || needsPick}
              onClick={save}
              className="rounded-xl bg-ball px-4 py-2 text-sm font-bold text-ball-ink transition active:scale-95 disabled:opacity-40"
            >
              Save score
            </button>
          </div>
        </div>
      ) : (
        <div className={`${bar} flex items-center gap-2`}>
          {onOpen && (
            <button type="button" aria-label="More options" onClick={onOpen} className="grid size-9 place-items-center rounded-full text-chalk/80 hover:bg-chalk/10">
              <Icon name="more" />
            </button>
          )}
          <span className="flex-1 text-xs font-bold tracking-widest text-chalk/70 uppercase">
            {m.result?.winner ? `Final · ${m.result.winner === "a" ? "◀" : "▶"} won the decider` : "Final"}
          </span>
          {!m.result?.walkover && (
            <button type="button" onClick={() => setEditing(true)} className="rounded-xl px-3 py-1.5 text-sm font-semibold ring-1 ring-chalk/25 hover:bg-chalk/10">
              Edit
            </button>
          )}
        </div>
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
    <Sheet open={!!m} onClose={onClose} title={m && m.court >= 0 ? t.courts[m.court] : "Next up"}>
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
