import { useState } from "react";
import type { TournamentLine } from "../domain/stats";
import { formatDate } from "./formats";
import { pct } from "./kit";

/** Win rate per tournament, oldest left. One series, so no legend; tap or hover a bar for details. */
export function WinTrend({ history }: { history: TournamentLine[] }) {
  const [active, setActive] = useState<number>();
  const shown = history.slice(-16);
  const offset = history.length - shown.length;
  const h = 120;
  const sel = active === undefined ? undefined : shown[active];

  return (
    <div className="rounded-2xl bg-surface/60 p-4 ring-1 ring-line">
      <div className="mb-3 flex min-h-10 items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">Win rate per tournament</div>
          <div className="text-xs text-mute">
            {offset > 0 ? `Last ${shown.length} of ${history.length}` : `${history.length} tournament${history.length === 1 ? "" : "s"}`}
          </div>
        </div>
        {sel && (
          <div className="text-right text-xs">
            <div className="font-semibold text-ink">{sel.name}</div>
            <div className="text-mute tabular">
              {formatDate(sel.date)} · {sel.won}/{sel.matches} won · {pct(sel.won / sel.matches)}
              {sel.rank ? ` · #${sel.rank}` : ""}
            </div>
          </div>
        )}
      </div>
      <div className="relative" style={{ height: h }} onMouseLeave={() => setActive(undefined)}>
        {[0, 0.5, 1].map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-line" style={{ bottom: g * h }}>
            <span className="absolute -top-2 right-full mr-1.5 text-[10px] text-mute tabular">{g * 100}</span>
          </div>
        ))}
        <div className="absolute inset-0 ml-0 flex items-end gap-0.5">
          {shown.map((line, i) => {
            const rate = line.matches ? line.won / line.matches : 0;
            return (
              <button
                key={line.tournamentId}
                type="button"
                aria-label={`${line.name}: ${pct(rate)} won`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                className="group flex h-full flex-1 items-end"
              >
                <span
                  className={`block w-full rounded-t-[4px] transition ${
                    active === undefined || active === i ? "bg-ball" : "bg-accent/35"
                  }`}
                  style={{ height: Math.max(2, rate * h) }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
