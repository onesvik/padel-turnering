import { useEffect, useRef, useState } from "react";
import type { EloStep } from "../domain/elo";
import type { Id } from "../domain/types";
import { formatDate } from "./formats";

const h = 150;
const pad = { top: 20, right: 12, bottom: 20, left: 34 };

/** Clean ticks (steps of 10, 25, 50, 100 …) covering lo..hi, about three of them. */
function ticks(lo: number, hi: number) {
  const span = Math.max(hi - lo, 20);
  const step = [10, 25, 50, 100, 200, 500].find((s) => span / s <= 3) ?? 1000;
  const first = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = first; v <= hi + step / 2; v += step) out.push(v);
  return out;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A change as ▲ 12 (up), ▼ 12 (down) or – (none); the triangle carries the direction, so it isn't colour alone. */
export function Delta({ n }: { n: number }) {
  if (n === 0) return <span className="text-mute">–</span>;
  return <span className={n > 0 ? "text-up" : "text-down"}>{`${n > 0 ? "▲" : "▼"} ${Math.abs(n)}`}</span>;
}
const spoken = (n: number) => (n > 0 ? `up ${n}` : n < 0 ? `down ${-n}` : "no change");

/**
 * Rating after every match, oldest left, starting from where the first match began. Marks the
 * peak; the latest session's change sits in the corner. One series, so no legend; tap or hover
 * anywhere for that match.
 */
export function EloChart({ history, names }: { history: EloStep[]; names: ReadonlyMap<Id, string> }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number>();

  // Point 0 is the rating before the first match; point i is the rating after match i.
  const values = [history[0]!.before, ...history.map((s) => s.after)];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const ys = ticks(lo, hi);
  const yMin = Math.min(ys[0]!, lo);
  const yMax = Math.max(ys.at(-1)!, hi);
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = h - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (values.length > 1 ? (i / (values.length - 1)) * plotW : plotW / 2);
  const y = (v: number) => pad.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;

  const peakIndex = values.indexOf(hi);
  const lastId = history.at(-1)!.tournamentId;
  const sessionStart = history.findIndex((s) => s.tournamentId === lastId);
  const sessionChange = Math.round(history.at(-1)!.after - history[sessionStart]!.before);

  const step = active !== undefined && active > 0 ? history[active - 1] : undefined;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");

  const pick = (clientX: number, el: Element) => {
    const left = el.getBoundingClientRect().left;
    const i = Math.round(((clientX - left - pad.left) / (plotW || 1)) * (values.length - 1));
    setActive(Math.max(0, Math.min(values.length - 1, i)));
  };

  return (
    <div className="rounded-2xl bg-surface/60 p-4 ring-1 ring-line">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Elo over time</div>
          {/* One line either way, so the card doesn't change height while you scrub. */}
          <div className="truncate text-xs text-mute tabular">
            {active === undefined ? (
              `${history.length} ${history.length === 1 ? "match" : "matches"} since ${formatDate(history[0]!.date)}`
            ) : (
              <>
                <span className="font-semibold text-ink">{Math.round(values[active]!)}</span>
                {step ? (
                  <>
                    {" · "}
                    <Delta n={Math.round(step.after - step.before)} />
                    {` · ${formatDate(step.date)} · ${names.get(step.tournamentId) ?? ""}`}
                  </>
                ) : (
                  " · start"
                )}
              </>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-semibold tabular">
            <Delta n={sessionChange} />
          </div>
          <div className="text-xs text-mute">last session</div>
        </div>
      </div>
      <div ref={ref} className="relative" style={{ height: h }}>
        {width > 0 && (
          <svg
            width={width}
            height={h}
            className="touch-pan-y text-accent"
            role="img"
            aria-label={`Elo from ${Math.round(values[0]!)} to ${Math.round(values.at(-1)!)}, peak ${Math.round(hi)}, ${spoken(sessionChange)} in the last session`}
            onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setActive(undefined)}
          >
            {ys.map((v) => (
              <g key={v}>
                <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} className="stroke-line" />
                <text x={pad.left - 6} y={y(v) + 3} textAnchor="end" className="fill-mute text-[10px] tabular">
                  {v}
                </text>
              </g>
            ))}

            <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

            {/* Peak, ringed in the surface colour so it stands off the line. */}
            {hi > values[0]! && (
              <g>
                <circle cx={x(peakIndex)} cy={y(hi)} r={5} fill="currentColor" className="stroke-surface" strokeWidth={2} />
                <text
                  x={x(peakIndex)}
                  y={y(hi) - 9}
                  textAnchor={peakIndex === 0 ? "start" : peakIndex === values.length - 1 ? "end" : "middle"}
                  className="fill-ink text-[11px] font-semibold tabular"
                >
                  Peak {Math.round(hi)}
                </text>
              </g>
            )}
            <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r={4} fill="currentColor" />

            {active !== undefined && (
              <g>
                <line x1={x(active)} x2={x(active)} y1={pad.top} y2={pad.top + plotH} className="stroke-mute" strokeWidth={1} />
                <circle cx={x(active)} cy={y(values[active]!)} r={5} fill="currentColor" className="stroke-surface" strokeWidth={2} />
              </g>
            )}

            <text x={pad.left} y={h - 4} className="fill-mute text-[10px]">
              {formatDate(history[0]!.date)}
            </text>
            <text x={width - pad.right} y={h - 4} textAnchor="end" className="fill-mute text-[10px]">
              {formatDate(history.at(-1)!.date)}
            </text>
          </svg>
        )}
      </div>
    </div>
  );
}
