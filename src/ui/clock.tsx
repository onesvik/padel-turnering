import { useEffect, useRef, useState } from "react";
import { clockElapsed } from "../domain/tournament";
import type { Round } from "../domain/types";
import { IconButton } from "./kit";

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.3, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.3);
    });
    navigator.vibrate?.([300, 100, 300, 100, 300]);
  } catch {
    // Sound is a nice-to-have; some browsers block it.
  }
}

/** Keeps the phone screen on while the clock runs. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock
      .request("screen")
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => void lock?.release();
  }, [on]);
}

export function RoundClock({
  round,
  minutes,
  onStart,
  onPause,
  onReset,
}: {
  round: Round;
  minutes: number;
  /** Leave the handlers out for a display-only clock (the TV view): no buttons, no beep. */
  onStart?: () => void;
  onPause?: () => void;
  onReset?: () => void;
}) {
  const controls = !!onStart;
  const running = !!round.clock?.startedAt;
  const [now, setNow] = useState(Date.now);
  const rang = useRef(false);
  useWakeLock(running);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  const total = minutes * 60_000;
  const left = Math.max(0, total - clockElapsed(round, running ? now : Date.now()));
  const over = left === 0;

  useEffect(() => {
    if (over && running && !rang.current && controls) {
      rang.current = true;
      beep();
    }
    if (!over) rang.current = false;
  }, [over, running, controls]);

  const mm = Math.floor(left / 60_000);
  const ss = Math.floor((left % 60_000) / 1000);
  const progress = 1 - left / total;

  return (
    <div className={`relative mb-4 overflow-hidden rounded-2xl ring-1 ${over ? "bg-ball ring-ball" : "bg-surface ring-line"}`}>
      <div className="absolute inset-y-0 left-0 bg-accent/10 transition-[width]" style={{ width: `${progress * 100}%` }} />
      <div className="relative flex items-center gap-3 px-4 py-3">
        <div className={`flex-1 font-display leading-none font-extrabold tabular ${controls ? "text-6xl" : "py-2 text-center text-8xl"} ${over ? "text-ball-ink" : running ? "text-accent" : ""}`}>
          {over ? "TIME" : `${mm}:${ss.toString().padStart(2, "0")}`}
        </div>
        {controls && <>
        <IconButton icon="reset" label="Reset clock" onClick={onReset} className={over ? "text-ball-ink! hover:bg-ball-ink/10" : ""} />
        <button
          type="button"
          onClick={running ? onPause : onStart}
          disabled={over && !running}
          aria-label={running ? "Pause" : "Start"}
          className="grid size-14 place-items-center rounded-full bg-ball text-ball-ink disabled:opacity-40"
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
            {running ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5l11 7-11 7z" />}
          </svg>
        </button>
        </>}
      </div>
    </div>
  );
}
